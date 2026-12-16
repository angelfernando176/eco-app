-- 0024_promotions.sql
-- Promociones: el negocio liga una promoción a un producto ya creado; usuarios
-- móviles las descubren (feed) y reaccionan (like/love/dislike). Mismo gating
-- de suscripción que Skills/Negocios: sin suscripción, 1 promoción activa a la
-- vez y no se puede desactivar/editar manualmente (expira sola); con
-- suscripción, control total sobre todos los productos.
--
-- IMPORTANTE: todo vive en el esquema "ECO" (física: eco). El esquema
-- "public" pertenece a OTRO proyecto y no se lee ni se modifica. Idempotente.
--
-- Decisiones de adaptación al pedido original (ver odd/tasks/promotions.md):
--  - "codigo_interno (autonumérico)" -> `id uuid` como el resto de las tablas
--    del esquema (consistencia de FKs/joins); "código_externo" sigue siendo
--    el código corto alfanumérico visible, único POR NEGOCIO (decisión del
--    usuario).
--  - "Rango de fecha" + "rango de hora" se capturan por separado en la UI pero
--    se combinan en un único `start_at`/`end_at` (timestamptz), tal como pide
--    la tabla de almacenamiento (`fecha_hora_inicio`/`fecha_hora_fin`): la
--    promoción está activa de forma continua entre esos dos instantes, no en
--    una ventana horaria que se repite cada día del rango.
--  - La tabla de interacciones del pedido no traía a qué promoción pertenece
--    cada interacción; se agrega `promotion_id` (si no, no se podría saber qué
--    promoción calificó cada fila). El usuario eligió que las reacciones
--    acumulan historial (no reemplazan la anterior), así que no hay unique
--    constraint por (promotion_id, mobile_user_id).
--  - Se agrega `ECO.promotion_business_mutes` (no estaba en el pedido): hace
--    falta alguna tabla para el botón "activar/desactivar promociones de este
--    local" (S11) que silencia las promociones de un negocio para un usuario
--    móvil puntual; por defecto nadie está silenciado (activo "por defecto").

-- ---------------------------------------------------------------------------
-- 1. Tabla promotions.
-- ---------------------------------------------------------------------------
create table if not exists ECO.promotions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references ECO.businesses (id) on delete cascade,
  product_id uuid not null references ECO.products (id) on delete cascade,
  external_code text not null check (external_code ~ '^[A-Za-z0-9]{3}$'),
  description text not null check (length(trim(description)) > 0 and length(description) <= 100),
  image_path text,
  start_at timestamptz not null,
  end_at timestamptz not null,
  status text not null default 'inactive' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  check (start_at < end_at),
  unique (business_id, external_code)
);

create index if not exists promotions_business_idx on ECO.promotions (business_id);
create index if not exists promotions_product_idx on ECO.promotions (product_id);
-- Acelera el feed público: promociones activas y vigentes ahora mismo.
create index if not exists promotions_visible_idx on ECO.promotions (status, start_at, end_at) where status = 'active';

-- El producto elegido debe pertenecer al mismo negocio que la promoción.
create or replace function ECO.enforce_promotion_product_business() returns trigger as $$
begin
  if not exists (select 1 from ECO.products p where p.id = new.product_id and p.business_id = new.business_id) then
    raise exception 'el producto no pertenece a este negocio';
  end if;
  return new;
end; $$ language plpgsql;

drop trigger if exists promotions_check_product_business on ECO.promotions;
create trigger promotions_check_product_business
  before insert or update on ECO.promotions
  for each row execute function ECO.enforce_promotion_product_business();

alter table ECO.promotions enable row level security;

-- Lectura: dueño/admin ven todo (gestión); cualquiera (incluso anon, móvil sin
-- sesión) ve una promoción activa y vigente de un negocio activo.
drop policy if exists promotions_select_visible_or_owner on ECO.promotions;
create policy promotions_select_visible_or_owner on ECO.promotions
  for select to anon, authenticated using (
    ECO.is_admin()
    or ECO.owns_business(business_id)
    or (
      status = 'active' and now() between start_at and end_at
      and exists (select 1 from ECO.businesses b where b.id = business_id and b.status = 'active')
    )
  );
grant select on ECO.promotions to anon;

-- Escritura web: sesión de Auth real, mismo patrón que products/videos.
drop policy if exists promotions_write_owner_or_admin on ECO.promotions;
create policy promotions_write_owner_or_admin on ECO.promotions
  for all to authenticated
  using (ECO.is_admin() or ECO.owns_business(business_id))
  with check (ECO.is_admin() or ECO.owns_business(business_id));

