-- 0018_rating_deletion_test.sql — tests pgTAP para ECO.delete_rating y la
-- tabla ECO.rating_deletions (cuota de eliminación diaria por usuario).
-- Requiere la extensión pgtap. Ejecutar con: supabase test db
--
-- IMPORTANTE: apunta al esquema "ECO". El esquema "public" pertenece a otro
-- proyecto y no se lee ni se modifica.

begin;
select plan(11);

set search_path to ECO, extensions;

-- ---------------------------------------------------------------------------
-- Datos base: admin, dueño sin suscripción (1 negocio), otro dueño, y un
-- usuario móvil que califica.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_app_meta_data)
values ('00000000-0000-0000-0000-0000000018a1', 'admin-del@test.eco', '{"role":"admin"}');

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000018b1', 'del-owner@test.eco');
update users set first_name = 'Del', last_name = 'Owner', age_range = '25-34'
where auth_user_id = '00000000-0000-0000-0000-0000000018b1';

insert into businesses (owner_id, trade_name, ruc, phone, representative_email,
  latitude, longitude, main_street, secondary_street, number, reference)
select id, 'Negocio Del', '311', '099', 'del-owner@test.eco', 0, 0, 'A', 'B', '1', 'R'
from users where email = 'del-owner@test.eco';

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000018b2', 'del-other@test.eco');
update users set first_name = 'Other', last_name = 'Owner', age_range = '25-34'
where auth_user_id = '00000000-0000-0000-0000-0000000018b2';

insert into businesses (owner_id, trade_name, ruc, phone, representative_email,
  latitude, longitude, main_street, secondary_street, number, reference)
select id, 'Negocio Other', '312', '099', 'del-other@test.eco', 0, 0, 'A', 'B', '2', 'R'
from users where email = 'del-other@test.eco';

insert into users (first_name, last_name, age_range, email, type, status)
values ('Mobile', 'Rater', '18-24', 'mobile-del@test.eco', 2, 'active');

-- Calificaciones sobre "Negocio Del": una 5 estrellas y varias negativas.
insert into ratings (business_id, mobile_user_id, rating, comment)
select (select id from businesses where trade_name = 'Negocio Del'),
  (select id from users where email = 'mobile-del@test.eco'), 5, 'Excelente';

insert into ratings (business_id, mobile_user_id, rating, comment)
select (select id from businesses where trade_name = 'Negocio Del'),
  (select id from users where email = 'mobile-del@test.eco'), 2, 'Malo 1';
insert into ratings (business_id, mobile_user_id, rating, comment)
select (select id from businesses where trade_name = 'Negocio Del'),
  (select id from users where email = 'mobile-del@test.eco'), 2, 'Malo 2';
insert into ratings (business_id, mobile_user_id, rating, comment)
select (select id from businesses where trade_name = 'Negocio Del'),
  (select id from users where email = 'mobile-del@test.eco'), 2, 'Malo 3';

-- Calificación 4 estrellas sobre "Negocio Other" (para el caso de admin).
insert into ratings (business_id, mobile_user_id, rating, comment)
select (select id from businesses where trade_name = 'Negocio Other'),
  (select id from users where email = 'mobile-del@test.eco'), 4, 'Bueno';

-- ---------------------------------------------------------------------------
-- (a) Admin elimina cualquier calificación, incluso de 4-5 estrellas, sin cuota.
-- ---------------------------------------------------------------------------
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000018a1","app_metadata":{"role":"admin"}}';

select lives_ok($$
  select ECO.delete_rating(
    (select id from ratings where comment = 'Bueno')
  )
$$, 'delete_rating: el admin elimina una calificación de 4-5 estrellas sin cuota');

select is(
  (select count(*)::int from ratings where comment = 'Bueno'),
  0,
  'delete_rating: la calificación eliminada por el admin desaparece'
);

reset role;

-- ---------------------------------------------------------------------------
-- (b) Un no-dueño no puede eliminar calificaciones de un negocio ajeno.
-- ---------------------------------------------------------------------------
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000018b2"}';

select throws_ok($$
  select ECO.delete_rating(
    (select id from ratings where comment = 'Malo 1')
  )
$$, 'P0001', NULL, 'delete_rating: un no-dueño no puede eliminar una calificación de otro negocio');

reset role;

-- ---------------------------------------------------------------------------
-- (c) El dueño no puede eliminar una calificación de 4-5 estrellas.
-- ---------------------------------------------------------------------------
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000018b1"}';

select throws_ok($$
  select ECO.delete_rating(
    (select id from ratings where comment = 'Excelente')
  )
$$, 'P0001', NULL, 'delete_rating: el dueño no puede eliminar una calificación de 4-5 estrellas');

-- ---------------------------------------------------------------------------
-- (d) Dueño sin suscripción: máximo 2 eliminaciones en 24h; la 3ra falla.
-- ---------------------------------------------------------------------------
select lives_ok($$
  select ECO.delete_rating(
    (select id from ratings where comment = 'Malo 1')
  )
$$, 'delete_rating: dueño sin suscripción elimina la 1ra calificación negativa');

