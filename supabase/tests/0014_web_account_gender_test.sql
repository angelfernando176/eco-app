-- 0014_web_account_gender_test.sql — tests pgTAP para el género en el
-- registro web/escritorio (handle_new_user). Requiere la extensión pgtap.
-- Ejecutar con: supabase test db
--
-- IMPORTANTE: apunta al esquema "ECO". El esquema "public" pertenece a otro
-- proyecto y no se lee ni se modifica.

begin;
select plan(3);

set search_path to ECO, extensions;

insert into auth.users (id, email, raw_user_meta_data)
values ('00000000-0000-0000-0000-0000000000e9', 'genero-web@test.eco',
        '{"first_name":"Gen","last_name":"User","age_range":"18-24","gender":2}');

select is(
  (select gender from users where email = 'genero-web@test.eco'),
  2::smallint,
  'handle_new_user copia el género enviado en el registro web a ECO.users.gender'
);

insert into auth.users (id, email, raw_user_meta_data)
values ('00000000-0000-0000-0000-0000000000ea', 'sin-genero-web@test.eco',
        '{"first_name":"Sin","last_name":"Genero","age_range":"18-24"}');

select is(
  (select gender from users where email = 'sin-genero-web@test.eco'),
  null,
  'handle_new_user deja gender en null si el registro web no lo envía'
);

select throws_ok($$
  insert into auth.users (id, email, raw_user_meta_data)
  values ('00000000-0000-0000-0000-0000000000eb', 'genero-invalido-web@test.eco',
          '{"first_name":"Malo","last_name":"Genero","age_range":"18-24","gender":9}')
$$, '23514', NULL, 'handle_new_user rechaza un género fuera de 1/2/3 (constraint existente)');

select * from finish();
rollback;
