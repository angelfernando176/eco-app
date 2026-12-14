-- 0020_plan_limits.sql
-- Centraliza los límites por plan (hoy duplicados como números hardcodeados
-- en los triggers de 0001/0004 y en apps/web/src/features/plan/limits.ts) en
-- una tabla `ECO.plan_limits`, única fuente de verdad para web, móvil
-- (espejo en SQLite) y los triggers de enforcement. `plan` no está
-- restringido a un enum fijo: agregar un nivel de suscripción futuro es
-- insertar una fila nueva, sin migración de esquema (la lógica de qué plan
-- le corresponde a un usuario — hoy solo admin/subscribed/free — sigue
-- siendo código y habría que extenderla aparte).
--
-- Los 5 triggers de límites (negocios, productos, skills, imágenes por
-- producto, videos por negocio) leen esta tabla. OJO: un trigger BEFORE
-- INSERT corre antes que la evaluación de RLS (confirmado empíricamente),
-- así que para free (imágenes/videos en 0) el error que se ve ahora es el
-- del trigger ("... limit exceeded (max 0)"), no el 42501 de RLS que se
-- veía antes para esos casos (0004_catalog_test.sql actualizado en
-- consecuencia).
--
-- IMPORTANTE: todo vive en el esquema "ECO" (física: eco). El esquema
-- "public" pertenece a OTRO proyecto y no se lee ni se modifica. Idempotente.

-- ---------------------------------------------------------------------------
-- 1. Tabla plan_limits
-- ---------------------------------------------------------------------------
create table if not exists ECO.plan_limits (
  plan text primary key check (length(trim(plan)) > 0),
  businesses integer check (businesses is null or businesses >= 0),
  products integer check (products is null or products >= 0),
  images_per_product integer check (images_per_product is null or images_per_product >= 0),
  videos_per_business integer check (videos_per_business is null or videos_per_business >= 0),
  skills integer check (skills is null or skills >= 0),
  can_upload_logo boolean not null default false,
  can_manage_images boolean not null default false,
  can_manage_videos boolean not null default false,
  can_mark_primary_secondary boolean not null default false,
  updated_at timestamptz not null default now()
);

create trigger plan_limits_set_updated_at before update on ECO.plan_limits
  for each row execute function ECO.set_updated_at();

alter table ECO.plan_limits enable row level security;

drop policy if exists plan_limits_select_all on ECO.plan_limits;
create policy plan_limits_select_all on ECO.plan_limits
  for select using (true);

drop policy if exists plan_limits_insert_admin on ECO.plan_limits;
create policy plan_limits_insert_admin on ECO.plan_limits
  for insert to authenticated with check (ECO.is_admin());

drop policy if exists plan_limits_update_admin on ECO.plan_limits;
create policy plan_limits_update_admin on ECO.plan_limits
  for update to authenticated using (ECO.is_admin()) with check (ECO.is_admin());

drop policy if exists plan_limits_delete_admin on ECO.plan_limits;
create policy plan_limits_delete_admin on ECO.plan_limits
  for delete to authenticated using (ECO.is_admin());

-- Lectura pública (anon) además de authenticated: el registro móvil corre
-- como anon (igual que register_mobile_business) y necesita conocer el
-- límite de negocios/skills antes de tener sesión.
grant select on ECO.plan_limits to anon, authenticated, service_role;
grant insert, update, delete on ECO.plan_limits to authenticated, service_role;

insert into ECO.plan_limits (
  plan, businesses, products, images_per_product, videos_per_business, skills,
  can_upload_logo, can_manage_images, can_manage_videos, can_mark_primary_secondary
) values
  ('free', 1, 1, 0, 0, 1, false, false, false, false),
  ('subscribed', 7, 7, 7, 2, 10, true, true, true, false),
  ('admin', null, null, 10, 10, null, true, true, true, true)
