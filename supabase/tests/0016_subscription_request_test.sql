-- 0016_subscription_request_test.sql — tests pgTAP para la solicitud de
-- suscripción por autoservicio (RPC ECO.request_subscription + Storage).
-- Requiere la extensión pgtap y un proyecto Supabase local (supabase test db).
--
-- IMPORTANTE: apunta al esquema "ECO". El esquema "public" pertenece a otro
-- proyecto y no se lee ni se modifica.

begin;
select plan(14);

set search_path to ECO, extensions;

-- ---------------------------------------------------------------------------
-- Datos base: un admin y dos usuarios web sin suscripción.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_app_meta_data)
values ('00000000-0000-0000-0000-0000000010a1', 'admin-req@test.eco', '{"role":"admin"}');

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000010b1', 'req-owner@test.eco');
update users set first_name = 'Req', last_name = 'Owner', age_range = '25-34'
where auth_user_id = '00000000-0000-0000-0000-0000000010b1';

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000010c1', 'req-owner2@test.eco');
update users set first_name = 'Req2', last_name = 'Owner', age_range = '25-34'
where auth_user_id = '00000000-0000-0000-0000-0000000010c1';

set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000010b1"}';

-- 1. Duración inválida: rechaza.
select throws_ok($$
  select ECO.request_subscription(3, 'req-owner/comprobante.png')
$$, 'P0001', NULL, 'request_subscription: duración inválida rechazada');

-- 2. Sin comprobante: rechaza.
select throws_ok($$
  select ECO.request_subscription(1, null)
$$, 'P0001', NULL, 'request_subscription: comprobante obligatorio');

-- 3. Solicitud válida: no lanza error.
select lives_ok($$
  select ECO.request_subscription(6, 'req-owner/comprobante.png')
$$, 'request_subscription: solicitud válida no lanza error');

select is(
  (select status from subscriptions where user_id = (select id from users where email = 'req-owner@test.eco')),
  'pending',
  'la suscripción queda pending tras request_subscription'
);

-- subscription_history solo lo puede leer un admin (sin política "propio
reset role;
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000010a1","app_metadata":{"role":"admin"}}';

select is(
  (select count(*)::int from subscription_history
   where user_id = (select id from users where email = 'req-owner@test.eco') and action = 'solicitud'),
  1,
  'se inserta una fila de historial "solicitud"'
);

select is(
  (select justification from subscription_history
   where user_id = (select id from users where email = 'req-owner@test.eco') and action = 'solicitud'),
  'PENDIENTE. Solicitud de 6 meses.',
  'la justificación de la solicitud describe la duración elegida'
);

select is(
  (select requested_months from subscription_history
   where user_id = (select id from users where email = 'req-owner@test.eco') and action = 'solicitud'),
  6::smallint,
  'requested_months guarda la duración elegida'
);

reset role;
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000010b1"}';

-- 4. Segunda solicitud mientras hay una pendiente: rechaza.
select throws_ok($$
  select ECO.request_subscription(12, 'req-owner/comprobante-2.png')
$$, 'P0001', NULL, 'request_subscription: no se puede solicitar con una pendiente');

reset role;

-- 5. Admin activa desde "pending": la transición existente sigue funcionando.
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000010a1","app_metadata":{"role":"admin"}}';

select lives_ok($$
  select ECO.set_subscription_status(
    (select id from users where email = 'req-owner@test.eco'),
    'activation', 'Comprobante verificado', 'subscriptions/req-owner/1.png'
  )
$$, 'set_subscription_status: activa correctamente desde pending');

select is(
  (select status from subscriptions where user_id = (select id from users where email = 'req-owner@test.eco')),
  'active',
  'la suscripción queda active tras activar desde pending'
);

reset role;

-- 6. Suscripción ya activa: ahora se admite como solicitud de renovación
--    (no corta el servicio; ver 0017_subscription_prices_and_expiry_test.sql).
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000010b1"}';

select lives_ok($$
  select ECO.request_subscription(1, 'req-owner/comprobante-3.png')
$$, 'request_subscription: una suscripción activa puede pedir renovación');

select is(
  (select status from subscriptions where user_id = (select id from users where email = 'req-owner@test.eco')),
  'active',
  'la suscripción sigue active mientras la renovación está pendiente'
);

reset role;

-- ---------------------------------------------------------------------------
-- Storage: el propio usuario puede subir su comprobante bajo su propia
-- carpeta (eco.users.id), pero no bajo la de otro usuario; sigue sin poder
-- leer el bucket (solo admin lee, cubierto por 0015_subscription_history_test.sql).
-- ---------------------------------------------------------------------------
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000010c1"}';

select lives_ok($$
  insert into storage.objects (bucket_id, name)
  values ('eco-subscription-evidence', (select id::text from users where email = 'req-owner2@test.eco') || '/comprobante.png')
$$, 'el usuario sube su propio comprobante bajo su carpeta');

select throws_ok($$
  insert into storage.objects (bucket_id, name)
  values ('eco-subscription-evidence', (select id::text from users where email = 'req-owner@test.eco') || '/intruso.png')
$$, '42501', NULL, 'el usuario no puede subir un comprobante bajo la carpeta de otro usuario');

reset role;

select * from finish();
rollback;
