-- 0030_promotions_limit_per_product_test.sql — pgTAP para el límite de
-- creación "1 promoción por PRODUCTO" (ECO.enforce_promotions_limit,
-- 0030_promotions_limit_per_product.sql).
--
-- El plan free también limita a 1 producto por negocio (enforce_products_limit,
-- 0020_plan_limits.sql), así que un negocio free nunca llega a tener 2
-- productos por sí solo. El caso donde "por producto" difiere de "por
-- negocio" es real igual: un negocio que SE SUSCRIBIÓ, creó varios productos
-- (sin límite con suscripción), y luego perdió la suscripción — los
-- productos ya creados quedan (no se borran), y cada uno debe poder tener su
-- propia promoción en vez de compartir un único cupo de negocio.
--
-- IMPORTANTE: apunta al esquema "ECO". El esquema "public" pertenece a otro
-- proyecto y no se lee ni se modifica.

begin;
select plan(3);

set search_path to ECO, extensions;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000f7001', 'promo-perprod-owner@test.eco');
update users set first_name = 'PromoPerProd', last_name = 'Owner', age_range = '25-34'
where auth_user_id = '00000000-0000-0000-0000-0000000f7001';

-- Con suscripción al principio, para poder crear 2 productos.
insert into subscriptions (user_id, status)
select id, 'active' from users where email = 'promo-perprod-owner@test.eco';

insert into businesses (owner_id, trade_name, ruc, phone, representative_email,
  latitude, longitude, main_street, secondary_street, number, reference)
select id, 'Negocio Promo Por Producto', '605', '099', 'promo-perprod-owner@test.eco', 0, 0, 'A', 'B', '1', 'R'
from users where email = 'promo-perprod-owner@test.eco';

insert into products (business_id, name)
select id, 'Producto A' from businesses where representative_email = 'promo-perprod-owner@test.eco';
insert into products (business_id, name)
select id, 'Producto B' from businesses where representative_email = 'promo-perprod-owner@test.eco';

-- Promoción para el producto A, mientras todavía hay suscripción.
insert into promotions (business_id, product_id, external_code, description, start_at, end_at, status)
select b.id, p.id, generate_promotion_code(b.id), 'Promo A1', now(), now() + interval '1 day', 'inactive'
from businesses b join products p on p.business_id = b.id and p.name = 'Producto A'
where b.representative_email = 'promo-perprod-owner@test.eco';

-- La suscripción se pierde (los 2 productos ya creados quedan como están).
update subscriptions set status = 'inactive'
where user_id = (select id from users where email = 'promo-perprod-owner@test.eco');

-- ---------------------------------------------------------------------------
-- 1. Sin suscripción, con producto A ya usado: SÍ puede crear la primera
--    promoción del producto B (antes de este fix, 0026 contaba por negocio y
--    esto fallaba porque el negocio ya tenía 1 promoción creada).
-- ---------------------------------------------------------------------------
select lives_ok($$
  insert into promotions (business_id, product_id, external_code, description, start_at, end_at, status)
  select b.id, p.id, generate_promotion_code(b.id), 'Promo B1', now(), now() + interval '1 day', 'inactive'
  from businesses b join products p on p.business_id = b.id and p.name = 'Producto B'
  where b.representative_email = 'promo-perprod-owner@test.eco'
$$, 'promotions: sin suscripción, puede crear la 1ra promoción de OTRO producto del mismo negocio');

-- ---------------------------------------------------------------------------
-- 2. Regresión: una 2da promoción para el MISMO producto A sigue bloqueada.
-- ---------------------------------------------------------------------------
select throws_ok($$
  insert into promotions (business_id, product_id, external_code, description, start_at, end_at, status)
  select b.id, p.id, generate_promotion_code(b.id), 'Promo A2', now(), now() + interval '1 day', 'inactive'
  from businesses b join products p on p.business_id = b.id and p.name = 'Producto A'
  where b.representative_email = 'promo-perprod-owner@test.eco'
$$, 'P0001', NULL, 'promotions: sin suscripción, sigue sin poder crear una 2da promoción del MISMO producto');

-- ---------------------------------------------------------------------------
-- 3. Conteo final: 2 promociones creadas en total para este negocio (A1, B1).
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from promotions pr join businesses b on b.id = pr.business_id
   where b.representative_email = 'promo-perprod-owner@test.eco'),
  2, 'promotions: A1 y B1 quedaron creadas, A2 no'
);

select * from finish();
rollback;
