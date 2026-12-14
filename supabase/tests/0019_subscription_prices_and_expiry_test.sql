-- 0019_subscription_prices_and_expiry_test.sql — tests pgTAP para la tabla
-- subscription_prices, el vencimiento automático "al vuelo" de suscripciones
-- y la solicitud de renovación de una suscripción activa.
--
-- IMPORTANTE: apunta al esquema "ECO". El esquema "public" pertenece a otro
-- proyecto y no se lee ni se modifica.

begin;
select plan(18);

set search_path to ECO, extensions;

-- ---------------------------------------------------------------------------
-- Datos base: un admin y un propietario web.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_app_meta_data)
values ('00000000-0000-0000-0000-0000000011a1', 'admin-exp@test.eco', '{"role":"admin"}');

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000011b1', 'exp-owner@test.eco');
update users set first_name = 'Exp', last_name = 'Owner', age_range = '25-34'
where auth_user_id = '00000000-0000-0000-0000-0000000011b1';

-- ---------------------------------------------------------------------------
-- 1. subscription_prices: seed + RLS.
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from subscription_prices where periodo_meses in (1, 6, 12)),
  3,
  'la migración siembra los 3 períodos de precio'
);

set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000011b1"}';

select lives_ok($$
  select * from subscription_prices
$$, 'cualquier usuario autenticado puede leer los precios');

-- RLS "using" filtra las filas visibles para UPDATE: un no-admin no ve ninguna fila para actualizar
-- (0 filas afectadas), no lanza una excepción.
select lives_ok($$
  update subscription_prices set precio_normal = 999 where periodo_meses = 1
$$, 'un usuario no admin no puede editar los precios (no lanza, pero no afecta filas)');

select isnt(
  (select precio_normal from subscription_prices where periodo_meses = 1),
  999::numeric,
  'el precio no cambió porque el usuario no admin no tiene permiso de escritura'
);

reset role;

set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000011a1","app_metadata":{"role":"admin"}}';

select lives_ok($$
  update subscription_prices set precio_promocional = 8, fecha_expiracion_promo = now() + interval '7 days'
  where periodo_meses = 1
$$, 'el admin puede fijar un precio promocional con vencimiento');

reset role;

-- ---------------------------------------------------------------------------
-- 2. has_active_subscription(): vencimiento automático al vuelo.
-- ---------------------------------------------------------------------------
insert into subscriptions (user_id, status, activated_at, expires_at)
values ((select id from users where email = 'exp-owner@test.eco'), 'active', now() - interval '31 days', now() - interval '1 day');

set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000011b1"}';

select is(
  (select ECO.has_active_subscription()),
  false,
  'una suscripción activa pero con expires_at vencido se evalúa como inactiva'
);

reset role;

select is(
  (select status from subscriptions where user_id = (select id from users where email = 'exp-owner@test.eco')),
  'inactive',
  'has_active_subscription() corrige el status a inactive al detectar el vencimiento'
);

select is(
  (select count(*)::int from subscription_history
   where user_id = (select id from users where email = 'exp-owner@test.eco')
     and action = 'deactivation' and justification = 'Vencimiento automático de la suscripción.'),
  1,
  'el vencimiento automático queda registrado en el historial'
);

-- ---------------------------------------------------------------------------
-- 3. set_subscription_status: activación calcula expires_at a partir de los meses.
-- ---------------------------------------------------------------------------
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000011a1","app_metadata":{"role":"admin"}}';

select throws_ok($$
  select ECO.set_subscription_status(
    (select id from users where email = 'exp-owner@test.eco'),
    'activation', 'Comprobante verificado', 'subscriptions/exp-owner/1.png', 3
  )
$$, 'P0001', NULL, 'set_subscription_status: duración inválida rechazada');

select lives_ok($$
  select ECO.set_subscription_status(
    (select id from users where email = 'exp-owner@test.eco'),
    'activation', 'Comprobante verificado', 'subscriptions/exp-owner/1.png', 1
  )
$$, 'set_subscription_status: activa con duración de 1 mes');

select ok(
  (select expires_at from subscriptions where user_id = (select id from users where email = 'exp-owner@test.eco'))
    between now() + interval '29 days' and now() + interval '31 days',
  'expires_at queda aproximadamente a 1 mes de la activación'
);

-- Renovación antes de vencer: solo procede si el dueño la solicitó (renewal_pending),
-- y extiende desde expires_at, no desde ahora.
reset role;
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000011b1"}';

select lives_ok($$
  select ECO.request_subscription(1, 'exp-owner/comprobante-renovacion-previa.png')
$$, 'request_subscription: el dueño pide la renovación antes de que el admin la procese');

reset role;
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000011a1","app_metadata":{"role":"admin"}}';

select lives_ok($$
  select ECO.set_subscription_status(
    (select id from users where email = 'exp-owner@test.eco'),
    'activation', 'Renovación verificada', 'subscriptions/exp-owner/2.png', 1
  )
$$, 'set_subscription_status: renueva antes de vencer');

select ok(
  (select expires_at from subscriptions where user_id = (select id from users where email = 'exp-owner@test.eco'))
    between now() + interval '2 months' - interval '3 days' and now() + interval '2 months' + interval '3 days',
  'la renovación extiende expires_at desde la vigencia anterior, no desde hoy'
);

reset role;

-- ---------------------------------------------------------------------------
-- 4. request_subscription: renovación de una suscripción activa.
-- ---------------------------------------------------------------------------
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000011b1"}';

select lives_ok($$
  select ECO.request_subscription(6, 'exp-owner/comprobante-renovacion.png')
$$, 'request_subscription: solicita renovación con suscripción activa');

select is(
  (select status from subscriptions where user_id = (select id from users where email = 'exp-owner@test.eco')),
  'active',
  'la suscripción sigue active mientras se revisa la renovación'
);

select is(
  (select renewal_pending from subscriptions where user_id = (select id from users where email = 'exp-owner@test.eco')),
  true,
  'renewal_pending queda en true tras la solicitud de renovación'
);

select throws_ok($$
  select ECO.request_subscription(12, 'exp-owner/comprobante-otra.png')
$$, 'P0001', NULL, 'request_subscription: no se puede pedir otra renovación mientras hay una pendiente');

reset role;

select * from finish();
rollback;
