-- 0020_plan_limits_test.sql — tests pgTAP para ECO.plan_limits: seed, RLS, y
-- que los triggers de negocios/productos/skills realmente lean de la tabla
-- (no de números hardcodeados).
--
-- IMPORTANTE: apunta al esquema "ECO". El esquema "public" pertenece a otro
-- proyecto y no se lee ni se modifica.

begin;
select plan(11);

set search_path to ECO, extensions;

-- ---------------------------------------------------------------------------
-- 1. Seed + RLS de lectura/escritura.
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from plan_limits where plan in ('free', 'subscribed', 'admin')),
  3,
  'la migración siembra los 3 planes conocidos'
);

select is(
  (select skills from plan_limits where plan = 'free'), 1::int, 'free: 1 skill'
);
select is(
  (select skills from plan_limits where plan = 'subscribed'), 10::int, 'subscribed: 10 skills'
);

set local role anon;
select lives_ok($$ select * from plan_limits $$, 'anon puede leer plan_limits');
reset role;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000e1001', 'pl-user@test.eco');
update users set first_name = 'Pl', last_name = 'User', age_range = '25-34'
where auth_user_id = '00000000-0000-0000-0000-0000000e1001';

set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000e1001"}';

-- RLS "using" filtra las filas visibles para UPDATE: un no-admin no ve ninguna
-- fila para actualizar (0 filas afectadas), no lanza una excepción.
select lives_ok($$
  update plan_limits set skills = 999 where plan = 'free'
$$, 'un usuario no admin no puede editar plan_limits (no lanza, pero no afecta filas)');

select isnt(
  (select skills from plan_limits where plan = 'free'),
  999,
  'el límite no cambió porque el usuario no admin no tiene permiso de escritura'
);
reset role;

-- ---------------------------------------------------------------------------
-- 2. Los triggers leen de la tabla: cambiar el límite cambia el enforcement.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000e1002', 'pl-owner@test.eco');
update users set first_name = 'Pl', last_name = 'Owner', age_range = '25-34'
where auth_user_id = '00000000-0000-0000-0000-0000000e1002';

insert into businesses (owner_id, trade_name, ruc, phone, representative_email,
  latitude, longitude, main_street, secondary_street, number, reference)
select id, 'Negocio Plan Limits', '500', '099', 'pl-owner@test.eco', 0, 0, 'A', 'B', '1', 'R'
from users where email = 'pl-owner@test.eco';

-- Sin suscripción (plan free, 1 skill): la 2da skill falla con el límite actual.
insert into skills (business_id, name)
select id, 'skill-1' from businesses where representative_email = 'pl-owner@test.eco';

select throws_ok($$
  insert into skills (business_id, name)
  select id, 'skill-2' from businesses where representative_email = 'pl-owner@test.eco'
$$, 'P0001', NULL, 'skills: respeta el límite free (1) leído de plan_limits');

-- Subo el límite free a 2 directamente en la tabla (sin tocar el trigger):
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000000a1","app_metadata":{"role":"admin"}}';
select lives_ok($$
  update plan_limits set skills = 2 where plan = 'free'
$$, 'el admin puede subir el límite free de skills a 2');
reset role;
-- "set local" no se deshace con "reset role": sin esto, request.jwt.claims
-- seguiría marcando al admin y el trigger bypassearía el límite de nuevo.
set local "request.jwt.claims" to '{}';

select lives_ok($$
  insert into skills (business_id, name)
  select id, 'skill-2' from businesses where representative_email = 'pl-owner@test.eco'
$$, 'skills: con el límite free en 2, la 2da skill ya no falla');

select throws_ok($$
  insert into skills (business_id, name)
  select id, 'skill-3' from businesses where representative_email = 'pl-owner@test.eco'
$$, 'P0001', NULL, 'skills: la 3ra sigue fallando con el nuevo límite (2)');

-- ---------------------------------------------------------------------------
-- 3. plan sin límite (null) significa sin tope (igual que hoy para admin).
-- ---------------------------------------------------------------------------
select is(
  (select businesses from plan_limits where plan = 'admin'),
  null::int,
  'admin: businesses sin tope (null)'
);

select * from finish();
rollback;
