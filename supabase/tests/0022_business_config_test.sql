-- 0022_business_config_test.sql — tests pgTAP para configuración de negocio
-- (operarios + horarios): RLS de lectura pública/escritura dueño-admin, y
-- los RPCs de operarios/horarios (sesión web y owner_id móvil explícito).
--
-- IMPORTANTE: apunta al esquema "ECO". El esquema "public" pertenece a otro
-- proyecto y no se lee ni se modifica.

begin;
select plan(18);

set search_path to ECO, extensions;

-- ---------------------------------------------------------------------------
-- Datos base: un admin y un dueño web con un negocio.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_app_meta_data)
values ('00000000-0000-0000-0000-0000000e3001', 'admin-cfg@test.eco', '{"role":"admin"}');

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000e3002', 'owner-cfg@test.eco');
update users set first_name = 'Cfg', last_name = 'Owner', age_range = '25-34'
where auth_user_id = '00000000-0000-0000-0000-0000000e3002';

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000e3003', 'intruder-cfg@test.eco');
update users set first_name = 'Cfg', last_name = 'Intruder', age_range = '25-34'
where auth_user_id = '00000000-0000-0000-0000-0000000e3003';

insert into businesses (owner_id, trade_name, ruc, phone, representative_email,
  latitude, longitude, main_street, secondary_street, number, reference)
select id, 'Negocio Config', '700', '099', 'owner-cfg@test.eco', 0, 0, 'A', 'B', '1', 'R'
from users where email = 'owner-cfg@test.eco';

-- anon no puede leer ECO.users; en la app real el dueño móvil ya tiene su propio id guardado
-- localmente. Para el test, lo resolvemos como el rol por defecto y lo guardamos en una GUC.
select set_config('test.cfg_owner_id', id::text, false) from users where email = 'owner-cfg@test.eco';
select set_config('test.cfg_intruder_id', id::text, false) from users where email = 'intruder-cfg@test.eco';
select set_config('test.cfg_business_id', id::text, false) from businesses where trade_name = 'Negocio Config';

-- ---------------------------------------------------------------------------
-- 1. set_business_operator_count (web, por sesión): dueño, intruso, rangos.
-- ---------------------------------------------------------------------------
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000e3002"}';

select throws_ok($$
  select ECO.set_business_operator_count(
    (select id from businesses where trade_name = 'Negocio Config'), 0
  )
$$, 'P0001', NULL, 'set_business_operator_count: rechaza 0 operarios');

select lives_ok($$
  select ECO.set_business_operator_count(
    (select id from businesses where trade_name = 'Negocio Config'), 3
  )
$$, 'set_business_operator_count: el dueño fija 3 operarios');

select is(
  (select count(*)::int from business_operators where business_id = (select id from businesses where trade_name = 'Negocio Config')),
  3,
  'crea exactamente 3 filas de operario'
);

select is(
  (select array_agg(label order by label) from business_operators where business_id = (select id from businesses where trade_name = 'Negocio Config')),
  array['Operario 1', 'Operario 2', 'Operario 3'],
  'las etiquetas son Operario 1/2/3'
);

select lives_ok($$
  select ECO.set_business_operator_count(
    (select id from businesses where trade_name = 'Negocio Config'), 1
  )
$$, 'set_business_operator_count: el dueño baja a 1 operario');

select is(
  (select array_agg(label) from business_operators where business_id = (select id from businesses where trade_name = 'Negocio Config')),
  array['Operario 1'],
  'al bajar a 1, se borran Operario 2 y 3 (quedan los de menor número)'
);
reset role;

set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000e3003"}';
select throws_ok($$
  select ECO.set_business_operator_count(
    (select id from businesses where trade_name = 'Negocio Config'), 2
  )
$$, '42501', NULL, 'set_business_operator_count: un no-dueño es rechazado');
reset role;

-- ---------------------------------------------------------------------------
-- 2. set_business_operator_count_mobile (owner_id explícito).
-- ---------------------------------------------------------------------------
set local role anon;

