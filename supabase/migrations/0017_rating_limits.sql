-- 0017_rating_limits.sql
-- submit_rating (0005_mobile.sql): el comentario pasa a ser obligatorio y se
-- limita a 1 calificación por (mobile_user_id, business_id) en una ventana
-- móvil de 24 horas (no medianoche calendario).
--
-- IMPORTANTE: todo vive en el esquema "ECO" (física: eco). El esquema "public"
-- pertenece a OTRO proyecto y no se lee ni se modifica. Idempotente.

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

  if exists (
    select 1 from ECO.ratings
    where mobile_user_id = p_mobile_user_id
      and business_id = p_business_id
      and created_at > now() - interval '24 hours'
  ) then
    raise exception 'only one rating per business is allowed every 24 hours';
  end if;

  insert into ECO.ratings (business_id, mobile_user_id, rating, comment)
  values (p_business_id, p_mobile_user_id, p_rating, v_comment)
  returning id into v_id;

  return v_id;
end;
$$;
