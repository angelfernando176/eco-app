-- 0030_promotions_limit_per_product.sql
-- Cambia el límite de creación de promociones del plan free de "1 promoción
-- por NEGOCIO, de por vida" (0026_promotions_limit.sql) a "1 promoción por
-- PRODUCTO" — decisión explícita del usuario tras encontrar, al corregir
-- 0029, que la regla anterior era más estricta de lo que describió: "Solo
-- podia crear una propoción por producto (evidentemente sin suscripción no
-- permite el ingreso de nuevos productos)".
--
-- Con 0029 (borrado bloqueado sin suscripción), contar por NEGOCIO hacía que
-- un negocio free que ya usó su única promoción (incluso vencida) nunca
-- pudiera crear otra, en ningún producto, sin suscribirse. Contar por
-- PRODUCTO deja que cada producto tenga su propia promoción (1 cada uno),
-- consistente con "poner promoción a todos los productos" como beneficio
-- exclusivo de la suscripción (S3/S5, odd/tasks/promotions.md): sin
-- suscripción, cada producto individual sigue limitado a 1 promoción de por
-- vida (no puede renovarla sin suscribirse, por el mismo motivo de 0029),
-- pero un negocio con varios productos ya no queda bloqueado por completo
-- tras usar la promoción de uno solo.
--
-- IMPORTANTE: todo vive en el esquema "ECO" (física: eco). El esquema
-- "public" pertenece a OTRO proyecto y no se lee ni se modifica. Idempotente.

create or replace function ECO.enforce_promotions_limit() returns trigger as $$
declare subscribed boolean; max_promos integer; current_promos integer;
begin
  if ECO.is_admin() then return new; end if;

  perform 1 from ECO.businesses where id = new.business_id for update;
  select exists (
    select 1 from ECO.subscriptions s
    join ECO.businesses b on b.id = new.business_id and s.user_id = b.owner_id and s.status = 'active'
  ) into subscribed;
  select max_promotions into max_promos from ECO.plan_limits where plan = case when subscribed then 'subscribed' else 'free' end;
  select count(*) into current_promos from ECO.promotions where product_id = new.product_id;
  if max_promos is not null and current_promos >= max_promos then
    raise exception 'promotion limit exceeded (max % per product)', max_promos;
  end if;
  return new;
end; $$ language plpgsql;
