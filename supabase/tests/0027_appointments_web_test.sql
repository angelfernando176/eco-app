-- 0027_appointments_web_test.sql — tests pgTAP para el acceso web a citas
-- (ECO.reschedule_appointment_web, 0027_appointments_web.sql): el dueño
-- autenticado puede listar (RLS directa) y reprogramar sus propias citas,
-- nunca las de otro dueño, y reschedule_appointment_mobile sigue
-- funcionando igual que antes para el cliente anon (no se rompió al
-- extraerle la lógica compartida).
--
-- IMPORTANTE: apunta al esquema "ECO". El esquema "public" pertenece a otro
-- proyecto y no se lee ni se modifica.

begin;
select plan(9);

set search_path to ECO, extensions;

-- ---------------------------------------------------------------------------
-- Datos base: 2 negocios de 2 dueños distintos, cada uno con 1 operario,
-- horario lunes-viernes 08:00-18:00, y 1 cita cada uno.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000f4001', 'appt-web-owner-a@test.eco');
update users set first_name = 'ApptWeb', last_name = 'OwnerA', age_range = '25-34'
where auth_user_id = '00000000-0000-0000-0000-0000000f4001';

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000f4002', 'appt-web-owner-b@test.eco');
update users set first_name = 'ApptWeb', last_name = 'OwnerB', age_range = '25-34'
where auth_user_id = '00000000-0000-0000-0000-0000000f4002';

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000f4003', 'appt-web-client@test.eco');
update users set first_name = 'ApptWeb', last_name = 'Client', age_range = '25-34', type = 2
where auth_user_id = '00000000-0000-0000-0000-0000000f4003';

insert into businesses (owner_id, trade_name, ruc, phone, representative_email,
  latitude, longitude, main_street, secondary_street, number, reference)
select id, 'Negocio Citas Web A', '900', '099', 'appt-web-owner-a@test.eco', 0, 0, 'A', 'B', '1', 'R'
from users where email = 'appt-web-owner-a@test.eco';

insert into businesses (owner_id, trade_name, ruc, phone, representative_email,
  latitude, longitude, main_street, secondary_street, number, reference)
select id, 'Negocio Citas Web B', '901', '099', 'appt-web-owner-b@test.eco', 0, 0, 'A', 'B', '1', 'R'
from users where email = 'appt-web-owner-b@test.eco';

select set_config('test.aw_business_a', (select id::text from businesses where trade_name = 'Negocio Citas Web A'), false);
select set_config('test.aw_business_b', (select id::text from businesses where trade_name = 'Negocio Citas Web B'), false);
select set_config('test.aw_client_id', (select id::text from users where email = 'appt-web-client@test.eco'), false);

insert into business_operators (business_id, label) values (current_setting('test.aw_business_a')::uuid, 'Operario A1');
insert into business_operators (business_id, label) values (current_setting('test.aw_business_b')::uuid, 'Operario B1');

select set_config(
  'test.aw_monday',
  ((current_date + ((8 - extract(isodow from current_date)::int + 7) % 7 + 1) * interval '1 day')::date)::text,
  false
);

insert into business_hours (business_id, day_type, start_time, end_time) values
  (current_setting('test.aw_business_a')::uuid, 'weekday', '08:00', '18:00'),
  (current_setting('test.aw_business_b')::uuid, 'weekday', '08:00', '18:00');

insert into appointments (business_id, operator_id, mobile_user_id, appointment_date, start_time, end_time, description)
select current_setting('test.aw_business_a')::uuid, o.id, current_setting('test.aw_client_id')::uuid,
  current_setting('test.aw_monday')::date, '08:00', '08:30', 'corte de pelo'
from business_operators o where o.business_id = current_setting('test.aw_business_a')::uuid;

select set_config('test.aw_appt_a', (select id::text from appointments where description = 'corte de pelo'), false);

-- ---------------------------------------------------------------------------
-- 1. Listado (RLS directa, sin RPC): el dueño ve su cita; otro dueño no ve nada.
-- ---------------------------------------------------------------------------
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000f4001"}';
select is(
  (select count(*)::int from appointments where business_id = current_setting('test.aw_business_a')::uuid),
  1,
  'RLS: el dueño A ve la cita de su propio negocio'
);
reset role;

set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000f4002"}';
select is(
  (select count(*)::int from appointments where business_id = current_setting('test.aw_business_a')::uuid),
  0,
  'RLS: el dueño B no ve las citas del negocio de A'
);
reset role;

-- ---------------------------------------------------------------------------
-- 2. reschedule_appointment_web: el dueño reprograma su propia cita.
-- ---------------------------------------------------------------------------
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000f4001"}';
select lives_ok($$
  select ECO.reschedule_appointment_web(
    current_setting('test.aw_appt_a')::uuid, current_setting('test.aw_monday')::date, '09:00'
  )
$$, 'reschedule_appointment_web: el dueño A reprograma su cita');
reset role;

select is(
  (select status from appointments where id = current_setting('test.aw_appt_a')::uuid),
  'changed_pending_acceptance',
  'reschedule_appointment_web: la cita queda pendiente de aceptación'
);
select is(
  (select start_time::text from appointments where id = current_setting('test.aw_appt_a')::uuid),
  '09:00:00',
  'reschedule_appointment_web: la hora quedó actualizada'
);

-- ---------------------------------------------------------------------------
-- 3. reschedule_appointment_web: el dueño B NO puede reprogramar la cita de A
--    (nunca confía en un owner_id del cliente, solo en auth.uid()).
-- ---------------------------------------------------------------------------
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000f4002"}';
select throws_ok($$
  select ECO.reschedule_appointment_web(
    current_setting('test.aw_appt_a')::uuid, current_setting('test.aw_monday')::date, '10:00'
  )
$$, 'P0001', NULL, 'reschedule_appointment_web: el dueño B no puede reprogramar la cita del negocio A');
reset role;

select is(
  (select start_time::text from appointments where id = current_setting('test.aw_appt_a')::uuid),
  '09:00:00',
  'reschedule_appointment_web: la hora de la cita de A no cambió tras el intento de B'
);

-- ---------------------------------------------------------------------------
-- 4. Regresión: reschedule_appointment_mobile sigue funcionando para anon
--    con el owner_id explícito (no se rompió al compartir la lógica interna).
-- ---------------------------------------------------------------------------
set local role anon;
select lives_ok($$
  select ECO.reschedule_appointment_mobile(
    current_setting('test.aw_appt_a')::uuid,
    (select owner_id from businesses where id = current_setting('test.aw_business_a')::uuid),
    current_setting('test.aw_monday')::date, '11:00'
  )
$$, 'reschedule_appointment_mobile: sigue funcionando igual que antes para el cliente anon');
reset role;

select is(
  (select start_time::text from appointments where id = current_setting('test.aw_appt_a')::uuid),
  '11:00:00',
  'reschedule_appointment_mobile: la hora quedó actualizada (regresión ok)'
);

select * from finish();
rollback;
