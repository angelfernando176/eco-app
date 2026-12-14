-- 0023_appointments.sql
-- Sistema de citas (móvil cliente + móvil dueño). El calendario de
-- administración web queda para una migración/fase separada.
--
-- IMPORTANTE: todo vive en el esquema "ECO" (física: eco). El esquema
-- "public" pertenece a OTRO proyecto y no se lee ni se modifica. Idempotente.

-- ---------------------------------------------------------------------------
-- 1. Duración de cita: tabla categórica (parametrizable) + columna en
--    businesses que guarda el valor elegido.
-- ---------------------------------------------------------------------------
create table if not exists ECO.appointment_duration_options (
  minutes integer primary key check (minutes > 0),
  label text not null,
  created_at timestamptz not null default now()
);

alter table ECO.appointment_duration_options enable row level security;

drop policy if exists appointment_duration_options_select_all on ECO.appointment_duration_options;
create policy appointment_duration_options_select_all on ECO.appointment_duration_options for select using (true);
grant select on ECO.appointment_duration_options to anon;

drop policy if exists appointment_duration_options_write_admin on ECO.appointment_duration_options;
create policy appointment_duration_options_write_admin on ECO.appointment_duration_options
  for all to authenticated using (ECO.is_admin()) with check (ECO.is_admin());

insert into ECO.appointment_duration_options (minutes, label) values
  (30, '30 minutos'), (60, '60 minutos'), (90, '90 minutos'), (120, '120 minutos')
on conflict (minutes) do nothing;

alter table ECO.businesses add column if not exists appointment_duration_minutes integer not null default 30
  references ECO.appointment_duration_options (minutes);

-- Web ya puede actualizar esta columna por sesión (RLS businesses_update_own_or_admin, 0002_auth.sql).
-- Móvil no tiene sesión: mismo patrón que set_business_operator_count_mobile.
create or replace function ECO.set_appointment_duration_minutes_mobile(p_business_id uuid, p_owner_id uuid, p_minutes integer)
returns void
language plpgsql security definer set search_path = ECO, extensions as $$
begin
  if not exists (select 1 from ECO.businesses b where b.id = p_business_id and b.owner_id = p_owner_id) then
    raise exception 'unknown or not owned business';
  end if;
  if not exists (select 1 from ECO.appointment_duration_options o where o.minutes = p_minutes) then
    raise exception 'duración de cita inválida: %', p_minutes;
  end if;
  update ECO.businesses set appointment_duration_minutes = p_minutes where id = p_business_id;
end;
$$;

revoke execute on function ECO.set_appointment_duration_minutes_mobile(uuid, uuid, integer) from public, authenticated;
grant execute on function ECO.set_appointment_duration_minutes_mobile(uuid, uuid, integer) to anon;

-- ---------------------------------------------------------------------------
-- 2. Tabla appointments.
-- ---------------------------------------------------------------------------
create table if not exists ECO.appointments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references ECO.businesses (id) on delete cascade,
  operator_id uuid not null references ECO.business_operators (id) on delete restrict,
  mobile_user_id uuid not null references ECO.users (id) on delete cascade,
  appointment_date date not null,
  start_time time not null,
  end_time time not null,
  description text not null,
  status text not null default 'confirmed' check (status in ('confirmed', 'changed_pending_acceptance')),
  created_at timestamptz not null default now(),
  check (length(trim(description)) > 0 and length(description) <= 100),
  check (start_time < end_time),
  unique (operator_id, appointment_date, start_time)
);

create index if not exists appointments_business_date_idx on ECO.appointments (business_id, appointment_date);
create index if not exists appointments_mobile_user_id_idx on ECO.appointments (mobile_user_id);

alter table ECO.appointments enable row level security;

-- Lectura/escritura por sesión web: dueño del negocio o admin (preparado
-- para el futuro calendario de administración web). El cliente móvil no
-- tiene sesión de Auth, así que siempre opera por las RPCs de abajo.
drop policy if exists appointments_select_owner_or_admin on ECO.appointments;
create policy appointments_select_owner_or_admin on ECO.appointments
  for select to authenticated using (ECO.is_admin() or ECO.owns_business(business_id));

drop policy if exists appointments_write_owner_or_admin on ECO.appointments;
create policy appointments_write_owner_or_admin on ECO.appointments
  for all to authenticated
  using (ECO.is_admin() or ECO.owns_business(business_id))
  with check (ECO.is_admin() or ECO.owns_business(business_id));

