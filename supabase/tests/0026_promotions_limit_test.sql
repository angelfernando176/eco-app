-- 0026_promotions_limit_test.sql — tests pgTAP para el límite de creación de
-- promociones por plan (ECO.enforce_promotions_limit, 0026_promotions_limit.sql).
--
-- IMPORTANTE: apunta al esquema "ECO". El esquema "public" pertenece a otro
-- proyecto y no se lee ni se modifica.

begin;
select plan(5);

set search_path to ECO, extensions;

select is(
  (select max_promotions from plan_limits where plan = 'free'), 1::int, 'free: máx 1 promoción'
);
select is(
  (select max_promotions from plan_limits where plan = 'subscribed'), NULL, 'subscribed: sin límite de promociones'
);

-- ---------------------------------------------------------------------------
-- Plan free: la 2da promoción creada (sin importar su estado) falla.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000f1001', 'promo-free-owner@test.eco');
update users set first_name = 'Promo', last_name = 'Free', age_range = '25-34'
where auth_user_id = '00000000-0000-0000-0000-0000000f1001';

insert into businesses (owner_id, trade_name, ruc, phone, representative_email,
  latitude, longitude, main_street, secondary_street, number, reference)
select id, 'Negocio Promo Free', '600', '099', 'promo-free-owner@test.eco', 0, 0, 'A', 'B', '1', 'R'
from users where email = 'promo-free-owner@test.eco';

insert into products (business_id, name)
select id, 'Producto Promo Free' from businesses where representative_email = 'promo-free-owner@test.eco';

insert into promotions (business_id, product_id, external_code, description, start_at, end_at, status)
select b.id, p.id, generate_promotion_code(b.id), 'Promo 1', now(), now() + interval '1 day', 'inactive'
from businesses b join products p on p.business_id = b.id
where b.representative_email = 'promo-free-owner@test.eco';

select throws_ok($$
  insert into promotions (business_id, product_id, external_code, description, start_at, end_at, status)
  select b.id, p.id, generate_promotion_code(b.id), 'Promo 2', now(), now() + interval '1 day', 'inactive'
  from businesses b join products p on p.business_id = b.id
  where b.representative_email = 'promo-free-owner@test.eco'
$$, 'P0001', NULL, 'promotions: plan free no puede crear una 2da promoción');

-- ---------------------------------------------------------------------------
-- Plan subscribed: no hay límite de creación.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000f1002', 'promo-sub-owner@test.eco');
update users set first_name = 'Promo', last_name = 'Sub', age_range = '35-44'
where auth_user_id = '00000000-0000-0000-0000-0000000f1002';

insert into subscriptions (user_id, status)
select id, 'active' from users where email = 'promo-sub-owner@test.eco';

insert into businesses (owner_id, trade_name, ruc, phone, representative_email,
  latitude, longitude, main_street, secondary_street, number, reference)
select id, 'Negocio Promo Sub', '601', '099', 'promo-sub-owner@test.eco', 0, 0, 'A', 'B', '1', 'R'
from users where email = 'promo-sub-owner@test.eco';

insert into products (business_id, name)
select id, 'Producto Promo Sub' from businesses where representative_email = 'promo-sub-owner@test.eco';

insert into promotions (business_id, product_id, external_code, description, start_at, end_at, status)
select b.id, p.id, generate_promotion_code(b.id), 'Promo 1', now(), now() + interval '1 day', 'inactive'
from businesses b join products p on p.business_id = b.id
where b.representative_email = 'promo-sub-owner@test.eco';

select lives_ok($$
  insert into promotions (business_id, product_id, external_code, description, start_at, end_at, status)
  select b.id, p.id, generate_promotion_code(b.id), 'Promo 2', now(), now() + interval '1 day', 'inactive'
  from businesses b join products p on p.business_id = b.id
  where b.representative_email = 'promo-sub-owner@test.eco'
$$, 'promotions: plan subscribed puede crear una 2da promoción');

select is(
  (select count(*)::int from promotions pr join businesses b on b.id = pr.business_id
   where b.representative_email = 'promo-sub-owner@test.eco'),
  2,
  'subscribed: las 2 promociones quedaron creadas'
);

select * from finish();
rollback;