-- ---------------------------------------------------------------------------
-- 2. Tabla promotion_reactions (acumula historial: una fila por cada toque,
--    no se reemplaza la reacción anterior del mismo usuario).
-- ---------------------------------------------------------------------------
create table if not exists ECO.promotion_reactions (
  id uuid primary key default gen_random_uuid(),
  promotion_id uuid not null references ECO.promotions (id) on delete cascade,
  mobile_user_id uuid not null references ECO.users (id) on delete cascade,
  reaction text not null check (reaction in ('like', 'love', 'dislike')),
  created_at timestamptz not null default now()
);

create index if not exists promotion_reactions_promotion_idx on ECO.promotion_reactions (promotion_id);

alter table ECO.promotion_reactions enable row level security;

drop policy if exists promotion_reactions_select_owner_or_admin on ECO.promotion_reactions;
create policy promotion_reactions_select_owner_or_admin on ECO.promotion_reactions
  for select to authenticated using (
    ECO.is_admin()
    or exists (select 1 from ECO.promotions p where p.id = promotion_id and ECO.owns_business(p.business_id))
  );

-- Sin RLS de escritura: móvil siempre inserta por RPC security definer (ver
-- react_to_promotion_mobile), igual que ratings/appointments.
revoke insert, update, delete on ECO.promotion_reactions from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Tabla promotion_business_mutes: silenciar promociones de un negocio
--    puntual para un usuario móvil puntual (S11). Ausencia de fila = activo.
-- ---------------------------------------------------------------------------
create table if not exists ECO.promotion_business_mutes (
  mobile_user_id uuid not null references ECO.users (id) on delete cascade,
  business_id uuid not null references ECO.businesses (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (mobile_user_id, business_id)
);

alter table ECO.promotion_business_mutes enable row level security;
revoke all on ECO.promotion_business_mutes from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Generación del código externo (3 caracteres, único por negocio). Evita
--    0/O/1/I para no confundir al leerlo en voz alta o a mano.
-- ---------------------------------------------------------------------------
create or replace function ECO.generate_promotion_code(p_business_id uuid) returns text
language plpgsql as $$
declare
  v_alphabet text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  v_code text;
  v_attempt integer := 0;
begin
  loop
    v_attempt := v_attempt + 1;
    if v_attempt > 50 then
      raise exception 'no se pudo generar un código de promoción único para este negocio';
    end if;
    select string_agg(substr(v_alphabet, (floor(random() * length(v_alphabet)) + 1)::int, 1), '')
      into v_code
      from generate_series(1, 3);
    exit when not exists (
      select 1 from ECO.promotions where business_id = p_business_id and external_code = v_code
    );
  end loop;
  return v_code;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. RPCs móviles (sin sesión de Auth: confían en p_owner_id/p_mobile_user_id
--    ya validado del lado del cliente, mismo modelo que el resto del móvil).
-- ---------------------------------------------------------------------------

-- ¿El negocio de este owner tiene suscripción activa ahora mismo?
create or replace function ECO.owner_has_active_subscription(p_owner_id uuid) returns boolean
language plpgsql security definer set search_path = ECO, extensions as $$
begin
  perform ECO.expire_subscription_if_lapsed(p_owner_id);
  return exists (select 1 from ECO.subscriptions where user_id = p_owner_id and status = 'active');
end;
$$;

create or replace function ECO.create_promotion_mobile(
  p_business_id uuid,
  p_owner_id uuid,
  p_product_id uuid,
  p_start_date date,
  p_end_date date,
  p_start_time time,
  p_end_time time,
  p_description text,
  p_image_path text
)
returns ECO.promotions
language plpgsql security definer set search_path = ECO, extensions as $$
declare
  v_description text;
  v_start_at timestamptz;
  v_end_at timestamptz;
  v_promotion ECO.promotions;
begin
  if not exists (select 1 from ECO.businesses b where b.id = p_business_id and b.owner_id = p_owner_id) then
    raise exception 'unknown or not owned business';
  end if;
  if not exists (select 1 from ECO.products p where p.id = p_product_id and p.business_id = p_business_id) then
    raise exception 'el producto no pertenece a este negocio';
  end if;

  v_description := trim(coalesce(p_description, ''));
  if length(v_description) = 0 or length(v_description) > 100 then
    raise exception 'la descripción de la promoción es obligatoria (máx. 100 caracteres)';
  end if;

  v_start_at := p_start_date + p_start_time;
  v_end_at := p_end_date + p_end_time;
  if v_start_at >= v_end_at then
    raise exception 'el rango de fecha/hora de la promoción no es válido';
  end if;

  insert into ECO.promotions (business_id, product_id, external_code, description, image_path, start_at, end_at, status)
  values (
    p_business_id, p_product_id, ECO.generate_promotion_code(p_business_id), v_description, p_image_path,
    v_start_at, v_end_at, 'inactive'
  )
  returning * into v_promotion;
  return v_promotion;
end;
$$;

revoke execute on function ECO.create_promotion_mobile(uuid, uuid, uuid, date, date, time, time, text, text) from public, authenticated;
grant execute on function ECO.create_promotion_mobile(uuid, uuid, uuid, date, date, time, time, text, text) to anon;

-- Activar/desactivar (S2-S5): sin suscripción, solo puede activar (máx. 1
-- promoción activa a la vez en todo el negocio) y nunca puede desactivar a
-- mano. Con suscripción, ambas acciones sin límite.
create or replace function ECO.set_promotion_status_mobile(
  p_promotion_id uuid,
  p_owner_id uuid,
  p_active boolean
)
returns ECO.promotions
language plpgsql security definer set search_path = ECO, extensions as $$
declare
  v_business_id uuid;
  v_subscribed boolean;
  v_active_count integer;
  v_promotion ECO.promotions;
begin
  select business_id into v_business_id
  from ECO.promotions pr
  join ECO.businesses b on b.id = pr.business_id
  where pr.id = p_promotion_id and b.owner_id = p_owner_id;

  if v_business_id is null then
    raise exception 'unknown or not owned promotion';
  end if;

  v_subscribed := ECO.owner_has_active_subscription(p_owner_id);

  if not p_active and not v_subscribed then
    raise exception 'se requiere una suscripción activa para desactivar una promoción';
  end if;

  if p_active and not v_subscribed then
    select count(*) into v_active_count
    from ECO.promotions
    where business_id = v_business_id and status = 'active' and id <> p_promotion_id;
    if v_active_count > 0 then
      raise exception 'sin suscripción solo se puede tener 1 promoción activa a la vez';
    end if;
  end if;

  update ECO.promotions set status = case when p_active then 'active' else 'inactive' end
  where id = p_promotion_id
  returning * into v_promotion;
  return v_promotion;
end;
$$;

revoke execute on function ECO.set_promotion_status_mobile(uuid, uuid, boolean) from public, authenticated;
grant execute on function ECO.set_promotion_status_mobile(uuid, uuid, boolean) to anon;

create or replace function ECO.list_promotions_for_business_mobile(p_business_id uuid, p_owner_id uuid)
returns table (
  id uuid, product_id uuid, product_name text, external_code text, description text, image_path text,
  start_at timestamptz, end_at timestamptz, status text
)
language plpgsql security definer set search_path = ECO, extensions as $$
begin
  if not exists (select 1 from ECO.businesses b where b.id = p_business_id and b.owner_id = p_owner_id) then
    raise exception 'unknown or not owned business';
  end if;

  return query
    select pr.id, pr.product_id, p.name, pr.external_code, pr.description, pr.image_path,
           pr.start_at, pr.end_at, pr.status
    from ECO.promotions pr
    join ECO.products p on p.id = pr.product_id
    where pr.business_id = p_business_id
    order by pr.created_at desc;
end;
$$;

revoke execute on function ECO.list_promotions_for_business_mobile(uuid, uuid) from public, authenticated;
grant execute on function ECO.list_promotions_for_business_mobile(uuid, uuid) to anon;

-- Feed (S6-S9): devuelve candidatas visibles que matchean el término de
-- búsqueda contra lo que el negocio ingresó (descripción/palabras clave,
-- nombre de producto, nombre de negocio). La prioridad por distancia/
-- suscripción (S8) se calcula del lado del cliente móvil, como el resto de la
-- búsqueda de negocios (services/geo.ts, services/businessSearchLogic.ts) —
-- por eso esta función también devuelve lat/lng y si el negocio está
-- suscripto, sin imponer orden de distancia acá.
create or replace function ECO.search_promotions_mobile(p_search_term text)
returns table (
  promotion_id uuid, business_id uuid, business_name text, business_latitude double precision,
  business_longitude double precision, business_subscribed boolean, product_id uuid, product_name text,
  description text, image_path text, start_at timestamptz, end_at timestamptz
)
language plpgsql security definer set search_path = ECO, extensions as $$
declare
  v_term text := nullif(trim(coalesce(p_search_term, '')), '');
begin
  return query
    select
      pr.id, b.id, b.trade_name, b.latitude, b.longitude,
      exists(select 1 from ECO.subscriptions s where s.user_id = b.owner_id and s.status = 'active'),
      p.id, p.name, pr.description, pr.image_path, pr.start_at, pr.end_at
    from ECO.promotions pr
    join ECO.businesses b on b.id = pr.business_id
    join ECO.products p on p.id = pr.product_id
    where pr.status = 'active'
      and now() between pr.start_at and pr.end_at
      and b.status = 'active'
      and (
        v_term is null
        or pr.description ilike '%' || v_term || '%'
        or p.name ilike '%' || v_term || '%'
        or b.trade_name ilike '%' || v_term || '%'
      )
    order by pr.created_at desc;
end;
$$;

revoke execute on function ECO.search_promotions_mobile(text) from public, authenticated;
grant execute on function ECO.search_promotions_mobile(text) to anon;

create or replace function ECO.react_to_promotion_mobile(p_promotion_id uuid, p_mobile_user_id uuid, p_reaction text)
returns void
language plpgsql security definer set search_path = ECO, extensions as $$
begin
  if not exists (select 1 from ECO.users u where u.id = p_mobile_user_id and u.status = 'active') then
    raise exception 'unknown or inactive user';
  end if;
  if not exists (select 1 from ECO.promotions where id = p_promotion_id) then
    raise exception 'unknown promotion';
  end if;
  if p_reaction not in ('like', 'love', 'dislike') then
    raise exception 'invalid reaction';
  end if;

  insert into ECO.promotion_reactions (promotion_id, mobile_user_id, reaction)
  values (p_promotion_id, p_mobile_user_id, p_reaction);
end;
$$;

revoke execute on function ECO.react_to_promotion_mobile(uuid, uuid, text) from public, authenticated;
grant execute on function ECO.react_to_promotion_mobile(uuid, uuid, text) to anon;

-- Toggle "activar/desactivar promociones de este negocio" (S11, por defecto
-- activo: ausencia de fila = activo).
create or replace function ECO.set_promotion_mute_mobile(p_business_id uuid, p_mobile_user_id uuid, p_muted boolean)
returns void
language plpgsql security definer set search_path = ECO, extensions as $$
begin
  if not exists (select 1 from ECO.users u where u.id = p_mobile_user_id and u.status = 'active') then
    raise exception 'unknown or inactive user';
  end if;

  if p_muted then
    insert into ECO.promotion_business_mutes (mobile_user_id, business_id)
    values (p_mobile_user_id, p_business_id)
    on conflict (mobile_user_id, business_id) do nothing;
  else
    delete from ECO.promotion_business_mutes
    where mobile_user_id = p_mobile_user_id and business_id = p_business_id;
  end if;
end;
$$;

revoke execute on function ECO.set_promotion_mute_mobile(uuid, uuid, boolean) from public, authenticated;
grant execute on function ECO.set_promotion_mute_mobile(uuid, uuid, boolean) to anon;

create or replace function ECO.is_promotion_muted_mobile(p_business_id uuid, p_mobile_user_id uuid) returns boolean
language sql security definer set search_path = ECO, extensions as $$
  select exists(
    select 1 from ECO.promotion_business_mutes
    where business_id = p_business_id and mobile_user_id = p_mobile_user_id
  )
$$;

revoke execute on function ECO.is_promotion_muted_mobile(uuid, uuid) from public, authenticated;
grant execute on function ECO.is_promotion_muted_mobile(uuid, uuid) to anon;

create or replace function ECO.list_business_promotions_mobile(p_business_id uuid)
returns table (
  id uuid, product_id uuid, product_name text, description text, image_path text,
  start_at timestamptz, end_at timestamptz
)
language plpgsql security definer set search_path = ECO, extensions as $$
begin
  return query
    select pr.id, pr.product_id, p.name, pr.description, pr.image_path, pr.start_at, pr.end_at
    from ECO.promotions pr
    join ECO.products p on p.id = pr.product_id
    where pr.business_id = p_business_id
      and pr.status = 'active'
      and now() between pr.start_at and pr.end_at
    order by pr.created_at desc;
end;
$$;

revoke execute on function ECO.list_business_promotions_mobile(uuid) from public, authenticated;
grant execute on function ECO.list_business_promotions_mobile(uuid) to anon;

-- ---------------------------------------------------------------------------
-- 6. Storage: nueva carpeta `promotions/<business_id>/<archivo>` en el bucket
--    `eco-media` ya existente. A diferencia de logos/products/videos (que
--    exigen can_manage_catalog, es decir suscripción activa), la imagen de
--    promoción solo exige ser dueño del negocio (o admin): crear una
--    promoción está permitido sin suscripción (S1-S3).
-- ---------------------------------------------------------------------------
create or replace function ECO.can_write_media(object_name text) returns boolean
language sql stable as $$
  select
    ECO.storage_business_id(object_name) is not null
    and (
      (
        (storage.foldername(object_name))[1] in ('logos', 'products', 'videos')
        and ECO.can_manage_catalog(ECO.storage_business_id(object_name))
      )
      or
      (
        (storage.foldername(object_name))[1] = 'promotions'
        and (ECO.is_admin() or ECO.owns_business(ECO.storage_business_id(object_name)))
      )
    )
$$;
