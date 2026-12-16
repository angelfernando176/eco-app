-- 0026_promotions_limit.sql
-- Límite de promociones por plan (S5, odd/tasks/review-fixes-promotions-citas-ratings.md):
-- el plan `free` queda limitado a 1 promoción CREADA por negocio. Antes no
-- existía ningún límite de creación: `0024_promotions.sql` solo limita
-- ACTIVAR una segunda promoción a la vez (set_promotion_status_mobile), no
-- crearlas — un negocio sin suscripción podía crear promociones ilimitadas
-- (todas quedan 'inactive' hasta que el dueño las activa una por una).
--
-- Mismo patrón que enforce_products_limit (0020_plan_limits.sql): nueva
-- columna `max_promotions` en ECO.plan_limits (free=1, subscribed/admin=null
-- sin límite) + trigger BEFORE INSERT en ECO.promotions.
--
-- IMPORTANTE: todo vive en el esquema "ECO" (física: eco). El esquema
-- "public" pertenece a OTRO proyecto y no se lee ni se modifica. Idempotente.

alter table ECO.plan_limits add column if not exists max_promotions integer
  check (max_promotions is null or max_promotions >= 0);

update ECO.plan_limits set max_promotions = 1 where plan = 'free';
update ECO.plan_limits set max_promotions = null where plan in ('subscribed', 'admin');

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
  select count(*) into current_promos from ECO.promotions where business_id = new.business_id;
  if max_promos is not null and current_promos >= max_promos then
    raise exception 'promotion limit exceeded (max %)', max_promos;
  end if;
  return new;
end; $$ language plpgsql;

drop trigger if exists promotions_enforce_limit on ECO.promotions;
create trigger promotions_enforce_limit before insert on ECO.promotions
  for each row execute function ECO.enforce_promotions_limit();
