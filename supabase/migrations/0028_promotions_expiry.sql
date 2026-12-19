-- 0028_promotions_expiry.sql
-- Corrige un hueco encontrado en pruebas reales: la pestaña web "Promociones"
-- (PromotionsTab.tsx) mostraba "Activa" leyendo únicamente la columna
-- `status`, sin chequear si `end_at` ya pasó. Una promoción vencida seguía
-- marcada `status='active'` para siempre porque nada la desactivaba, pese a
-- que el propio texto de ayuda de la web prometía "se desactiva sola cuando
-- termine el período" (nunca implementado). El cliente móvil sí filtraba
-- correctamente por `now() between start_at and end_at`
-- (search_promotions_mobile / list_business_promotions_mobile), así que la
-- promoción nunca aparecía ahí — comportamiento correcto del lado móvil, el
-- bug real estaba en la falsa etiqueta "Activa" de la web.
--
-- Mismo patrón ya usado para suscripciones (0019/0021_*.sql,
-- expire_subscription_if_lapsed): no hay pg_cron disponible en este proyecto,
-- así que el vencimiento se evalúa "al vuelo" la próxima vez que algo lee las
-- promociones del negocio.
--
-- IMPORTANTE: todo vive en el esquema "ECO" (física: eco). El esquema
-- "public" pertenece a OTRO proyecto y no se lee ni se modifica. Idempotente.

-- Desactiva en bloque las promociones vencidas de un negocio (status='active'
-- pero end_at <= now()). No usa p_owner_id: la llama siempre
-- list_business_promotions_web, que ya validó el dueño antes.
create or replace function ECO.expire_promotions_if_lapsed(p_business_id uuid)
returns void
language plpgsql security definer set search_path = ECO, extensions as $$
begin
  update ECO.promotions
  set status = 'inactive'
  where business_id = p_business_id
    and status = 'active'
    and end_at <= now();
end;
$$;

revoke execute on function ECO.expire_promotions_if_lapsed(uuid) from public, anon, authenticated;

-- Dueño autenticado (web): lista las promociones de su negocio, auto-expirando
-- antes de devolver filas. Mismo patrón de resolución de dueño por auth.uid()
-- que ECO.reschedule_appointment_web (0027_appointments_web.sql).
create or replace function ECO.list_business_promotions_web(p_business_id uuid)
returns table (
  id uuid, business_id uuid, product_id uuid, external_code text, description text,
  image_path text, start_at timestamptz, end_at timestamptz, status text, created_at timestamptz
)
language plpgsql security definer set search_path = ECO, extensions as $$
begin
  if not (ECO.is_admin() or ECO.owns_business(p_business_id)) then
    raise exception 'unknown or not owned business';
  end if;

  perform ECO.expire_promotions_if_lapsed(p_business_id);

  return query
    select pr.id, pr.business_id, pr.product_id, pr.external_code, pr.description, pr.image_path,
           pr.start_at, pr.end_at, pr.status, pr.created_at
    from ECO.promotions pr
    where pr.business_id = p_business_id
    order by pr.created_at desc;
end;
$$;

revoke execute on function ECO.list_business_promotions_web(uuid) from public, anon;
grant execute on function ECO.list_business_promotions_web(uuid) to authenticated;
