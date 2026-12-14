-- 0023_appointments_test.sql — tests pgTAP para el sistema de citas:
-- duración configurable, disponibilidad, pedido/listado/borrado/aceptación
-- (cliente) y listado/reprogramación (dueño).
--
-- IMPORTANTE: apunta al esquema "ECO". El esquema "public" pertenece a otro
-- proyecto y no se lee ni se modifica.

begin;
select plan(30);

set search_path to ECO, extensions;

-- ---------------------------------------------------------------------------
-- Datos base: negocio con 2 operarios, horario lunes-viernes 08:00-18:00,
-- duración de cita 30 min (default); un cliente móvil.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000e4001', 'appt-owner@test.eco');
update users set first_name = 'Appt', last_name = 'Owner', age_range = '25-34'
where auth_user_id = '00000000-0000-0000-0000-0000000e4001';

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000e4002', 'appt-client@test.eco');
update users set first_name = 'Appt', last_name = 'Client', age_range = '25-34', type = 2
where auth_user_id = '00000000-0000-0000-0000-0000000e4002';

insert into businesses (owner_id, trade_name, ruc, phone, representative_email,
  latitude, longitude, main_street, secondary_street, number, reference)
select id, 'Negocio Citas', '800', '099', 'appt-owner@test.eco', 0, 0, 'A', 'B', '1', 'R'
from users where email = 'appt-owner@test.eco';

select set_config('test.appt_owner_id', (select id::text from users where email = 'appt-owner@test.eco'), false);
select set_config('test.appt_client_id', (select id::text from users where email = 'appt-client@test.eco'), false);
select set_config('test.appt_business_id', (select id::text from businesses where trade_name = 'Negocio Citas'), false);

insert into business_operators (business_id, label) values
  (current_setting('test.appt_business_id')::uuid, 'Operario 1'),
  (current_setting('test.appt_business_id')::uuid, 'Operario 2');

-- Lunes a viernes, 08:00-18:00 (día de prueba: el próximo lunes, así el test
-- no depende de qué día corre realmente la suite).
select set_config(
  'test.appt_monday',
  (
    (current_date + ((8 - extract(isodow from current_date)::int + 7) % 7 + 1) * interval '1 day')::date
  )::text,
  false
);

insert into business_hours (business_id, day_type, start_time, end_time)
values (current_setting('test.appt_business_id')::uuid, 'weekday', '08:00', '18:00');

-- ---------------------------------------------------------------------------
-- 1. appointment_duration_options: seed + default en businesses.
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from appointment_duration_options where minutes in (30, 60, 90, 120)),
  4,
  'la migración siembra los 4 valores de duración'
);

select is(
  (select appointment_duration_minutes from businesses where trade_name = 'Negocio Citas'),
  30,
  'la duración por defecto de un negocio nuevo es 30 minutos'
);

set local role anon;
select lives_ok($$ select * from appointment_duration_options $$, 'anon puede leer las duraciones disponibles');
reset role;

set local role anon;
select throws_ok($$
  select ECO.set_appointment_duration_minutes_mobile(current_setting('test.appt_business_id')::uuid, gen_random_uuid(), 60)
$$, 'P0001', NULL, 'set_appointment_duration_minutes_mobile: rechaza a un no-dueño');

select throws_ok($$
  select ECO.set_appointment_duration_minutes_mobile(current_setting('test.appt_business_id')::uuid, current_setting('test.appt_owner_id')::uuid, 45)
$$, 'P0001', NULL, 'set_appointment_duration_minutes_mobile: rechaza una duración no listada');

select lives_ok($$
  select ECO.set_appointment_duration_minutes_mobile(current_setting('test.appt_business_id')::uuid, current_setting('test.appt_owner_id')::uuid, 60)
$$, 'set_appointment_duration_minutes_mobile: el dueño fija 60 minutos');

select is(
  (select appointment_duration_minutes from businesses where trade_name = 'Negocio Citas'),
  60,
  'la duración quedó en 60 minutos'
);

