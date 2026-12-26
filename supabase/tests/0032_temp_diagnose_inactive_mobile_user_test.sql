-- 0032_temp_diagnose_inactive_mobile_user_test.sql — pgTAP para el
-- diagnóstico TEMPORAL de "unknown or inactive mobile user"
-- (0032_temp_diagnose_inactive_mobile_user.sql). Ver la cabecera de esa
-- migración para el motivo (T16/T24/T25) y cómo revertir.
--
-- ACTUALIZADO por 0033_allow_business_owner_rating.sql (T26): el diagnóstico
-- cumplió su propósito (encontró la causa real: id type=1 válido, rechazado
-- solo por el chequeo type=2). 0033 ya NO distingue por type ni usa mensajes
-- separados; estas aserciones se actualizan para reflejar el comportamiento
-- final (no se borra el archivo para conservar la cobertura ya existente;
-- ver 0033_allow_business_owner_rating_test.sql para el caso nuevo cubierto
-- explícitamente como fix).
--
-- IMPORTANTE: apunta al esquema "ECO". El esquema "public" pertenece a otro
-- proyecto y no se lee ni se modifica.

begin;
select plan(5);

set search_path to ECO, extensions;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000f8101', 'diag-owner@test.eco');
update users set first_name = 'Diag', last_name = 'Owner', age_range = '25-34'
where auth_user_id = '00000000-0000-0000-0000-0000000f8101';

insert into businesses (owner_id, trade_name, ruc, phone, representative_email,
  latitude, longitude, main_street, secondary_street, number, reference)
select id, 'Negocio Diag', '606', '099', 'diag-owner@test.eco', 0, 0, 'A', 'B', '1', 'R'
from users where email = 'diag-owner@test.eco';

insert into users (first_name, last_name, age_range, email, type, status)
values ('Mobile', 'DiagActive', '18-24', 'mobile-diag-active@test.eco', 2, 'active');

insert into users (first_name, last_name, age_range, email, type, status)
values ('Mobile', 'DiagInactive', '18-24', 'mobile-diag-inactive@test.eco', 2, 'inactive');

-- ---------------------------------------------------------------------------
-- 1. Id que no existe en absoluto en ECO.users.
-- ---------------------------------------------------------------------------
select throws_ok($$
  select ECO.submit_rating(
    '00000000-0000-0000-0000-00000000dead'::uuid,
    (select id from businesses where trade_name = 'Negocio Diag'),
    5::smallint, 'No deberia existir este id'
  )
$$, 'P0001', 'unknown or inactive mobile user', 'submit_rating rechaza id inexistente (mensaje único post-0033)');

-- ---------------------------------------------------------------------------
-- 2. ACTUALIZADO (0033/T26): un usuario web (type = 1, dueño del negocio)
--    YA NO es rechazado por su type — ahora puede calificar, igual que ya
--    podía pedir citas. Este era exactamente el caso real de T16 en
--    producción.
-- ---------------------------------------------------------------------------
select lives_ok($$
  select ECO.submit_rating(
    (select id from users where email = 'diag-owner@test.eco'),
    (select id from businesses where trade_name = 'Negocio Diag'),
    5::smallint, 'Soy el dueno y ahora si puedo calificar'
  )
$$, 'submit_rating (0033/T26): dueño de negocio (type=1) activo ya puede calificar');

-- ---------------------------------------------------------------------------
-- 3. Id móvil existente pero desactivado: sigue rechazado, con el mensaje
--    único post-0033 (ya no 'is not active (status=inactive)').
-- ---------------------------------------------------------------------------
select throws_ok($$
  select ECO.submit_rating(
    (select id from users where email = 'mobile-diag-inactive@test.eco'),
    (select id from businesses where trade_name = 'Negocio Diag'),
    5::smallint, 'Cuenta movil desactivada'
  )
$$, 'P0001', 'unknown or inactive mobile user', 'submit_rating rechaza cuenta desactivada (mensaje único post-0033)');

-- ---------------------------------------------------------------------------
-- 4-5. Regresión: un usuario móvil activo real sigue pudiendo calificar, y
--      el resto de las reglas (negocio inexistente) sigue intacto.
-- ---------------------------------------------------------------------------
select lives_ok($$
  select ECO.submit_rating(
    (select id from users where email = 'mobile-diag-active@test.eco'),
    (select id from businesses where trade_name = 'Negocio Diag'),
    5::smallint, 'Calificacion normal'
  )
$$, 'submit_rating (regresión): usuario móvil activo real sigue funcionando');

select throws_ok($$
  select ECO.submit_rating(
    (select id from users where email = 'mobile-diag-active@test.eco'),
    '00000000-0000-0000-0000-00000000dead'::uuid,
    5::smallint, 'Negocio inexistente'
  )
$$, 'P0001', 'unknown business', 'submit_rating (regresión): negocio inexistente se sigue rechazando');

select * from finish();
rollback;
