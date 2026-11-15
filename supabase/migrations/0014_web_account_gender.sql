-- 0014_web_account_gender.sql — Campo "género" en cuentas web/escritorio.
--
-- El registro web/escritorio (Supabase Auth) ya envía "gender" (1 Masculino,
-- 2 Femenino, 3 Otro) junto al resto de raw_user_meta_data, igual que la app
-- móvil (0010_mobile_account_gender.sql). handle_new_user() ahora lo copia a
-- ECO.users.gender, reutilizando la columna y el check constraint existentes.

create or replace function ECO.handle_new_user() returns trigger
language plpgsql security definer set search_path = ECO, extensions as $$
begin
  insert into ECO.users (auth_user_id, first_name, last_name, age_range, email, type, status, gender)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'first_name', ''),
    coalesce(new.raw_user_meta_data ->> 'last_name', ''),
    coalesce(new.raw_user_meta_data ->> 'age_range', ''),
    new.email,
    1,      -- 1 = usuario web/escritorio
    'active',
    nullif(new.raw_user_meta_data ->> 'gender', '')::smallint
  );
  return new;
end;
$$;
