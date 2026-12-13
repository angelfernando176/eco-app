-- 0018_rating_deletion.sql
-- Eliminación de calificaciones desde la app web ("calificaciones" en Editar
-- negocio, S5): tabla de auditoría `rating_deletions` (cuenta eliminaciones
-- por usuario en una ventana móvil de 24 horas, sumadas entre todos sus
-- negocios) + RPC `ECO.delete_rating`.
--
-- Reglas: el Administrador elimina cualquier calificación sin cuota. El
-- dueño de un negocio solo puede eliminar calificaciones "negativas" (1 a 3
-- estrellas) de sus propios negocios, con un máximo de 2/día sin suscripción
-- activa o 10/día con suscripción activa (contados por usuario, no por
-- negocio, en una ventana rolante de 24 horas).
--
-- IMPORTANTE: todo vive en el esquema "ECO" (física: eco). El esquema
-- "public" pertenece a OTRO proyecto y no se lee ni se modifica.

-- ---------------------------------------------------------------------------
-- 1. Tabla rating_deletions
-- ---------------------------------------------------------------------------
create table if not exists ECO.rating_deletions (
  id uuid primary key default gen_random_uuid(),
  deleted_by uuid not null references ECO.users (id) on delete cascade,
  business_id uuid not null references ECO.businesses (id) on delete cascade,
  rating_id uuid not null,
  rating_value smallint not null,
  deleted_at timestamptz not null default now()
);

create index if not exists rating_deletions_deleted_by_deleted_at_idx
  on ECO.rating_deletions (deleted_by, deleted_at);

alter table ECO.rating_deletions enable row level security;

drop policy if exists rating_deletions_select_own_or_admin on ECO.rating_deletions;
create policy rating_deletions_select_own_or_admin on ECO.rating_deletions
  for select using (ECO.is_admin() or deleted_by = ECO.current_user_id());

-- Sin política de INSERT/UPDATE/DELETE: solo la RPC (security definer) escribe.

-- ---------------------------------------------------------------------------
-- 2. RPC: ECO.delete_rating
-- ---------------------------------------------------------------------------
create or replace function ECO.delete_rating(p_rating_id uuid)
returns void
language plpgsql security definer set search_path = ECO, extensions as $$
declare
  v_business_id uuid;
  v_rating_value smallint;
  v_user_id uuid;
  v_subscribed boolean;
  v_max integer;
  v_count integer;
begin
  select business_id, rating into v_business_id, v_rating_value
  from ECO.ratings where id = p_rating_id;

  if v_business_id is null then
    raise exception 'calificación no encontrada';
  end if;

  if ECO.is_admin() then
    delete from ECO.ratings where id = p_rating_id;
    insert into ECO.rating_deletions (deleted_by, business_id, rating_id, rating_value)
    values (ECO.current_user_id(), v_business_id, p_rating_id, v_rating_value);
    return;
  end if;

  v_user_id := ECO.current_user_id();
  if v_user_id is null then
    raise exception 'no se encontró el perfil del usuario autenticado';
  end if;

  if not ECO.owns_business(v_business_id) then
    raise exception 'not authorized to delete this rating';
  end if;

  if v_rating_value not in (1, 2, 3) then
    raise exception 'only ratings of 1 to 3 stars can be deleted';
  end if;

  select exists (
    select 1 from ECO.subscriptions where user_id = v_user_id and status = 'active'
  ) into v_subscribed;
  v_max := case when v_subscribed then 10 else 2 end;

  select count(*) into v_count
  from ECO.rating_deletions
  where deleted_by = v_user_id and deleted_at > now() - interval '24 hours';

  if v_count >= v_max then
    raise exception 'daily deletion limit reached (max % per 24h)', v_max;
  end if;

  delete from ECO.ratings where id = p_rating_id;
  insert into ECO.rating_deletions (deleted_by, business_id, rating_id, rating_value)
  values (v_user_id, v_business_id, p_rating_id, v_rating_value);
end;
$$;

revoke execute on function ECO.delete_rating(uuid) from public;
grant execute on function ECO.delete_rating(uuid) to authenticated;
