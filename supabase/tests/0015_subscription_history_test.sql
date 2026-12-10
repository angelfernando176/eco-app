-- 0015_subscription_history_test.sql — tests pgTAP para historial de suscripción
-- (RPC ECO.set_subscription_status + RLS de subscription_history y Storage).
-- Requiere la extensión pgtap y un proyecto Supabase local (supabase test db).
--
-- IMPORTANTE: apunta al esquema "ECO". El esquema "public" pertenece a otro
-- proyecto y no se lee ni se modifica.

begin;
select plan(16);

set search_path to ECO, extensions;

-- ---------------------------------------------------------------------------
-- Datos base: un admin y un usuario web sin suscripción.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_app_meta_data)
values ('00000000-0000-0000-0000-0000000009a1', 'admin-sub@test.eco', '{"role":"admin"}');

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000009b1', 'sub-owner@test.eco');
update users set first_name = 'Sub', last_name = 'Owner', age_range = '25-34'
where auth_user_id = '00000000-0000-0000-0000-0000000009b1';

-- 1. No admin: la RPC rechaza.
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000009b1"}';

select throws_ok($$
  select ECO.set_subscription_status(
    (select id from users where email = 'sub-owner@test.eco'),
    'activation', 'Justificación', 'subscriptions/x.png'
  )
$$, '42501', NULL, 'set_subscription_status: no admin no puede activar/desactivar');

reset role;

-- 2. Admin, justificación vacía: rechaza.
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000009a1","app_metadata":{"role":"admin"}}';

select throws_ok($$
  select ECO.set_subscription_status(
    (select id from users where email = 'sub-owner@test.eco'),
    'activation', '   ', 'subscriptions/x.png'
  )
$$, 'P0001', NULL, 'set_subscription_status: justificación vacía rechazada');

-- 3. Admin, activación sin archivo: rechaza.
select throws_ok($$
  select ECO.set_subscription_status(
    (select id from users where email = 'sub-owner@test.eco'),
    'activation', 'Justificación válida', null
  )
$$, 'P0001', NULL, 'set_subscription_status: activación sin archivo rechazada');

-- 4. Admin, desactivar sin suscripción activa: rechaza.
select throws_ok($$
  select ECO.set_subscription_status(
    (select id from users where email = 'sub-owner@test.eco'),
    'deactivation', 'Justificación válida', null
  )
$$, 'P0001', NULL, 'set_subscription_status: no se puede desactivar sin suscripción activa');

-- 5. Admin, activación válida: crea historial + activa la suscripción.
select lives_ok($$
  select ECO.set_subscription_status(
    (select id from users where email = 'sub-owner@test.eco'),
    'activation', 'Pago verificado por transferencia', 'subscriptions/sub-owner/1.png'
  )
$$, 'set_subscription_status: activación válida no lanza error');

select is(
  (select status from subscriptions where user_id = (select id from users where email = 'sub-owner@test.eco')),
  'active',
  'la suscripción queda activa tras set_subscription_status(activation)'
);

select is(
  (select count(*)::int from subscription_history
   where user_id = (select id from users where email = 'sub-owner@test.eco') and action = 'activation'),
  1,
  'se inserta una fila de historial de activación'
);

-- 6. Admin, re-activar ya activa: rechaza.
select throws_ok($$
  select ECO.set_subscription_status(
    (select id from users where email = 'sub-owner@test.eco'),
    'activation', 'Otra vez', 'subscriptions/sub-owner/2.png'
  )
$$, 'P0001', NULL, 'set_subscription_status: no se puede activar una suscripción ya activa');

-- 7. Admin, desactivación válida (sin archivo, es opcional): actualiza estado + historial.
select lives_ok($$
  select ECO.set_subscription_status(
    (select id from users where email = 'sub-owner@test.eco'),
    'deactivation', 'El usuario solicitó la baja', null
  )
$$, 'set_subscription_status: desactivación válida (sin archivo) no lanza error');

select is(
  (select status from subscriptions where user_id = (select id from users where email = 'sub-owner@test.eco')),
  'inactive',
  'la suscripción queda inactiva tras set_subscription_status(deactivation)'
);

select is(
  (select count(*)::int from subscription_history
   where user_id = (select id from users where email = 'sub-owner@test.eco')),
  2,
  'el historial acumula activación + desactivación'
);

reset role;

-- ---------------------------------------------------------------------------
-- RLS: subscription_history solo lectura para admin.
-- ---------------------------------------------------------------------------
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000009b1"}';

select is(
  (select count(*)::int from subscription_history
   where user_id = (select id from users where email = 'sub-owner@test.eco')),
  0,
  'un usuario no admin no ve el historial de suscripción (RLS)'
);

reset role;

set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000009a1","app_metadata":{"role":"admin"}}';

select is(
  (select count(*)::int from subscription_history
   where user_id = (select id from users where email = 'sub-owner@test.eco')),
  2,
  'el admin sí ve el historial de suscripción'
);

reset role;

-- ---------------------------------------------------------------------------
-- RLS: Storage del bucket eco-subscription-evidence solo admin.
-- ---------------------------------------------------------------------------
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000009b1"}';

select throws_ok($$
  insert into storage.objects (bucket_id, name)
  values ('eco-subscription-evidence', 'subscriptions/sub-owner/evidence.png')
$$, '42501', NULL, 'un usuario no admin no sube archivos al bucket de evidencias');

reset role;

set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000009a1","app_metadata":{"role":"admin"}}';

select lives_ok($$
  insert into storage.objects (bucket_id, name)
  values ('eco-subscription-evidence', 'sub-owner/evidence.png')
$$, 'el admin sube archivos al bucket de evidencias');

select lives_ok($$
  select 1 from storage.objects where bucket_id = 'eco-subscription-evidence' and name = 'sub-owner/evidence.png'
$$, 'el admin lee objetos del bucket de evidencias');

reset role;

select * from finish();
rollback;
