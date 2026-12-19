-- 0028_promotions_expiry_test.sql — tests pgTAP para el vencimiento "al vuelo"
-- de promociones (ECO.expire_promotions_if_lapsed /
-- ECO.list_business_promotions_web, 0028_promotions_expiry.sql).
--
-- IMPORTANTE: apunta al esquema "ECO". El esquema "public" pertenece a otro
-- proyecto y no se lee ni se modifica.

begin;
select plan(5);

set search_path to ECO, extensions;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000f5001', 'promo-exp-owner@test.eco');
update users set first_name = 'PromoExp', last_name = 'Owner', age_range = '25-34'
where auth_user_id = '00000000-0000-0000-0000-0000000f5001';

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000f5002', 'promo-exp-other@test.eco');
update users set first_name = 'PromoExp', last_name = 'Other', age_range = '25-34'
where auth_user_id = '00000000-0000-0000-0000-0000000f5002';

-- Suscripción activa: el plan free solo admite 1 promoción activa a la vez
-- (0026_promotions_limit.sql) y este test necesita 2 simultáneas.
insert into subscriptions (user_id, status)
select id, 'active' from users where email = 'promo-exp-owner@test.eco';

insert into businesses (owner_id, trade_name, ruc, phone, representative_email,
  latitude, longitude, main_street, secondary_street, number, reference)
select id, 'Negocio Promo Vencida', '602', '099', 'promo-exp-owner@test.eco', 0, 0, 'A', 'B', '1', 'R'
from users where email = 'promo-exp-owner@test.eco';

insert into products (business_id, name)
select id, 'Producto Promo Vencida' from businesses where representative_email = 'promo-exp-owner@test.eco';

select set_config('test.pe_business', (select id::text from businesses where representative_email = 'promo-exp-owner@test.eco'), false);

-- Promoción marcada 'active' cuya ventana ya terminó (el caso real reportado
-- por el usuario: la web la seguía mostrando "Activa" para siempre).
insert into promotions (business_id, product_id, external_code, description, start_at, end_at, status)
select current_setting('test.pe_business')::uuid, p.id, generate_promotion_code(current_setting('test.pe_business')::uuid),
  'Promo vencida', now() - interval '3 days', now() - interval '1 day', 'active'
from products p where p.business_id = current_setting('test.pe_business')::uuid;

select set_config('test.pe_promo', (select id::text from promotions where description = 'Promo vencida'), false);

-- Promoción vigente, nunca debe tocarse.
insert into promotions (business_id, product_id, external_code, description, start_at, end_at, status)
select current_setting('test.pe_business')::uuid, p.id, generate_promotion_code(current_setting('test.pe_business')::uuid),
  'Promo vigente', now() - interval '1 day', now() + interval '1 day', 'active'
from products p where p.business_id = current_setting('test.pe_business')::uuid;

-- ---------------------------------------------------------------------------
-- 1. Un dueño ajeno no puede listar (ni, de paso, forzar el vencimiento).
-- ---------------------------------------------------------------------------
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000f5002"}';
select throws_ok(
  format($$select * from list_business_promotions_web(%L::uuid)$$, current_setting('test.pe_business')),
  'P0001', NULL, 'list_business_promotions_web: dueño ajeno no puede listar'
);
reset role;

-- ---------------------------------------------------------------------------
-- 2. El dueño real ve ambas filas, y la vencida ya aparece 'inactive'.
-- ---------------------------------------------------------------------------
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000f5001"}';

select is(
  (select count(*)::int from list_business_promotions_web(current_setting('test.pe_business')::uuid)),
  2, 'list_business_promotions_web: el dueño ve sus 2 promociones'
);
select is(
  (select status from list_business_promotions_web(current_setting('test.pe_business')::uuid)
   where id = current_setting('test.pe_promo')::uuid),
  'inactive', 'list_business_promotions_web: la vencida se auto-desactiva al listar'
);
reset role;

-- ---------------------------------------------------------------------------
-- 3. Persistido: el UPDATE del auto-vencimiento quedó realmente guardado
--    (no solo en el resultado de la función), y la vigente no se tocó.
-- ---------------------------------------------------------------------------
select is(
  (select status from promotions where id = current_setting('test.pe_promo')::uuid),
  'inactive', 'promotions: el status vencido quedó persistido en la tabla'
);
select is(
  (select status from promotions where description = 'Promo vigente'),
  'active', 'promotions: la promoción vigente no se toca'
);

select * from finish();
rollback;
