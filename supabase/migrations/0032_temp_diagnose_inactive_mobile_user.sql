-- 0032_temp_diagnose_inactive_mobile_user.sql
-- TEMPORAL, diagnóstico (ver odd/tasks/review-fixes-promotions-citas-ratings.md
-- T16/T24/T25): el repair-and-retry de T24 no resolvió el error real del
-- usuario ("unknown or inactive mobile user" persiste tras instalar el APK
-- con el repair) — necesitamos saber CUÁL de las 3 causas posibles es, en
-- vez de seguir adivinando a ciegas:
--   (a) el id cacheado no existe en absoluto en ECO.users (fila borrada, o
--       nunca existió en este proyecto);
--   (b) el id existe pero es de un usuario que NO es móvil (type <> 2);
--   (c) el id existe, es móvil, pero está desactivado (status <> 'active').
--
-- ECO.submit_rating (0017/0031) combinaba las 3 en un solo mensaje. Esta
-- migración las separa SOLO para diagnóstico; el resto de la función queda
-- exactamente igual (incluye el bypass temporal de 0031).
--
-- CÓMO REVERTIR (cuando T16 se resuelva): crear una nueva migración que
-- vuelva a combinar las 3 en 'unknown or inactive mobile user' (o elimine
-- el chequeo del todo si T16 concluye en un fix distinto). No editar
-- 0017/0031/este archivo directamente.
--
-- IMPORTANTE: todo vive en el esquema "ECO" (física: eco). El esquema
-- "public" pertenece a OTRO proyecto y no se lee ni se modifica.
-- Idempotente.

create or replace function ECO.submit_rating(
  p_mobile_user_id uuid,
  p_business_id uuid,
  p_rating smallint,
  p_comment text default ''
)
returns uuid
language plpgsql security definer set search_path = ECO, extensions as $$
declare
  v_comment text;
  v_id uuid;
  v_user_type smallint;
  v_user_status text;
begin
  select type, status into v_user_type, v_user_status
  from ECO.users where id = p_mobile_user_id;

  if not found then
    raise exception 'diag T16: mobile user id % does not exist in ECO.users', p_mobile_user_id;
  end if;

  if v_user_type <> 2 then
    raise exception 'diag T16: id % exists but is not a mobile account (type=%)', p_mobile_user_id, v_user_type;
  end if;

  if v_user_status <> 'active' then
    raise exception 'diag T16: mobile user % exists but is not active (status=%)', p_mobile_user_id, v_user_status;
  end if;

  if not exists (select 1 from ECO.businesses where id = p_business_id) then
    raise exception 'unknown business';
  end if;

  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise exception 'rating must be between 1 and 5';
  end if;

  v_comment := trim(coalesce(p_comment, ''));
  if length(v_comment) = 0 then
    raise exception 'comment is required';
  end if;
  if length(v_comment) > 500 then
    raise exception 'comment must be at most 500 characters';
  end if;

  insert into ECO.ratings (business_id, mobile_user_id, rating, comment)
  values (p_business_id, p_mobile_user_id, p_rating, v_comment)
  returning id into v_id;

  return v_id;
end;
$$;
