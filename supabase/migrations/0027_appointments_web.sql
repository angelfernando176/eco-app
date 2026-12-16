-- 0027_appointments_web.sql
-- Expone al dueño autenticado (web, pestaña "Citas" de Editar negocio) lo
-- mismo que ya tiene el dueño móvil: listar las citas de su negocio y
-- reprogramarlas (S8, odd/tasks/review-fixes-promotions-citas-ratings.md).
--
-- Listado: RLS ya permite SELECT directo sobre ECO.appointments para
-- authenticated+owns_business (appointments_select_owner_or_admin,
-- 0023_appointments.sql, agregada "preparada para el futuro calendario de
-- administración web") — no hace falta RPC nueva para eso, un select directo
-- con embedding de `users` alcanza.
--
-- Reprogramar sí necesita una RPC nueva y con cuidado: reschedule_appointment_mobile
-- (0023) confía en un p_owner_id que el cliente manda explícito (aceptable
-- solo para móvil, que no tiene sesión de Auth). Otorgarla tal cual a
-- `authenticated` dejaría que cualquier usuario web pasara el owner_id de
-- OTRO dueño y reprogramara sus citas, sin chequear auth.uid() en ningún
-- lado — un agujero de seguridad (item 2: permisos). En su lugar, se extrae
-- la lógica compartida (sin owner_id) a una función interna, y se agrega una
-- RPC nueva para la sesión web que resuelve el dueño por auth.uid() (mismo
-- patrón que ECO.owns_business), nunca por un parámetro del cliente.
--
-- IMPORTANTE: todo vive en el esquema "ECO" (física: eco). El esquema
-- "public" pertenece a OTRO proyecto y no se lee ni se modifica. Idempotente.

create or replace function ECO._reschedule_appointment(
  p_appointment_id uuid,
  p_business_id uuid,
  p_new_date date,
  p_new_start_time time
)
returns ECO.appointments
language plpgsql security definer set search_path = ECO, extensions as $$
declare
  v_duration integer;
  v_new_end_time time;
  v_hours_start time;
  v_hours_end time;
  v_operator record;
  v_appointment ECO.appointments;
begin
  select appointment_duration_minutes into v_duration from ECO.businesses where id = p_business_id;
  v_new_end_time := p_new_start_time + make_interval(mins => v_duration);

  select start_time, end_time into v_hours_start, v_hours_end
  from ECO.business_hours where business_id = p_business_id and day_type = ECO.day_type_for_date(p_new_date);

  if v_hours_start is null or p_new_start_time < v_hours_start or v_new_end_time > v_hours_end then
    raise exception 'el negocio no atiende en ese horario';
  end if;

  for v_operator in select id from ECO.business_operators where business_id = p_business_id order by label loop
    begin
      update ECO.appointments
      set operator_id = v_operator.id, appointment_date = p_new_date, start_time = p_new_start_time,
          end_time = v_new_end_time, status = 'changed_pending_acceptance'
      where id = p_appointment_id
      returning * into v_appointment;
      return v_appointment;
    exception when unique_violation then
      continue;
    end;
  end loop;

  raise exception 'no hay operarios disponibles en ese horario';
end;
$$;

-- Misma firma que antes (0023): los grants existentes (anon) se conservan.
create or replace function ECO.reschedule_appointment_mobile(
  p_appointment_id uuid,
  p_owner_id uuid,
  p_new_date date,
  p_new_start_time time
)
returns ECO.appointments
language plpgsql security definer set search_path = ECO, extensions as $$
declare
  v_business_id uuid;
begin
  select a.business_id into v_business_id
  from ECO.appointments a
  join ECO.businesses b on b.id = a.business_id
  where a.id = p_appointment_id and b.owner_id = p_owner_id;

  if v_business_id is null then
    raise exception 'unknown or not owned appointment';
  end if;

  return ECO._reschedule_appointment(p_appointment_id, v_business_id, p_new_date, p_new_start_time);
end;
$$;

-- Dueño autenticado (web): el negocio se resuelve por auth.uid() vía
-- ECO.owns_business, nunca por un parámetro del cliente.
create or replace function ECO.reschedule_appointment_web(
  p_appointment_id uuid,
  p_new_date date,
  p_new_start_time time
)
returns ECO.appointments
language plpgsql security definer set search_path = ECO, extensions as $$
declare
  v_business_id uuid;
begin
  select business_id into v_business_id from ECO.appointments where id = p_appointment_id;
  if v_business_id is null or not (ECO.is_admin() or ECO.owns_business(v_business_id)) then
    raise exception 'unknown or not owned appointment';
  end if;

  return ECO._reschedule_appointment(p_appointment_id, v_business_id, p_new_date, p_new_start_time);
end;
$$;

revoke execute on function ECO.reschedule_appointment_web(uuid, date, time) from public, anon;
grant execute on function ECO.reschedule_appointment_web(uuid, date, time) to authenticated;