on conflict (plan) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Triggers: businesses/products/skills pasan a leer plan_limits.
-- ---------------------------------------------------------------------------
create or replace function ECO.enforce_businesses_limit() returns trigger as $$
declare active_sub boolean; owned integer; max_businesses integer;
begin
  if ECO.is_admin() then return new; end if;

  perform 1 from ECO.users where id = new.owner_id for update;
  select exists (select 1 from ECO.subscriptions where user_id = new.owner_id and status = 'active') into active_sub;
  select businesses into max_businesses from ECO.plan_limits where plan = case when active_sub then 'subscribed' else 'free' end;
  select count(*) into owned from ECO.businesses where owner_id = new.owner_id;
  if max_businesses is not null and owned >= max_businesses then
    raise exception 'business limit exceeded (max %)', max_businesses;
  end if;
  return new;
end; $$ language plpgsql;

create or replace function ECO.enforce_products_limit() returns trigger as $$
declare subscribed boolean; max_products integer; current_products integer;
begin
  if ECO.is_admin() then return new; end if;

  perform 1 from ECO.businesses where id = new.business_id for update;
  select exists (
    select 1 from ECO.subscriptions s
    join ECO.businesses b on b.id = new.business_id and s.user_id = b.owner_id and s.status = 'active'
  ) into subscribed;
  select products into max_products from ECO.plan_limits where plan = case when subscribed then 'subscribed' else 'free' end;
  select count(*) into current_products from ECO.products where business_id = new.business_id;
  if max_products is not null and current_products >= max_products then
    raise exception 'product limit exceeded (max %)', max_products;
  end if;
  return new;
end; $$ language plpgsql;

create or replace function ECO.enforce_skills_limit() returns trigger as $$
declare subscribed boolean; max_skills integer; current_skills integer;
begin
  if ECO.is_admin() then return new; end if;
  select exists (
    select 1 from ECO.subscriptions s join ECO.businesses b on b.id = new.business_id and s.user_id = b.owner_id and s.status = 'active'
  ) into subscribed;
  select skills into max_skills from ECO.plan_limits where plan = case when subscribed then 'subscribed' else 'free' end;
  select count(*) into current_skills from ECO.skills where business_id = new.business_id;
  if max_skills is not null and current_skills >= max_skills then raise exception 'skill limit exceeded (max %)', max_skills; end if;
  return new;
end; $$ language plpgsql;

create or replace function ECO.enforce_product_images_limit() returns trigger as $$
declare subscribed boolean; max_images integer; current_images integer;
begin
  if ECO.is_admin() then return new; end if;
  select exists (
    select 1 from ECO.subscriptions s
    join ECO.products p on p.id = new.product_id
    join ECO.businesses b on b.id = p.business_id and s.user_id = b.owner_id and s.status = 'active'
  ) into subscribed;
  select images_per_product into max_images from ECO.plan_limits where plan = case when subscribed then 'subscribed' else 'free' end;
  select count(*) into current_images from ECO.product_images where product_id = new.product_id;
  if max_images is not null and current_images >= max_images then raise exception 'product image limit exceeded (max %)', max_images; end if;
  return new;
end; $$ language plpgsql;

create or replace function ECO.enforce_videos_limit() returns trigger as $$
declare subscribed boolean; max_videos integer; business_videos integer;
begin
  if ECO.is_admin() then return new; end if;
  select exists (
    select 1 from ECO.subscriptions s join ECO.businesses b on b.id = new.business_id and s.user_id = b.owner_id and s.status = 'active'
  ) into subscribed;
  select videos_per_business into max_videos from ECO.plan_limits where plan = case when subscribed then 'subscribed' else 'free' end;
  select count(*) into business_videos from ECO.videos where business_id = new.business_id;
  if max_videos is not null and business_videos >= max_videos then raise exception 'video limit exceeded per business (max %)', max_videos; end if;
  return new;
end; $$ language plpgsql;
