-- 0031_temp_disable_rating_daily_limit_test.sql — pgTAP para el bypass
-- TEMPORAL del límite de 24h en ECO.submit_rating
-- (0031_temp_disable_rating_daily_limit.sql). Ver la cabecera de esa
-- migración para el motivo (T16) y cómo revertir.
--
-- IMPORTANTE: apunta al esquema "ECO". El esquema "public" pertenece a otro
-- proyecto y no se lee ni se modifica.

begin;
select plan(4);

set search_path to ECO, extensions;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000f8001', 'rate-temp-owner@test.eco');
update users set first_name = 'RateTemp', last_name = 'Owner', age_range = '25-34'
where auth_user_id = '00000000-0000-0000-0000-0000000f8001';

insert into businesses (owner_id, trade_name, ruc, phone, representative_email,
  latitude, longitude, main_street, secondary_street, number, reference)
select id, 'Negocio Rating Temp', '606', '099', 'rate-temp-owner@test.eco', 0, 0, 'A', 'B', '1', 'R'
from users where email = 'rate-temp-owner@test.eco';

insert into users (first_name, last_name, age_range, email, type, status)
values ('Mobile', 'RaterTemp', '18-24', 'mobile-rater-temp@test.eco', 2, 'active');

-- ---------------------------------------------------------------------------
-- 1-3. Tres calificaciones seguidas, mismo usuario, mismo negocio, sin
--      esperar ningún tiempo: las 3 deben aceptarse mientras 0031 esté
--      activa (antes de 0031, la 2da y 3ra habrían fallado con P0001).
-- ---------------------------------------------------------------------------
select lives_ok($$
  select ECO.submit_rating(
    (select id from users where email = 'mobile-rater-temp@test.eco'),
    (select id from businesses where trade_name = 'Negocio Rating Temp'),
    5::smallint, 'Primera calificación'
  )
$$, 'submit_rating (TEMPORAL): 1ra calificación se acepta');

select lives_ok($$
  select ECO.submit_rating(
    (select id from users where email = 'mobile-rater-temp@test.eco'),
    (select id from businesses where trade_name = 'Negocio Rating Temp'),
    4::smallint, 'Segunda calificación, mismo minuto'
  )
$$, 'submit_rating (TEMPORAL): 2da calificación inmediata ya no se bloquea');

select lives_ok($$
  select ECO.submit_rating(
    (select id from users where email = 'mobile-rater-temp@test.eco'),
    (select id from businesses where trade_name = 'Negocio Rating Temp'),
    3::smallint, 'Tercera calificación, mismo minuto'
  )
$$, 'submit_rating (TEMPORAL): 3ra calificación inmediata tampoco se bloquea');

-- ---------------------------------------------------------------------------
-- 4. Regresión: el resto de las reglas de submit_rating sigue intacto (0031
--    solo quita el chequeo de 24h, nada más).
-- ---------------------------------------------------------------------------
select throws_ok($$
  select ECO.submit_rating(
    (select id from users where email = 'mobile-rater-temp@test.eco'),
    (select id from businesses where trade_name = 'Negocio Rating Temp'),
    4::smallint, ''
  )
$$, 'P0001', NULL, 'submit_rating (regresión): comentario vacío se sigue rechazando');

select * from finish();
rollback;
