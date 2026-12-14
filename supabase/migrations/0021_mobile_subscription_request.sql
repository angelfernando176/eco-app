-- 0021_mobile_subscription_request.sql
-- Habilita el mismo flujo de solicitud/revisión de suscripción de la app web
-- (0019_subscription_prices_and_expiry.sql) para cuentas móviles, que no
-- tienen sesión de Supabase Auth (se autentican por `ownerId` validado del
-- lado del servidor, como register_mobile_business/update_mobile_business).
--
-- IMPORTANTE: todo vive en el esquema "ECO" (física: eco). El esquema
-- "public" pertenece a OTRO proyecto y no se lee ni se modifica. Idempotente.

-- ---------------------------------------------------------------------------
-- 1. subscription_prices: también legible por anon (móvil sin sesión).
-- ---------------------------------------------------------------------------
drop policy if exists subscription_prices_select_authenticated on ECO.subscription_prices;
create policy subscription_prices_select_authenticated on ECO.subscription_prices
  for select to anon, authenticated using (true);
grant select on ECO.subscription_prices to anon;

-- ---------------------------------------------------------------------------
-- 2. Helper compartido: vencimiento automático "al vuelo" (ver
--    has_active_subscription en 0019), ahora reutilizable por cualquier
--    user_id explícito, no solo el usuario autenticado actual.
-- ---------------------------------------------------------------------------
create or replace function ECO.expire_subscription_if_lapsed(p_user_id uuid)
returns void
language plpgsql security definer set search_path = ECO, extensions as $$
declare v_sub ECO.subscriptions;
begin
  select * into v_sub from ECO.subscriptions where user_id = p_user_id;
  if v_sub.id is not null and v_sub.status = 'active'
     and v_sub.expires_at is not null and v_sub.expires_at <= now() then
    insert into ECO.subscription_history (user_id, action, justification)
    values (p_user_id, 'deactivation', 'Vencimiento automático de la suscripción.');
    update ECO.subscriptions set status = 'inactive', expires_at = null, renewal_pending = false
    where user_id = p_user_id;
  end if;
end;
$$;

revoke execute on function ECO.expire_subscription_if_lapsed(uuid) from public;

create or replace function ECO.has_active_subscription()
returns boolean
language plpgsql security definer set search_path = ECO, extensions as $$
declare
  v_user_id uuid;
  v_status text;
begin
  v_user_id := ECO.current_user_id();
  if v_user_id is null then
    return false;
  end if;

  perform ECO.expire_subscription_if_lapsed(v_user_id);

  select status into v_status from ECO.subscriptions where user_id = v_user_id;
  return coalesce(v_status, 'inactive') = 'active';
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Lectura: resumen de suscripción para una cuenta móvil sin sesión. Igual
--    que register_mobile_business, confía en el owner_id provisto por el
--    cliente (ya validado contra ECO.users, mismo modelo de confianza que el
--    resto de RPCs móviles).
-- ---------------------------------------------------------------------------
create or replace function ECO.get_mobile_subscription_summary(p_owner_id uuid)
returns table (status text, activated_at timestamptz, expires_at timestamptz, renewal_pending boolean)
language plpgsql security definer set search_path = ECO, extensions as $$
begin
  if not exists (select 1 from ECO.users u where u.id = p_owner_id and u.status = 'active') then
    raise exception 'unknown or inactive owner';
  end if;

  perform ECO.expire_subscription_if_lapsed(p_owner_id);

  return query
    select s.status, s.activated_at, s.expires_at, s.renewal_pending
    from ECO.subscriptions s where s.user_id = p_owner_id;
end;
$$;

revoke execute on function ECO.get_mobile_subscription_summary(uuid) from public;
grant execute on function ECO.get_mobile_subscription_summary(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Escritura: solicitud de suscripción/renovación para una cuenta móvil.
--    Solo `service_role` la ejecuta (desde la Edge Function
--    eco-mobile-request-subscription, que ya subió el comprobante con el
--    owner_id server-side validado) — a diferencia de los demás RPCs
--    móviles, esta no queda abierta a `anon` porque el paso previo
--    (comprobante en Storage) ya requiere pasar por la Edge Function.
-- ---------------------------------------------------------------------------
create or replace function ECO.request_subscription_mobile(p_owner_id uuid, p_months integer, p_file_path text)
returns ECO.subscriptions
language plpgsql security definer set search_path = ECO, extensions as $$
declare
  v_current_status text;
  v_renewal_pending boolean;
  v_months_label text;
  v_sub ECO.subscriptions;
begin
  if not exists (select 1 from ECO.users where id = p_owner_id and status = 'active') then
    raise exception 'unknown or inactive owner';
  end if;

  if p_months not in (1, 6, 12) then
    raise exception 'duración de suscripción inválida: %', p_months;
  end if;

  if p_file_path is null or length(trim(p_file_path)) = 0 then
    raise exception 'el comprobante de pago es obligatorio';
  end if;

  select status, renewal_pending into v_current_status, v_renewal_pending
  from ECO.subscriptions where user_id = p_owner_id;

  if v_current_status = 'pending' or v_renewal_pending then
    raise exception 'ya existe una solicitud de suscripción pendiente';
  end if;

  v_months_label := case p_months when 1 then '1 mes' when 6 then '6 meses' else '12 meses' end;

  if v_current_status = 'active' then
    insert into ECO.subscription_history (user_id, action, justification, file_path, requested_months)
    values (p_owner_id, 'solicitud', format('PENDIENTE. Solicitud de renovación de %s.', v_months_label), p_file_path, p_months);

    update ECO.subscriptions set renewal_pending = true where user_id = p_owner_id returning * into v_sub;
    return v_sub;
  end if;

  insert into ECO.subscription_history (user_id, action, justification, file_path, requested_months)
  values (p_owner_id, 'solicitud', format('PENDIENTE. Solicitud de %s.', v_months_label), p_file_path, p_months);

  if v_current_status is null then
    insert into ECO.subscriptions (user_id, status) values (p_owner_id, 'pending') returning * into v_sub;
  else
    update ECO.subscriptions set status = 'pending' where user_id = p_owner_id returning * into v_sub;
  end if;

  return v_sub;
end;
$$;

-- 0001_init.sql's "alter default privileges ... grant all on functions to anon, authenticated,
-- service_role" grants EXECUTE to anon/authenticated on every new function by default; revoking
-- only from public (as the other RPCs in this codebase do) would NOT be enough here, since this
-- one has no internal is_admin()-style check of its own to fall back on.
revoke execute on function ECO.request_subscription_mobile(uuid, integer, text) from public, anon, authenticated;
grant execute on function ECO.request_subscription_mobile(uuid, integer, text) to service_role;
