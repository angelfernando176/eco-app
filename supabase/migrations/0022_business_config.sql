-- 0022_business_config.sql
-- Configuración de negocio: cantidad de operarios y horario de atención por
-- tipo de día. Prepara el terreno para "citas" (fase siguiente), que
-- referenciará un operario real por id y leerá el horario para calcular
-- disponibilidad.
--
-- IMPORTANTE: todo vive en el esquema "ECO" (física: eco). El esquema
-- "public" pertenece a OTRO proyecto y no se lee ni se modifica. Idempotente.

-- ---------------------------------------------------------------------------
-- 1. Tablas
-- ---------------------------------------------------------------------------
create table if not exists ECO.business_operators (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references ECO.businesses (id) on delete cascade,
  label text not null,
  created_at timestamptz not null default now(),
  unique (business_id, label)
);

create index if not exists business_operators_business_id_idx on ECO.business_operators (business_id);

create table if not exists ECO.business_hours (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references ECO.businesses (id) on delete cascade,
  day_type text not null check (day_type in ('weekday', 'saturday', 'sunday', 'holiday')),
  start_time time,
  end_time time,
  unique (business_id, day_type),
  check ((start_time is null) = (end_time is null)),
  check (start_time is null or start_time < end_time)
);

create index if not exists business_hours_business_id_idx on ECO.business_hours (business_id);

-- ---------------------------------------------------------------------------
-- 2. RLS: lectura pública (cliente ve el horario en Contacto; la futura
--    búsqueda de disponibilidad de citas necesita leer ambas); escritura
--    solo el dueño (sesión web) o admin.
-- ---------------------------------------------------------------------------
alter table ECO.business_operators enable row level security;
alter table ECO.business_hours enable row level security;

drop policy if exists business_operators_select_all on ECO.business_operators;
create policy business_operators_select_all on ECO.business_operators for select using (true);
grant select on ECO.business_operators to anon;

drop policy if exists business_operators_write_owner_or_admin on ECO.business_operators;
create policy business_operators_write_owner_or_admin on ECO.business_operators
  for all to authenticated
  using (ECO.is_admin() or ECO.owns_business(business_id))
  with check (ECO.is_admin() or ECO.owns_business(business_id));

drop policy if exists business_hours_select_all on ECO.business_hours;
create policy business_hours_select_all on ECO.business_hours for select using (true);
grant select on ECO.business_hours to anon;

drop policy if exists business_hours_write_owner_or_admin on ECO.business_hours;
create policy business_hours_write_owner_or_admin on ECO.business_hours
  for all to authenticated
  using (ECO.is_admin() or ECO.owns_business(business_id))
  with check (ECO.is_admin() or ECO.owns_business(business_id));

-- ---------------------------------------------------------------------------
-- 3. Operarios: mantiene exactamente N filas "Operario 1".."Operario N"
--    (crea las que falten, borra las de más empezando por el número más
--    alto). Un helper interno + dos envoltorios (sesión web / owner_id
--    móvil explícito), mismo patrón que subscriptions/request_subscription.
-- ---------------------------------------------------------------------------
create or replace function ECO._sync_business_operator_count(p_business_id uuid, p_count integer)
returns void
language plpgsql security definer set search_path = ECO, extensions as $$
declare v_current integer;
begin
  if p_count < 1 or p_count > 50 then
    raise exception 'la cantidad de operarios debe estar entre 1 y 50';
  end if;

  select count(*) into v_current from ECO.business_operators where business_id = p_business_id;

  if v_current < p_count then
    insert into ECO.business_operators (business_id, label)
    select p_business_id, 'Operario ' || n
    from generate_series(v_current + 1, p_count) as n;
  elsif v_current > p_count then
    delete from ECO.business_operators
    where id in (
      select id from ECO.business_operators
      where business_id = p_business_id
      order by (regexp_replace(label, '\D', '', 'g'))::int desc
      limit (v_current - p_count)
    );
  end if;
end;
$$;

revoke execute on function ECO._sync_business_operator_count(uuid, integer) from public, anon, authenticated;

create or replace function ECO.set_business_operator_count(p_business_id uuid, p_count integer)
returns void
language plpgsql security definer set search_path = ECO, extensions as $$
begin
  if not (ECO.is_admin() or ECO.owns_business(p_business_id)) then
    raise exception 'no sos el dueño de este negocio' using errcode = '42501';
  end if;
  perform ECO._sync_business_operator_count(p_business_id, p_count);
end;
$$;

revoke execute on function ECO.set_business_operator_count(uuid, integer) from public;
grant execute on function ECO.set_business_operator_count(uuid, integer) to authenticated;

create or replace function ECO.set_business_operator_count_mobile(p_business_id uuid, p_owner_id uuid, p_count integer)
returns void
language plpgsql security definer set search_path = ECO, extensions as $$
begin
  if not exists (select 1 from ECO.businesses b where b.id = p_business_id and b.owner_id = p_owner_id) then
    raise exception 'unknown or not owned business';
  end if;
  perform ECO._sync_business_operator_count(p_business_id, p_count);
end;
$$;

revoke execute on function ECO.set_business_operator_count_mobile(uuid, uuid, integer) from public, authenticated;
grant execute on function ECO.set_business_operator_count_mobile(uuid, uuid, integer) to anon;

-- ---------------------------------------------------------------------------
-- 4. Horarios (móvil): web hace upsert directo de las 4 filas vía RLS, pero
--    móvil no tiene sesión y necesita este RPC. p_hours: jsonb array de
--    {day_type, start_time, end_time} (start/end null = cerrado ese día).
-- ---------------------------------------------------------------------------
create or replace function ECO.set_business_hours_mobile(p_business_id uuid, p_owner_id uuid, p_hours jsonb)
returns void
language plpgsql security definer set search_path = ECO, extensions as $$
declare v_item jsonb; v_day_type text;
begin
  if not exists (select 1 from ECO.businesses b where b.id = p_business_id and b.owner_id = p_owner_id) then
    raise exception 'unknown or not owned business';
  end if;

  for v_item in select * from jsonb_array_elements(p_hours) loop
    v_day_type := v_item ->> 'day_type';
    if v_day_type not in ('weekday', 'saturday', 'sunday', 'holiday') then
      raise exception 'tipo de día inválido: %', v_day_type;
    end if;

    insert into ECO.business_hours (business_id, day_type, start_time, end_time)
    values (
      p_business_id,
      v_day_type,
      nullif(v_item ->> 'start_time', '')::time,
      nullif(v_item ->> 'end_time', '')::time
    )
    on conflict (business_id, day_type) do update
      set start_time = excluded.start_time, end_time = excluded.end_time;
  end loop;
end;
$$;

revoke execute on function ECO.set_business_hours_mobile(uuid, uuid, jsonb) from public, authenticated;
grant execute on function ECO.set_business_hours_mobile(uuid, uuid, jsonb) to anon;
