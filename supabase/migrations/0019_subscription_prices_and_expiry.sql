-- 0017_subscription_prices_and_expiry.sql
-- Tabla de precios de suscripción administrable (periodo, precio normal, precio
-- promocional con vencimiento) + vigencia de suscripción (expires_at) con
-- vencimiento automático evaluado al vuelo (sin pg_cron) + solicitud de
-- renovación para usuarios con suscripción activa (no corta el servicio
-- mientras el Administrador la revisa).
--
-- IMPORTANTE: todo vive en el esquema "ECO" (física: eco). El esquema "public"
-- pertenece a OTRO proyecto y no se lee ni se modifica. Idempotente.

-- ---------------------------------------------------------------------------
-- 1. Tabla subscription_prices
-- ---------------------------------------------------------------------------
create table if not exists ECO.subscription_prices (
  id uuid primary key default gen_random_uuid(),
  periodo_meses smallint not null unique check (periodo_meses in (1, 6, 12)),
  precio_normal numeric(10, 2) not null check (precio_normal >= 0),
  precio_promocional numeric(10, 2) check (precio_promocional is null or precio_promocional >= 0),
  fecha_expiracion_promo timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger subscription_prices_set_updated_at before update on ECO.subscription_prices
  for each row execute function ECO.set_updated_at();

alter table ECO.subscription_prices enable row level security;

drop policy if exists subscription_prices_select_authenticated on ECO.subscription_prices;
create policy subscription_prices_select_authenticated on ECO.subscription_prices
  for select to authenticated using (true);

drop policy if exists subscription_prices_insert_admin on ECO.subscription_prices;
create policy subscription_prices_insert_admin on ECO.subscription_prices
  for insert to authenticated with check (ECO.is_admin());

drop policy if exists subscription_prices_update_admin on ECO.subscription_prices;
create policy subscription_prices_update_admin on ECO.subscription_prices
  for update to authenticated using (ECO.is_admin()) with check (ECO.is_admin());

drop policy if exists subscription_prices_delete_admin on ECO.subscription_prices;
create policy subscription_prices_delete_admin on ECO.subscription_prices
  for delete to authenticated using (ECO.is_admin());

insert into ECO.subscription_prices (periodo_meses, precio_normal)
values (1, 10), (6, 50), (12, 70)
on conflict (periodo_meses) do nothing;

-- ---------------------------------------------------------------------------
-- 2. subscriptions: vigencia + solicitud de renovación en curso
-- ---------------------------------------------------------------------------
alter table ECO.subscriptions add column if not exists expires_at timestamptz;
alter table ECO.subscriptions add column if not exists renewal_pending boolean not null default false;

-- ---------------------------------------------------------------------------
-- 3. Vencimiento automático "al vuelo": no hay pg_cron disponible, así que una
--    suscripción activa vencida (expires_at <= now()) recién pasa a inactive la
--    próxima vez que algo llama a esta función (p. ej. al cargar el perfil).
-- ---------------------------------------------------------------------------
create or replace function ECO.has_active_subscription()
returns boolean
language plpgsql security definer set search_path = ECO, extensions as $$
declare
  v_user_id uuid;
  v_sub ECO.subscriptions;
begin
  v_user_id := ECO.current_user_id();
  if v_user_id is null then
    return false;
  end if;

  select * into v_sub from ECO.subscriptions where user_id = v_user_id;
  if v_sub.id is null or v_sub.status <> 'active' then
    return false;
  end if;

  if v_sub.expires_at is not null and v_sub.expires_at <= now() then
    insert into ECO.subscription_history (user_id, action, justification)
    values (v_user_id, 'deactivation', 'Vencimiento automático de la suscripción.');
    update ECO.subscriptions set status = 'inactive', expires_at = null, renewal_pending = false
    where user_id = v_user_id;
    return false;
  end if;

  return true;
end;
$$;

revoke execute on function ECO.has_active_subscription() from public;
grant execute on function ECO.has_active_subscription() to authenticated;

-- ---------------------------------------------------------------------------
-- 4. request_subscription: ahora también acepta solicitudes de renovación de
--    una suscripción ya activa (la deja activa, solo marca renewal_pending).
-- ---------------------------------------------------------------------------
drop function if exists ECO.request_subscription(integer, text);

create or replace function ECO.request_subscription(p_months integer, p_file_path text)
returns ECO.subscriptions
language plpgsql security definer set search_path = ECO, extensions as $$
declare
  v_user_id uuid;
  v_current_status text;
  v_renewal_pending boolean;
  v_months_label text;
  v_sub ECO.subscriptions;
begin
  v_user_id := ECO.current_user_id();
  if v_user_id is null then
    raise exception 'no se encontró el perfil del usuario autenticado';
  end if;

  if p_months not in (1, 6, 12) then
    raise exception 'duración de suscripción inválida: %', p_months;
  end if;

  if p_file_path is null or length(trim(p_file_path)) = 0 then
    raise exception 'el comprobante de pago es obligatorio';
  end if;

  select status, renewal_pending into v_current_status, v_renewal_pending
  from ECO.subscriptions where user_id = v_user_id;

  if v_current_status = 'pending' or v_renewal_pending then
    raise exception 'ya existe una solicitud de suscripción pendiente';
  end if;

  v_months_label := case p_months when 1 then '1 mes' when 6 then '6 meses' else '12 meses' end;

  if v_current_status = 'active' then
    insert into ECO.subscription_history (user_id, action, justification, file_path, requested_months)
    values (v_user_id, 'solicitud', format('PENDIENTE. Solicitud de renovación de %s.', v_months_label), p_file_path, p_months);

    update ECO.subscriptions set renewal_pending = true where user_id = v_user_id returning * into v_sub;
    return v_sub;
  end if;

  insert into ECO.subscription_history (user_id, action, justification, file_path, requested_months)
  values (v_user_id, 'solicitud', format('PENDIENTE. Solicitud de %s.', v_months_label), p_file_path, p_months);

  if v_current_status is null then
    insert into ECO.subscriptions (user_id, status) values (v_user_id, 'pending') returning * into v_sub;
  else
    update ECO.subscriptions set status = 'pending' where user_id = v_user_id returning * into v_sub;
  end if;

  return v_sub;
end;
$$;

revoke execute on function ECO.request_subscription(integer, text) from public;
grant execute on function ECO.request_subscription(integer, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. set_subscription_status: la activación ahora recibe la duración (meses)
--    y calcula/extiende expires_at; limpia renewal_pending.
-- ---------------------------------------------------------------------------
drop function if exists ECO.set_subscription_status(uuid, text, text, text);

create or replace function ECO.set_subscription_status(
  p_user_id uuid,
  p_action text,
  p_justification text,
  p_file_path text default null,
  p_months integer default null
)
returns ECO.subscriptions
language plpgsql security definer set search_path = ECO, extensions as $$
declare
  v_justification text;
  v_current_status text;
  v_current_expires_at timestamptz;
  v_current_renewal_pending boolean;
  v_new_expires_at timestamptz;
  v_sub ECO.subscriptions;
begin
  if not ECO.is_admin() then
    raise exception 'se requiere rol de administrador' using errcode = '42501';
  end if;

  if p_action not in ('activation', 'deactivation') then
    raise exception 'acción inválida: %', p_action;
  end if;

  v_justification := trim(coalesce(p_justification, ''));
  if length(v_justification) = 0 then
    raise exception 'la justificación es obligatoria';
  end if;
  if length(v_justification) > 1000 then
    raise exception 'la justificación debe tener como máximo 1000 caracteres';
  end if;

  if p_action = 'activation' and p_file_path is null then
    raise exception 'el archivo es obligatorio para activar la suscripción';
  end if;
  if p_action = 'activation' and p_months not in (1, 6, 12) then
    raise exception 'duración de suscripción inválida: %', p_months;
  end if;

  select status, expires_at, renewal_pending into v_current_status, v_current_expires_at, v_current_renewal_pending
  from ECO.subscriptions where user_id = p_user_id;

  if p_action = 'activation' and v_current_status = 'active' and not coalesce(v_current_renewal_pending, false) then
    raise exception 'la suscripción ya está activa';
  end if;
  if p_action = 'deactivation' and coalesce(v_current_status, 'inactive') <> 'active' then
    raise exception 'la suscripción no está activa';
  end if;

  insert into ECO.subscription_history (user_id, action, justification, file_path, requested_months)
  values (p_user_id, p_action, v_justification, p_file_path, case when p_action = 'activation' then p_months else null end);

  if p_action = 'activation' then
    v_new_expires_at := (case when v_current_expires_at > now() then v_current_expires_at else now() end)
      + (p_months || ' months')::interval;

    if v_current_status is null then
      insert into ECO.subscriptions (user_id, status, activated_at, expires_at, renewal_pending)
      values (p_user_id, 'active', now(), v_new_expires_at, false)
      returning * into v_sub;
    else
      update ECO.subscriptions
      set status = 'active', activated_at = now(), expires_at = v_new_expires_at, renewal_pending = false
      where user_id = p_user_id
      returning * into v_sub;
    end if;
  else
    update ECO.subscriptions set status = 'inactive', expires_at = null, renewal_pending = false
    where user_id = p_user_id
    returning * into v_sub;
  end if;

  return v_sub;
end;
$$;

revoke execute on function ECO.set_subscription_status(uuid, text, text, text, integer) from public;
grant execute on function ECO.set_subscription_status(uuid, text, text, text, integer) to authenticated;
