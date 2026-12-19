-- 0029_promotions_expiry_without_subscription_test.sql — pgTAP para
-- ECO.enforce_promotion_status_change / ECO.enforce_promotion_delete
-- (0029_promotions_expiry_without_subscription.sql).
--
-- Caso real reportado: un negocio SIN suscripción, con una promoción ya
-- vencida, reventaba `list_business_promotions_web` (0028_promotions_expiry.sql)
-- porque el auto-vencimiento disparaba el trigger de 0025 como si fuera una
-- desactivación manual.
--
-- Dos negocios distintos (A, B), cada uno con una sola promoción: el plan
-- free limita a 1 promoción CREADA por negocio en total (0026_promotions_limit.sql),
-- así que un mismo negocio no puede tener 2 filas para separar los casos.
--
-- IMPORTANTE: apunta al esquema "ECO". El esquema "public" pertenece a otro
-- proyecto y no se lee ni se modifica.

begin;
select plan(5);

set search_path to ECO, extensions;

-- Negocio A: sin suscripción, 1 promoción ya vencida (status 'active' stale).
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000f6001', 'promo-nosub-a@test.eco');
update users set first_name = 'PromoNoSubA', last_name = 'Owner', age_range = '25-34'
where auth_user_id = '00000000-0000-0000-0000-0000000f6001';

insert into businesses (owner_id, trade_name, ruc, phone, representative_email,
  latitude, longitude, main_street, secondary_street, number, reference)
select id, 'Negocio Promo Sin Suscripcion A', '603', '099', 'promo-nosub-a@test.eco', 0, 0, 'A', 'B', '1', 'R'
from users where email = 'promo-nosub-a@test.eco';

insert into products (business_id, name)
select id, 'Producto Promo Sin Suscripcion A' from businesses where representative_email = 'promo-nosub-a@test.eco';

select set_config('test.pns_business_a', (select id::text from businesses where representative_email = 'promo-nosub-a@test.eco'), false);

insert into promotions (business_id, product_id, external_code, description, start_at, end_at, status)
select current_setting('test.pns_business_a')::uuid, p.id, generate_promotion_code(current_setting('test.pns_business_a')::uuid),
  'Promo vencida sin sub A', now() - interval '3 days', now() - interval '1 day', 'active'
from products p where p.business_id = current_setting('test.pns_business_a')::uuid;

-- Negocio B: sin suscripción (al principio), 1 promoción todavía vigente.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000f6002', 'promo-nosub-b@test.eco');
update users set first_name = 'PromoNoSubB', last_name = 'Owner', age_range = '25-34'
where auth_user_id = '00000000-0000-0000-0000-0000000f6002';

insert into businesses (owner_id, trade_name, ruc, phone, representative_email,
  latitude, longitude, main_street, secondary_street, number, reference)
select id, 'Negocio Promo Sin Suscripcion B', '604', '099', 'promo-nosub-b@test.eco', 0, 0, 'A', 'B', '1', 'R'
from users where email = 'promo-nosub-b@test.eco';

insert into products (business_id, name)
select id, 'Producto Promo Sin Suscripcion B' from businesses where representative_email = 'promo-nosub-b@test.eco';

select set_config('test.pns_business_b', (select id::text from businesses where representative_email = 'promo-nosub-b@test.eco'), false);
select set_config('test.pns_owner_b', (select id::text from users where email = 'promo-nosub-b@test.eco'), false);

insert into promotions (business_id, product_id, external_code, description, start_at, end_at, status)
select current_setting('test.pns_business_b')::uuid, p.id, generate_promotion_code(current_setting('test.pns_business_b')::uuid),
  'Promo vigente sin sub B', now() - interval '1 hour', now() + interval '1 day', 'active'
from products p where p.business_id = current_setting('test.pns_business_b')::uuid;

-- ---------------------------------------------------------------------------
-- 1. Negocio A, sin suscripción: listar (dispara el auto-vencimiento) NO debe
--    reventar — antes de este fix, el UPDATE de auto-vencimiento chocaba
--    contra el trigger de 0025 y tiraba abajo todo el listado.
-- ---------------------------------------------------------------------------
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000f6001"}';

select lives_ok(
  format($$select * from list_business_promotions_web(%L::uuid)$$, current_setting('test.pns_business_a')),
  'list_business_promotions_web: sin suscripción, con una promoción vencida, no revienta'
);
reset role;

-- ---------------------------------------------------------------------------
-- 2. El auto-vencimiento sí dejó la promoción del negocio A en 'inactive'
--    (no se quedó atascada en 'active' por culpa del bloqueo).
-- ---------------------------------------------------------------------------
select is(
  (select status from promotions where description = 'Promo vencida sin sub A'),
  'inactive', 'promotions: sin suscripción, la vencida igual se auto-desactiva'
);

-- ---------------------------------------------------------------------------
-- 3. Regresión (negocio B, promoción vigente): la desactivación MANUAL
--    anticipada (todavía dentro de la ventana) sigue bloqueada sin
--    suscripción — no se debe haber abierto el hueco por accidente al
--    arreglar el auto-vencimiento.
-- ---------------------------------------------------------------------------
select throws_ok(
  format(
    $$select set_promotion_status_mobile((select id from promotions where description = 'Promo vigente sin sub B'), %L::uuid, false)$$,
    current_setting('test.pns_owner_b')
  ),
  'P0001', 'se requiere una suscripción activa para desactivar una promoción',
  'set_promotion_status_mobile: sin suscripción, desactivar una promoción vigente sigue bloqueado'
);

-- ---------------------------------------------------------------------------
-- 4. Borrado: nunca permitido sin suscripción (negocio B, promoción todavía
--    vigente).
-- ---------------------------------------------------------------------------
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000f6002"}';
select throws_ok(
  format($$delete from promotions where description = 'Promo vigente sin sub B'$$),
  'P0001', 'se requiere una suscripción activa para borrar una promoción',
  'promotions: borrar sin suscripción sigue bloqueado'
);
reset role;

-- ---------------------------------------------------------------------------
-- 5. Regresión positiva: con suscripción activa, borrar sí funciona.
-- ---------------------------------------------------------------------------
insert into subscriptions (user_id, status)
select id, 'active' from users where email = 'promo-nosub-b@test.eco';

set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000f6002"}';
select lives_ok(
  format($$delete from promotions where description = 'Promo vigente sin sub B'$$),
  'promotions: con suscripción activa, borrar funciona'
);
reset role;

select * from finish();
rollback;
