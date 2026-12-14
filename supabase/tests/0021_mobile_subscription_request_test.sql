-- 0021_mobile_subscription_request_test.sql — tests pgTAP para el flujo de
-- suscripción móvil sin sesión de Auth: get_mobile_subscription_summary,
-- request_subscription_mobile, y la lectura de subscription_prices por anon.
--
-- IMPORTANTE: apunta al esquema "ECO". El esquema "public" pertenece a otro
-- proyecto y no se lee ni se modifica.

begin;
select plan(12);

set search_path to ECO, extensions;

-- ---------------------------------------------------------------------------
-- Datos base: una cuenta móvil (type=2) sin sesión de Auth.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000e2101', 'mob-sub@test.eco');
update users set first_name = 'Mob', last_name = 'Sub', age_range = '25-34', type = 2
where auth_user_id = '00000000-0000-0000-0000-0000000e2101';

-- anon no puede leer ECO.users (sin política de select para anon); en la app real el dueño
-- móvil ya tiene su propio id guardado localmente, nunca lo busca con un select. Para el test,
-- lo resolvemos una vez como el rol por defecto y lo guardamos en una GUC de sesión.
select set_config('test.mob_sub_id', id::text, false) from users where email = 'mob-sub@test.eco';

-- ---------------------------------------------------------------------------
-- 1. subscription_prices: anon puede leer.
-- ---------------------------------------------------------------------------
set local role anon;
select lives_ok($$ select * from subscription_prices $$, 'anon puede leer subscription_prices');
reset role;

-- ---------------------------------------------------------------------------
-- 2. get_mobile_subscription_summary: dueño desconocido rechazado; dueño
--    válido sin suscripción devuelve una fila vacía (sin excepción).
-- ---------------------------------------------------------------------------
set local role anon;

select throws_ok($$
  select * from ECO.get_mobile_subscription_summary(gen_random_uuid())
$$, 'P0001', NULL, 'get_mobile_subscription_summary: dueño desconocido rechazado');

select is(
  (select count(*)::int from ECO.get_mobile_subscription_summary(current_setting('test.mob_sub_id')::uuid)),
  0,
  'get_mobile_subscription_summary: sin suscripción devuelve 0 filas'
);
reset role;

-- ---------------------------------------------------------------------------
-- 3. request_subscription_mobile: solo service_role puede ejecutarlo.
-- ---------------------------------------------------------------------------
set local role anon;
select throws_ok($$
  select ECO.request_subscription_mobile(current_setting('test.mob_sub_id')::uuid, 1, 'mob-sub/comprobante.png')
$$, '42501', NULL, 'request_subscription_mobile: anon no puede ejecutarlo directamente');
reset role;

set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000e2101"}';
select throws_ok($$
  select ECO.request_subscription_mobile(current_setting('test.mob_sub_id')::uuid, 1, 'mob-sub/comprobante.png')
$$, '42501', NULL, 'request_subscription_mobile: authenticated tampoco puede ejecutarlo directamente');
reset role;

-- ---------------------------------------------------------------------------
-- 4. request_subscription_mobile (como service_role, simulando la Edge
--    Function): valida dueño, meses, comprobante, y la transición a pending.
-- ---------------------------------------------------------------------------
set local role service_role;

select throws_ok($$
  select ECO.request_subscription_mobile(gen_random_uuid(), 1, 'x/comprobante.png')
$$, 'P0001', NULL, 'request_subscription_mobile: dueño desconocido rechazado');

select throws_ok($$
  select ECO.request_subscription_mobile(current_setting('test.mob_sub_id')::uuid, 3, 'mob-sub/comprobante.png')
$$, 'P0001', NULL, 'request_subscription_mobile: duración inválida rechazada');

select throws_ok($$
  select ECO.request_subscription_mobile(current_setting('test.mob_sub_id')::uuid, 1, null)
$$, 'P0001', NULL, 'request_subscription_mobile: comprobante obligatorio');

select lives_ok($$
  select ECO.request_subscription_mobile(current_setting('test.mob_sub_id')::uuid, 6, 'mob-sub/comprobante.png')
$$, 'request_subscription_mobile: solicitud válida no lanza error');

select is(
  (select status from subscriptions where user_id = current_setting('test.mob_sub_id')::uuid),
  'pending',
  'request_subscription_mobile: la suscripción queda pending'
);

select throws_ok($$
  select ECO.request_subscription_mobile(current_setting('test.mob_sub_id')::uuid, 12, 'mob-sub/comprobante-2.png')
$$, 'P0001', NULL, 'request_subscription_mobile: no se puede solicitar con una pendiente');

reset role;

-- ---------------------------------------------------------------------------
-- 5. get_mobile_subscription_summary refleja el estado pending recién creado.
-- ---------------------------------------------------------------------------
set local role anon;
select is(
  (select status from ECO.get_mobile_subscription_summary(current_setting('test.mob_sub_id')::uuid)),
  'pending',
  'get_mobile_subscription_summary: refleja el estado pending'
);
reset role;

select * from finish();
rollback;
