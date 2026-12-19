-- 0031_temp_disable_rating_daily_limit.sql
-- TEMPORAL (pedido explícito del usuario, ver
-- odd/tasks/review-fixes-promotions-citas-ratings.md T16/T22/L18): mientras
-- se investiga por qué las calificaciones móviles no llegan de forma
-- confiable a producción, se desactiva únicamente el bloqueo de "una
-- calificación por negocio cada 24 horas" (0017_rating_limits.sql) para
-- poder reintentar y hacer seguimiento de la sincronización sin esperar.
--
-- El resto de las validaciones de ECO.submit_rating (usuario móvil activo,
-- negocio existente, rating 1-5, comentario obligatorio <=500 caracteres)
-- queda intacto, sin cambios.
--
-- CÓMO REVERTIR (cuando T16 se resuelva): crear una nueva migración que
-- redefina ECO.submit_rating con el cuerpo exacto de 0017_rating_limits.sql
-- (reincorporando el bloque "only one rating per business is allowed every
-- 24 hours"). No editar 0017 ni este archivo directamente — las migraciones
-- ya aplicadas no se modifican retroactivamente. Revertir también:
-- apps/mobile/src/screens/business/RateTab.tsx (`findRecentLocalRating`,
-- restaurar el cuerpo que usa `hasRecentLocalRating`) y
-- supabase/tests/0017_rating_limits_test.sql assert #4 (volver a
-- `throws_ok`).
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
begin
  if not exists (
    select 1 from ECO.users
    where id = p_mobile_user_id and type = 2 and status = 'active'
  ) then
    raise exception 'unknown or inactive mobile user';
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
