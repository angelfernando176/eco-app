-- 0017_rating_limits_test.sql — tests pgTAP para el límite diario de
-- calificaciones y el comentario obligatorio en ECO.submit_rating.
-- Requiere la extensión pgtap. Ejecutar con: supabase test db
--
-- IMPORTANTE: apunta al esquema "ECO". El esquema "public" pertenece a otro
-- proyecto y no se lee ni se modifica.

begin;
select plan(6);

set search_path to ECO, extensions;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000011e1', 'rate-owner@test.eco');
update users set first_name = 'Rate', last_name = 'Owner', age_range = '35-44'
where auth_user_id = '00000000-0000-0000-0000-0000000011e1';

insert into businesses (owner_id, trade_name, ruc, phone, representative_email,
  latitude, longitude, main_street, secondary_street, number, reference)
select id, 'Negocio Uno', '211', '099', 'rate-owner@test.eco', 0, 0, 'A', 'B', '1', 'R'
from users where email = 'rate-owner@test.eco';

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000011e2', 'rate-owner2@test.eco');
update users set first_name = 'Rate2', last_name = 'Owner', age_range = '35-44'
where auth_user_id = '00000000-0000-0000-0000-0000000011e2';

insert into businesses (owner_id, trade_name, ruc, phone, representative_email,
  latitude, longitude, main_street, secondary_street, number, reference)
select id, 'Negocio Dos', '212', '099', 'rate-owner2@test.eco', 0, 0, 'A', 'B', '2', 'R'
from users where email = 'rate-owner2@test.eco';

insert into users (first_name, last_name, age_range, email, type, status)
values ('Mobile', 'Rater', '18-24', 'mobile-rater@test.eco', 2, 'active');

-- 1. Comentario vacío: rechaza.
select throws_ok($$
  select ECO.submit_rating(
    (select id from users where email = 'mobile-rater@test.eco'),
    (select id from businesses where trade_name = 'Negocio Uno'),
    4::smallint,
    ''
  )
$$, 'P0001', NULL, 'submit_rating rechaza comentario vacío');

-- 2. Comentario solo espacios: rechaza.
select throws_ok($$
  select ECO.submit_rating(
    (select id from users where email = 'mobile-rater@test.eco'),
    (select id from businesses where trade_name = 'Negocio Uno'),
    4::smallint,
    '   '
  )
$$, 'P0001', NULL, 'submit_rating rechaza comentario de solo espacios');

-- 3. Calificación válida con comentario: acepta.
select lives_ok($$
  select ECO.submit_rating(
    (select id from users where email = 'mobile-rater@test.eco'),
    (select id from businesses where trade_name = 'Negocio Uno'),
    5::smallint,
    'Muy bueno'
  )
$$, 'submit_rating acepta rating + comentario obligatorio');

-- 4. Misma persona, mismo negocio, dentro de 24h: TEMPORALMENTE acepta.
--    La regla permanente (rechazar) sigue documentada y cubierta por
--    0031_temp_disable_rating_daily_limit_test.sql; este assert se invierte
--    mientras 0031 esté activa (ver su cabecera) para que `supabase test db`
--    refleje el comportamiento real. Revertir a `throws_ok` junto con 0031.
select lives_ok($$
  select ECO.submit_rating(
    (select id from users where email = 'mobile-rater@test.eco'),
    (select id from businesses where trade_name = 'Negocio Uno'),
    3::smallint,
    'Otra calificación el mismo día'
  )
$$, 'submit_rating (TEMPORAL, 0031): acepta una segunda calificación al mismo negocio dentro de 24h');

-- 5. Misma persona, OTRO negocio, mismo día: acepta (límite es por usuario+negocio).
select lives_ok($$
  select ECO.submit_rating(
    (select id from users where email = 'mobile-rater@test.eco'),
    (select id from businesses where trade_name = 'Negocio Dos'),
    4::smallint,
    'Calificación a otro negocio'
  )
$$, 'submit_rating acepta calificar un negocio distinto el mismo día');

-- 6. Misma persona, mismo negocio, pero la calificación previa fue hace más de 24h: acepta.
update ratings set created_at = now() - interval '25 hours'
where business_id = (select id from businesses where trade_name = 'Negocio Uno')
  and mobile_user_id = (select id from users where email = 'mobile-rater@test.eco');

select lives_ok($$
  select ECO.submit_rating(
    (select id from users where email = 'mobile-rater@test.eco'),
    (select id from businesses where trade_name = 'Negocio Uno'),
    2::smallint,
    'Calificación pasadas 24 horas'
  )
$$, 'submit_rating acepta una nueva calificación al mismo negocio pasadas 24 horas');

select * from finish();
rollback;
