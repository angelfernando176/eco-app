-- 0033_allow_business_owner_rating_test.sql — pgTAP para el fix definitivo de
-- T16 (ver odd/tasks/review-fixes-promotions-citas-ratings.md T26, S26):
-- ECO.submit_rating ahora acepta cualquier usuario activo (dueño/admin
-- type=1 o cuenta móvil type=2), igual que ya hacía
-- ECO.request_appointment_mobile (0023_appointments.sql) desde antes. Antes
-- de 0033 esto fallaba con "is not a mobile account (type=1)" cuando el
-- dispositivo móvil se autenticaba con el mismo correo de una cuenta de
-- negocio/admin (vía eco-mobile-verify-account, que sí resuelve cuentas
-- type=1) — causa raíz real de T16, confirmada en producción.
--
-- IMPORTANTE: apunta al esquema "ECO". El esquema "public" pertenece a otro
-- proyecto y no se lee ni se modifica.

begin;
select plan(5);

set search_path to ECO, extensions;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000f8201', 'owner-rate@test.eco');
update users set first_name = 'Owner', last_name = 'Rater', age_range = '25-34'
where auth_user_id = '00000000-0000-0000-0000-0000000f8201';

insert into businesses (owner_id, trade_name, ruc, phone, representative_email,
  latitude, longitude, main_street, secondary_street, number, reference)
select id, 'Negocio Owner Rate', '607', '099', 'owner-rate@test.eco', 0, 0, 'A', 'B', '1', 'R'
from users where email = 'owner-rate@test.eco';

insert into users (first_name, last_name, age_range, email, type, status)
values ('Mobile', 'Active', '18-24', 'mobile-active-0033@test.eco', 2, 'active');

insert into users (first_name, last_name, age_range, email, type, status)
values ('Mobile', 'Inactive', '18-24', 'mobile-inactive-0033@test.eco', 2, 'inactive');

-- ---------------------------------------------------------------------------
-- 1. EL FIX: un dueño de negocio / admin (type=1, activo) ahora SÍ puede
--    calificar, igual que ya podía pedir una cita (request_appointment_mobile
--    nunca exigió type=2, solo status='active').
-- ---------------------------------------------------------------------------
select lives_ok($$
  select ECO.submit_rating(
    (select id from users where email = 'owner-rate@test.eco'),
    (select id from businesses where trade_name = 'Negocio Owner Rate'),
    5::smallint, 'Como dueno tambien puedo calificar otros negocios'
  )
$$, 'submit_rating (FIX T16/T26): cuenta type=1 (dueño/admin) activa puede calificar');

-- ---------------------------------------------------------------------------
-- 2. Regresión: una cuenta móvil (type=2) activa real sigue pudiendo
--    calificar sin cambios.
-- ---------------------------------------------------------------------------
select lives_ok($$
  select ECO.submit_rating(
    (select id from users where email = 'mobile-active-0033@test.eco'),
    (select id from businesses where trade_name = 'Negocio Owner Rate'),
    4::smallint, 'Calificacion movil normal'
  )
$$, 'submit_rating (regresión): cuenta móvil type=2 activa sigue pudiendo calificar');

-- ---------------------------------------------------------------------------
-- 3. Id que no existe en absoluto: sigue rechazado con el mensaje único
--    original (sin el desglose temporal de diagnóstico de 0032).
-- ---------------------------------------------------------------------------
select throws_ok($$
  select ECO.submit_rating(
    '00000000-0000-0000-0000-00000000de30'::uuid,
    (select id from businesses where trade_name = 'Negocio Owner Rate'),
    5::smallint, 'No deberia existir este id'
  )
$$, 'P0001', 'unknown or inactive mobile user', 'submit_rating rechaza id inexistente con el mensaje único final');

-- ---------------------------------------------------------------------------
-- 4. Cuenta móvil desactivada: sigue rechazada, sin importar el type.
-- ---------------------------------------------------------------------------
select throws_ok($$
  select ECO.submit_rating(
    (select id from users where email = 'mobile-inactive-0033@test.eco'),
    (select id from businesses where trade_name = 'Negocio Owner Rate'),
    5::smallint, 'Cuenta desactivada'
  )
$$, 'P0001', 'unknown or inactive mobile user', 'submit_rating rechaza cuenta desactivada con el mensaje único final');

-- ---------------------------------------------------------------------------
-- 5. Regresión: negocio inexistente se sigue rechazando igual que antes.
-- ---------------------------------------------------------------------------
select throws_ok($$
  select ECO.submit_rating(
    (select id from users where email = 'mobile-active-0033@test.eco'),
    '00000000-0000-0000-0000-00000000de31'::uuid,
    5::smallint, 'Negocio inexistente'
  )
$$, 'P0001', 'unknown business', 'submit_rating (regresión): negocio inexistente se sigue rechazando');

select * from finish();
rollback;