-- La vuelvo a 30 para que el resto del test (slots de 30 min) no cambie.
select ECO.set_appointment_duration_minutes_mobile(current_setting('test.appt_business_id')::uuid, current_setting('test.appt_owner_id')::uuid, 30);
reset role;

-- ---------------------------------------------------------------------------
-- 2. get_appointment_availability_mobile: slots según horario/duración.
-- ---------------------------------------------------------------------------
set local role anon;

select is(
  (select count(*)::int from get_appointment_availability_mobile(
    current_setting('test.appt_business_id')::uuid, current_setting('test.appt_monday')::date
  )),
  20,
  'availability: 20 slots de 30 min entre 08:00 y 18:00'
);

select is(
  (select operator_count from get_appointment_availability_mobile(
    current_setting('test.appt_business_id')::uuid, current_setting('test.appt_monday')::date
  ) where slot_start = '08:00'),
  2,
  'availability: cupo de 2 operarios'
);

select is(
  (select taken_count from get_appointment_availability_mobile(
    current_setting('test.appt_business_id')::uuid, current_setting('test.appt_monday')::date
  ) where slot_start = '08:00'),
  0,
  'availability: 0 ocupados antes de pedir ninguna cita'
);
reset role;

-- ---------------------------------------------------------------------------
-- 3. request_appointment_mobile: validaciones + asignación de operario.
-- ---------------------------------------------------------------------------
set local role anon;

select throws_ok($$
  select ECO.request_appointment_mobile(
    current_setting('test.appt_business_id')::uuid, current_setting('test.appt_client_id')::uuid,
    current_setting('test.appt_monday')::date, '08:00', ''
  )
$$, 'P0001', NULL, 'request_appointment_mobile: descripción obligatoria');

select throws_ok($$
  select ECO.request_appointment_mobile(
    current_setting('test.appt_business_id')::uuid, current_setting('test.appt_client_id')::uuid,
    current_setting('test.appt_monday')::date, '07:00', 'corte de pelo'
  )
$$, 'P0001', NULL, 'request_appointment_mobile: fuera de horario rechazado');

select throws_ok($$
  select ECO.request_appointment_mobile(
    current_setting('test.appt_business_id')::uuid, current_setting('test.appt_client_id')::uuid,
    (current_date - 1), '08:00', 'corte de pelo'
  )
$$, 'P0001', NULL, 'request_appointment_mobile: fecha pasada rechazada');

select lives_ok($$
  select ECO.request_appointment_mobile(
    current_setting('test.appt_business_id')::uuid, current_setting('test.appt_client_id')::uuid,
    current_setting('test.appt_monday')::date, '08:00', 'corte de pelo'
  )
$$, 'request_appointment_mobile: 1ra cita a las 08:00 (operario 1) ok');

select lives_ok($$
  select ECO.request_appointment_mobile(
    current_setting('test.appt_business_id')::uuid, current_setting('test.appt_client_id')::uuid,
    current_setting('test.appt_monday')::date, '08:00', 'manicura'
  )
$$, 'request_appointment_mobile: 2da cita a las 08:00 (operario 2) ok');

select throws_ok($$
  select ECO.request_appointment_mobile(
    current_setting('test.appt_business_id')::uuid, current_setting('test.appt_client_id')::uuid,
    current_setting('test.appt_monday')::date, '08:00', 'pedicura'
  )
$$, 'P0001', NULL, 'request_appointment_mobile: 3ra cita a las 08:00 rechazada (sin operarios libres)');

select is(
  (select taken_count from get_appointment_availability_mobile(
    current_setting('test.appt_business_id')::uuid, current_setting('test.appt_monday')::date
  ) where slot_start = '08:00'),
  2,
  'availability: refleja las 2 citas ya tomadas a las 08:00'
);
reset role;

-- appointments solo lo puede leer el dueño/admin por RLS (no anon); resolvemos los ids creados
-- arriba como el rol por defecto, para poder reusarlos en las llamadas RPC de más abajo.
select set_config('test.appt_id_corte', (select id::text from appointments where description = 'corte de pelo'), false);
select set_config('test.appt_id_manicura', (select id::text from appointments where description = 'manicura'), false);