select throws_ok($$
  select ECO.set_business_operator_count_mobile(
    current_setting('test.cfg_business_id')::uuid, current_setting('test.cfg_intruder_id')::uuid, 2
  )
$$, 'P0001', NULL, 'set_business_operator_count_mobile: rechaza a un no-dueño');

select lives_ok($$
  select ECO.set_business_operator_count_mobile(
    current_setting('test.cfg_business_id')::uuid, current_setting('test.cfg_owner_id')::uuid, 2
  )
$$, 'set_business_operator_count_mobile: el dueño real fija 2 operarios');

select is(
  (select array_agg(label order by label) from business_operators where business_id = (select id from businesses where trade_name = 'Negocio Config')),
  array['Operario 1', 'Operario 2'],
  'queda Operario 1 y se crea Operario 2'
);
reset role;

-- ---------------------------------------------------------------------------
-- 3. business_hours: RLS (lectura pública, escritura dueño/admin) + RPC móvil.
-- ---------------------------------------------------------------------------
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000e3002"}';
select lives_ok($$
  insert into business_hours (business_id, day_type, start_time, end_time) values
    ((select id from businesses where trade_name = 'Negocio Config'), 'weekday', '08:00', '18:00'),
    ((select id from businesses where trade_name = 'Negocio Config'), 'saturday', '09:00', '13:00'),
    ((select id from businesses where trade_name = 'Negocio Config'), 'sunday', null, null),
    ((select id from businesses where trade_name = 'Negocio Config'), 'holiday', null, null)
$$, 'business_hours: el dueño carga los 4 tipos de día');
reset role;

set local role anon;
select is(
  (select count(*)::int from business_hours where business_id = (select id from businesses where trade_name = 'Negocio Config')),
  4,
  'anon puede leer los 4 horarios (p.ej. pestaña Contacto)'
);
reset role;

set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000e3003"}';
-- RLS "using" filtra las filas visibles para UPDATE: un no-dueño no ve ninguna fila para
-- actualizar (0 filas afectadas), no lanza una excepción.
select lives_ok($$
  update business_hours set start_time = '00:00' where business_id = (select id from businesses where trade_name = 'Negocio Config') and day_type = 'weekday'
$$, 'business_hours: un no-dueño no puede escribir (no lanza, pero no afecta filas)');

select isnt(
  (select start_time from business_hours where business_id = (select id from businesses where trade_name = 'Negocio Config') and day_type = 'weekday'),
  '00:00'::time,
  'el horario no cambió porque el no-dueño no tiene permiso de escritura'
);
reset role;

select throws_ok($$
  insert into business_hours (business_id, day_type, start_time, end_time)
  values ((select id from businesses where trade_name = 'Negocio Config'), 'weekday', '10:00', null)
$$, '23514', NULL, 'business_hours: start/end deben ser ambos null o ambos no-null');

set local role anon;
select lives_ok($$
  select ECO.set_business_hours_mobile(
    current_setting('test.cfg_business_id')::uuid, current_setting('test.cfg_owner_id')::uuid,
    '[{"day_type":"weekday","start_time":"07:00","end_time":"19:00"}]'::jsonb
  )
$$, 'set_business_hours_mobile: el dueño actualiza el horario de lunes a viernes');

select is(
  (select start_time::text from business_hours where business_id = (select id from businesses where trade_name = 'Negocio Config') and day_type = 'weekday'),
  '07:00:00',
  'set_business_hours_mobile actualiza (upsert) la fila existente'
);

select throws_ok($$
  select ECO.set_business_hours_mobile(
    current_setting('test.cfg_business_id')::uuid, current_setting('test.cfg_intruder_id')::uuid,
    '[{"day_type":"weekday","start_time":"07:00","end_time":"19:00"}]'::jsonb
  )
$$, 'P0001', NULL, 'set_business_hours_mobile: rechaza a un no-dueño');
reset role;

select * from finish();
rollback;