-- ---------------------------------------------------------------------------
-- 3. Helper: tipo de día a partir de una fecha (lunes..viernes = weekday;
--    feriados no se infieren automáticamente todavía — eso vive en el
--    futuro calendario de administración, que podrá inhabilitar fechas
--    puntuales; por ahora "holiday" sólo aplica si se usa explícitamente).
-- ---------------------------------------------------------------------------
create or replace function ECO.day_type_for_date(p_date date) returns text
language sql immutable as $$
  select case extract(isodow from p_date)
    when 6 then 'saturday'
    when 7 then 'sunday'
    else 'weekday'
  end
$$;

-- ---------------------------------------------------------------------------
-- 4. Disponibilidad: para una fecha, cada slot (según la duración de cita
--    del negocio) dentro del horario de atención, con el cupo de
--    operarios y cuántos ya están ocupados.
-- ---------------------------------------------------------------------------
create or replace function ECO.get_appointment_availability_mobile(p_business_id uuid, p_date date)
returns table (slot_start time, operator_count integer, taken_count integer)
language plpgsql security definer set search_path = ECO, extensions as $$
declare
  v_duration integer;
  v_start time;
  v_end time;
  v_operator_count integer;
begin
  select appointment_duration_minutes into v_duration from ECO.businesses where id = p_business_id;
  if v_duration is null then
    raise exception 'unknown business';
  end if;

  select start_time, end_time into v_start, v_end
  from ECO.business_hours
  where business_id = p_business_id and day_type = ECO.day_type_for_date(p_date);

  select count(*) into v_operator_count from ECO.business_operators where business_id = p_business_id;

  if v_start is null or v_operator_count = 0 then
    return;
  end if;

  return query
    select
      s::time as slot_start,
      v_operator_count,
      (
        select count(*)::int from ECO.appointments a
        join ECO.business_operators bo on bo.id = a.operator_id
        where bo.business_id = p_business_id
          and a.appointment_date = p_date
          and a.start_time = s::time
      ) as taken_count
    from generate_series(
      p_date + v_start,
      p_date + v_end - make_interval(mins => v_duration),
      make_interval(mins => v_duration)
    ) as s;
end;
$$;

revoke execute on function ECO.get_appointment_availability_mobile(uuid, date) from public, authenticated;
grant execute on function ECO.get_appointment_availability_mobile(uuid, date) to anon;

-- ---------------------------------------------------------------------------
-- 5. Pedido de cita (cliente): asigna el primer operario libre en ese
--    horario; si hay carrera entre dos pedidos simultáneos, el constraint
--    unique(operator_id, appointment_date, start_time) hace que el loop
--    pruebe el siguiente operario.
-- ---------------------------------------------------------------------------
create or replace function ECO.request_appointment_mobile(
  p_business_id uuid,
  p_mobile_user_id uuid,
  p_date date,
  p_start_time time,
  p_description text
)
returns ECO.appointments
language plpgsql security definer set search_path = ECO, extensions as $$
declare
  v_duration integer;
  v_end_time time;
  v_hours_start time;
  v_hours_end time;
  v_description text;
  v_operator record;
  v_appointment ECO.appointments;
begin
  if not exists (select 1 from ECO.users u where u.id = p_mobile_user_id and u.status = 'active') then
    raise exception 'unknown or inactive user';
  end if;

  v_description := trim(coalesce(p_description, ''));
  if length(v_description) = 0 or length(v_description) > 100 then
    raise exception 'la descripción de la solicitud es obligatoria (máx. 100 caracteres)';
  end if;

  if p_date < current_date or (p_date = current_date and p_start_time <= current_time) then
    raise exception 'no se puede pedir una cita en el pasado';
  end if;

  select appointment_duration_minutes into v_duration from ECO.businesses where id = p_business_id;
  if v_duration is null then
    raise exception 'unknown business';
  end if;
  v_end_time := p_start_time + make_interval(mins => v_duration);

  select start_time, end_time into v_hours_start, v_hours_end
  from ECO.business_hours where business_id = p_business_id and day_type = ECO.day_type_for_date(p_date);

  if v_hours_start is null or p_start_time < v_hours_start or v_end_time > v_hours_end then
    raise exception 'el negocio no atiende en ese horario';
  end if;

  for v_operator in select id from ECO.business_operators where business_id = p_business_id order by label loop
    begin
      insert into ECO.appointments (business_id, operator_id, mobile_user_id, appointment_date, start_time, end_time, description)
      values (p_business_id, v_operator.id, p_mobile_user_id, p_date, p_start_time, v_end_time, v_description)
      returning * into v_appointment;
      return v_appointment;
    exception when unique_violation then
      continue;
    end;
  end loop;

  raise exception 'no hay operarios disponibles en ese horario';
end;
$$;

revoke execute on function ECO.request_appointment_mobile(uuid, uuid, date, time, text) from public, authenticated;
grant execute on function ECO.request_appointment_mobile(uuid, uuid, date, time, text) to anon;

