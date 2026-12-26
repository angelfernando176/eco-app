-- 0033_allow_business_owner_rating.sql
-- FIX DEFINITIVO de T16 (ver odd/tasks/review-fixes-promotions-citas-ratings.md
-- T16/T22/T24/T25/T26, S26). Causa raíz real, confirmada en producción con el
-- mensaje de diagnóstico de 0032: el dispositivo móvil del usuario se
-- autenticó con el mismo correo que su cuenta de negocio/admin (type=1).
-- `eco-mobile-verify-account` (supabase/functions/eco-mobile-verify-account)
-- SIEMPRE intenta primero Supabase Auth (cuentas web/admin, type=1) antes de
-- intentar una cuenta móvil (type=2) — es decir, está diseñada a propósito
-- para que un dueño/admin pueda usar la app móvil con su mismo correo. Pero
-- ECO.submit_rating (0005/0017/0031/0032) exigía type=2 exclusivamente, así
-- que el id que el móvil recibía (correcto, real, activo) era rechazado
-- SIEMPRE, sin importar cuántas veces se reautenticara ("repaired") — por
-- eso T24 (repair-and-retry) nunca pudo arreglar nada: no había ningún dato
-- corrupto que reparar, el id "reparado" volvía a ser el mismo cada vez.
--
-- Decisión del usuario (2026-12-23, ver L23): un dueño de negocio / admin SÍ
-- debe poder calificar otros negocios desde la app móvil con su cuenta
-- existente. Esto además alinea submit_rating con
-- ECO.request_appointment_mobile (0023_appointments.sql), que YA aceptaba
-- cualquier usuario activo (solo exige status='active', nunca exigió
-- type=2) — ratings era la única operación móvil con esta inconsistencia.
--
-- Esta migración:
-- 1. Quita la restricción type=2: ahora basta con que el id exista y esté
--    'active' (type 1 o 2, los únicos valores posibles según el check de
--    0001_init.sql).
-- 2. Revierte el desglose de 3 mensajes de 0032 (ya cumplió su propósito
--    de diagnóstico) a un único mensaje final, igual que antes de 0032 y
--    coherente con el 'unknown or inactive user' de request_appointment_mobile.
-- 3. Mantiene sin cambios el bypass temporal del límite de 24h (0031) — esa
--    es una decisión separada, todavía pendiente, que no se toca acá.
--
-- CÓMO REVERTIR (si en el futuro se decide lo contrario): crear una nueva
-- migración que vuelva a agregar `and type = 2` al where de abajo. No editar
-- 0017/0031/0032/este archivo directamente.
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
    where id = p_mobile_user_id and status = 'active'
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