select lives_ok($$
  select ECO.delete_rating(
    (select id from ratings where comment = 'Malo 2')
  )
$$, 'delete_rating: dueño sin suscripción elimina la 2da calificación negativa');

select throws_ok($$
  select ECO.delete_rating(
    (select id from ratings where comment = 'Malo 3')
  )
$$, 'P0001', NULL, 'delete_rating: dueño sin suscripción no puede eliminar una 3ra calificación dentro de 24h');

reset role;

-- ---------------------------------------------------------------------------
-- (e) Dueño CON suscripción activa: hasta 10/día, sumadas entre todos sus
-- negocios (2 negocios); la 11ra falla.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000018c1', 'sub-del-owner@test.eco');
update users set first_name = 'Sub', last_name = 'Del', age_range = '25-34'
where auth_user_id = '00000000-0000-0000-0000-0000000018c1';

insert into businesses (owner_id, trade_name, ruc, phone, representative_email,
  latitude, longitude, main_street, secondary_street, number, reference)
select id, 'Negocio Sub A', '313', '099', 'sub-del-owner@test.eco', 0, 0, 'A', 'B', '3', 'R'
from users where email = 'sub-del-owner@test.eco';

set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000018a1","app_metadata":{"role":"admin"}}';

select lives_ok($$
  select ECO.set_subscription_status(
    (select id from users where email = 'sub-del-owner@test.eco'),
    'activation', 'Pago verificado', 'subscriptions/sub-del-owner/1.png'
  )
$$, 'delete_rating setup: admin activa la suscripción del dueño que se prueba con cuota 10');

-- Con suscripción activa (0 negocios aún), puede tener un 2do negocio.
insert into businesses (owner_id, trade_name, ruc, phone, representative_email,
  latitude, longitude, main_street, secondary_street, number, reference)
select id, 'Negocio Sub B', '314', '099', 'sub-del-owner@test.eco', 0, 0, 'A', 'B', '4', 'R'
from users where email = 'sub-del-owner@test.eco';

reset role;

-- Siembra directa (sin pasar por submit_rating, que ahora limita a 1 por día
-- por negocio): se queda en el rol postgres para saltarse RLS en los INSERT
-- de abajo, pero igual fija request.jwt.claims (delete_rating resuelve el
-- usuario actuante por esa claim, no por el rol SQL).
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000018c1"}';

do $$
declare
  v_business_a uuid;
  v_business_b uuid;
  v_rating_id uuid;
  v_mobile uuid;
  i integer;
begin
  select id into v_business_a from ECO.businesses where trade_name = 'Negocio Sub A';
  select id into v_business_b from ECO.businesses where trade_name = 'Negocio Sub B';
  select id into v_mobile from ECO.users where email = 'mobile-del@test.eco';

  -- 11 calificaciones negativas repartidas entre los dos negocios.
  for i in 1..6 loop
    insert into ECO.ratings (business_id, mobile_user_id, rating, comment)
    values (v_business_a, v_mobile, 2, 'SubA-' || i);
  end loop;
  for i in 1..5 loop
    insert into ECO.ratings (business_id, mobile_user_id, rating, comment)
    values (v_business_b, v_mobile, 3, 'SubB-' || i);
  end loop;

  -- Las primeras 10 (repartidas entre ambos negocios) se eliminan sin error.
  for i in 1..6 loop
    select id into v_rating_id from ECO.ratings where comment = 'SubA-' || i;
    perform ECO.delete_rating(v_rating_id);
  end loop;
  for i in 1..4 loop
    select id into v_rating_id from ECO.ratings where comment = 'SubB-' || i;
    perform ECO.delete_rating(v_rating_id);
  end loop;
end;
$$;

select is(
  (select count(*)::int from rating_deletions
   where deleted_by = (select id from users where email = 'sub-del-owner@test.eco')
     and deleted_at > now() - interval '24 hours'),
  10,
  'delete_rating: dueño con suscripción activa acumula 10 eliminaciones sumadas entre sus 2 negocios'
);

select throws_ok($$
  select ECO.delete_rating(
    (select id from ratings where comment = 'SubB-5')
  )
$$, 'P0001', NULL, 'delete_rating: dueño con suscripción activa no puede eliminar una 11va calificación dentro de 24h');

reset role;

-- ---------------------------------------------------------------------------
-- (f) Pasadas 24h, la cuota se reinicia.
-- ---------------------------------------------------------------------------
update rating_deletions set deleted_at = now() - interval '25 hours'
where deleted_by = (select id from users where email = 'sub-del-owner@test.eco');

set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-0000-0000-0000000018c1"}';

select lives_ok($$
  select ECO.delete_rating(
    (select id from ratings where comment = 'SubB-5')
  )
$$, 'delete_rating: pasadas 24h desde las eliminaciones previas, la cuota se reinicia');

reset role;

select * from finish();
rollback;