-- ---------------------------------------------------------------------------
-- 4. list/delete/accept (cliente).
-- ---------------------------------------------------------------------------
set local role anon;
select is(
  (select count(*)::int from list_my_appointments_mobile(current_setting('test.appt_client_id')::uuid)),
  2,
  'list_my_appointments_mobile: el cliente ve sus 2 citas'
);

select throws_ok($$
  select ECO.delete_appointment_mobile(gen_random_uuid(), current_setting('test.appt_client_id')::uuid)
$$, 'P0001', NULL, 'delete_appointment_mobile: cita desconocida rechazada');

select throws_ok($$
  select ECO.accept_appointment_change_mobile(
    current_setting('test.appt_id_corte')::uuid, current_setting('test.appt_client_id')::uuid
  )
$$, 'P0001', NULL, 'accept_appointment_change_mobile: rechaza una cita que no está en changed_pending_acceptance');
reset role;

-- ---------------------------------------------------------------------------
-- 5. Lado dueño: listar + reprogramar (deja en changed_pending_acceptance).
-- ---------------------------------------------------------------------------
set local role anon;

select throws_ok($$
  select * from ECO.list_business_appointments_mobile(current_setting('test.appt_business_id')::uuid, gen_random_uuid())
$$, 'P0001', NULL, 'list_business_appointments_mobile: rechaza a un no-dueño');

select is(
  (select count(*)::int from list_business_appointments_mobile(
    current_setting('test.appt_business_id')::uuid, current_setting('test.appt_owner_id')::uuid
  )),
  2,
  'list_business_appointments_mobile: el dueño ve las 2 citas del negocio'
);

select lives_ok($$
  select ECO.reschedule_appointment_mobile(
    current_setting('test.appt_id_corte')::uuid,
    current_setting('test.appt_owner_id')::uuid,
    current_setting('test.appt_monday')::date, '09:00'
  )
$$, 'reschedule_appointment_mobile: el dueño reprograma la cita');
reset role;

select is(
  (select status from appointments where id = current_setting('test.appt_id_corte')::uuid),
  'changed_pending_acceptance',
  'reschedule_appointment_mobile: la cita queda pendiente de aceptación'
);

select is(
  (select start_time::text from appointments where id = current_setting('test.appt_id_corte')::uuid),
  '09:00:00',
  'reschedule_appointment_mobile: la hora quedó actualizada'
);

select throws_ok($$
  select ECO.reschedule_appointment_mobile(
    (select id from appointments where description = 'manicura'),
    gen_random_uuid(),
    current_setting('test.appt_monday')::date, '10:00'
  )
$$, 'P0001', NULL, 'reschedule_appointment_mobile: rechaza a un no-dueño');
reset role;

-- ---------------------------------------------------------------------------
-- 6. El cliente acepta el cambio; luego borra la otra cita.
-- ---------------------------------------------------------------------------
set local role anon;
select lives_ok($$
  select ECO.accept_appointment_change_mobile(
    current_setting('test.appt_id_corte')::uuid, current_setting('test.appt_client_id')::uuid
  )
$$, 'accept_appointment_change_mobile: el cliente acepta el cambio');

select lives_ok($$
  select ECO.delete_appointment_mobile(
    current_setting('test.appt_id_manicura')::uuid, current_setting('test.appt_client_id')::uuid
  )
$$, 'delete_appointment_mobile: el cliente borra su cita');
reset role;

select is(
  (select status from appointments where id = current_setting('test.appt_id_corte')::uuid),
  'confirmed',
  'accept_appointment_change_mobile: vuelve a confirmed'
);

select is(
  (select count(*)::int from appointments where id = current_setting('test.appt_id_manicura')::uuid),
  0,
  'delete_appointment_mobile: la cita ya no existe para nadie'
);

select * from finish();
rollback;