-- ---------------------------------------------------------------------------
-- 6. Listado/borrado/aceptación de cambios del lado del cliente.
-- ---------------------------------------------------------------------------
create or replace function ECO.list_my_appointments_mobile(p_mobile_user_id uuid)
returns table (
  id uuid, business_id uuid, business_name text,
  appointment_date date, start_time time, end_time time,
  description text, status text
)
language sql security definer set search_path = ECO, extensions as $$
  select a.id, a.business_id, b.trade_name, a.appointment_date, a.start_time, a.end_time, a.description, a.status
  from ECO.appointments a
  join ECO.businesses b on b.id = a.business_id
  where a.mobile_user_id = p_mobile_user_id
  order by a.appointment_date, a.start_time
$$;

revoke execute on function ECO.list_my_appointments_mobile(uuid) from public, authenticated;
grant execute on function ECO.list_my_appointments_mobile(uuid) to anon;

create or replace function ECO.delete_appointment_mobile(p_appointment_id uuid, p_mobile_user_id uuid)
returns void
language plpgsql security definer set search_path = ECO, extensions as $$
begin
  delete from ECO.appointments where id = p_appointment_id and mobile_user_id = p_mobile_user_id;
  if not found then
    raise exception 'unknown or not owned appointment';
  end if;
end;
$$;

revoke execute on function ECO.delete_appointment_mobile(uuid, uuid) from public, authenticated;
grant execute on function ECO.delete_appointment_mobile(uuid, uuid) to anon;

create or replace function ECO.accept_appointment_change_mobile(p_appointment_id uuid, p_mobile_user_id uuid)
returns void
language plpgsql security definer set search_path = ECO, extensions as $$
begin
  update ECO.appointments set status = 'confirmed'
  where id = p_appointment_id and mobile_user_id = p_mobile_user_id and status = 'changed_pending_acceptance';
  if not found then
    raise exception 'unknown appointment or nothing to accept';
  end if;
end;
$$;

revoke execute on function ECO.accept_appointment_change_mobile(uuid, uuid) from public, authenticated;
grant execute on function ECO.accept_appointment_change_mobile(uuid, uuid) to anon;

-- ---------------------------------------------------------------------------
-- 7. Lado dueño (móvil): listar las citas del negocio y reprogramar una.
-- ---------------------------------------------------------------------------
create or replace function ECO.list_business_appointments_mobile(p_business_id uuid, p_owner_id uuid)
returns table (
  id uuid, appointment_date date, start_time time, end_time time,
  description text, status text, customer_name text, customer_email text
)
language plpgsql security definer set search_path = ECO, extensions as $$
begin
  if not exists (select 1 from ECO.businesses b where b.id = p_business_id and b.owner_id = p_owner_id) then
    raise exception 'unknown or not owned business';
  end if;

  return query
    select a.id, a.appointment_date, a.start_time, a.end_time, a.description, a.status,
           u.first_name || ' ' || u.last_name, u.email
    from ECO.appointments a
    join ECO.users u on u.id = a.mobile_user_id
    where a.business_id = p_business_id
    order by a.appointment_date, a.start_time;
end;
$$;

revoke execute on function ECO.list_business_appointments_mobile(uuid, uuid) from public, authenticated;
grant execute on function ECO.list_business_appointments_mobile(uuid, uuid) to anon;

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
  v_duration integer;
  v_new_end_time time;
  v_hours_start time;
  v_hours_end time;
  v_operator record;
  v_appointment ECO.appointments;
begin
  select a.business_id into v_business_id
  from ECO.appointments a
  join ECO.businesses b on b.id = a.business_id
  where a.id = p_appointment_id and b.owner_id = p_owner_id;

  if v_business_id is null then
    raise exception 'unknown or not owned appointment';
  end if;

  select appointment_duration_minutes into v_duration from ECO.businesses where id = v_business_id;
  v_new_end_time := p_new_start_time + make_interval(mins => v_duration);

  select start_time, end_time into v_hours_start, v_hours_end
  from ECO.business_hours where business_id = v_business_id and day_type = ECO.day_type_for_date(p_new_date);

  if v_hours_start is null or p_new_start_time < v_hours_start or v_new_end_time > v_hours_end then
    raise exception 'el negocio no atiende en ese horario';
  end if;

  for v_operator in select id from ECO.business_operators where business_id = v_business_id order by label loop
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

revoke execute on function ECO.reschedule_appointment_mobile(uuid, uuid, date, time) from public, authenticated;
grant execute on function ECO.reschedule_appointment_mobile(uuid, uuid, date, time) to anon;
