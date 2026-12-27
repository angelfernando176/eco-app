-- 0034_promotions_feed_include_upcoming_test.sql — pgTAP tests para S35:
-- ECO.search_promotions_mobile debe incluir promociones futuras y seguir
-- excluyendo las vencidas (0034_promotions_feed_include_upcoming.sql).
--
-- IMPORTANTE: apunta al esquema "ECO". El esquema "public" pertenece a otro
-- proyecto y no se lee ni se modifica.

begin;
select plan(4);

set search_path to ECO, extensions;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000f60001', 'promo-feed-owner@test.eco');
update users set first_name = 'PromoFeed', last_name = 'Owner', age_range = '25-34'
where auth_user_id = '00000000-0000-0000-0000-000000f60001';

-- Suscripción activa: el plan free solo admite crear 1 promoción por negocio
-- (0026_promotions_limit.sql) y este test necesita 3.
insert into subscriptions (user_id, status)
select id, 'active' from users where email = 'promo-feed-owner@test.eco';

insert into businesses (owner_id, trade_name, ruc, phone, representative_email,
  latitude, longitude, main_street, secondary_street, number, reference)
select id, 'Negocio Promo Feed', '604', '099', 'promo-feed-owner@test.eco', 0, 0, 'A', 'B', '1', 'R'
from users where email = 'promo-feed-owner@test.eco';

insert into products (business_id, name)
select id, 'Producto Promo Feed' from businesses where representative_email = 'promo-feed-owner@test.eco';

select set_config('test.pf_business', (select id::text from businesses where representative_email = 'promo-feed-owner@test.eco'), false);

-- Vigente ahora mismo.
insert into promotions (business_id, product_id, external_code, description, start_at, end_at, status)
select current_setting('test.pf_business')::uuid, p.id, generate_promotion_code(current_setting('test.pf_business')::uuid),
  'Promo vigente ahora', now() - interval '1 hour', now() + interval '1 hour', 'active'
from products p where p.business_id = current_setting('test.pf_business')::uuid;

-- Futura: todavía no empieza (el caso real reportado por el usuario).
insert into promotions (business_id, product_id, external_code, description, start_at, end_at, status)
select current_setting('test.pf_business')::uuid, p.id, generate_promotion_code(current_setting('test.pf_business')::uuid),
  'Promo futura', now() + interval '2 days', now() + interval '3 days', 'active'
from products p where p.business_id = current_setting('test.pf_business')::uuid;

-- Ya vencida: debe seguir sin aparecer.
insert into promotions (business_id, product_id, external_code, description, start_at, end_at, status)
select current_setting('test.pf_business')::uuid, p.id, generate_promotion_code(current_setting('test.pf_business')::uuid),
  'Promo vencida', now() - interval '3 days', now() - interval '1 day', 'active'
from products p where p.business_id = current_setting('test.pf_business')::uuid;

set local role anon;

select is(
  (select count(*)::int from search_promotions_mobile(null)),
  2, 'search_promotions_mobile: muestra la vigente y la futura, no la vencida'
);

select ok(
  exists(select 1 from search_promotions_mobile(null) where description = 'Promo vigente ahora'),
  'search_promotions_mobile: la vigente ahora aparece'
);

select ok(
  exists(select 1 from search_promotions_mobile(null) where description = 'Promo futura'),
  'search_promotions_mobile: la futura (no empezada) ahora SÍ aparece (S35)'
);

select ok(
  not exists(select 1 from search_promotions_mobile(null) where description = 'Promo vencida'),
  'search_promotions_mobile: la vencida sigue sin aparecer'
);

reset role;
select * from finish();
rollback;
