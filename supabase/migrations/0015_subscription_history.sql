-- 0015_subscription_history.sql
-- Historial de activación/desactivación de suscripción con justificación y adjunto.
--
-- Tabla `subscription_history` (solo INSERT, sin UPDATE/DELETE desde cliente) +
-- bucket privado `eco-subscription-evidence` (archivos de justificación, solo admin) +
-- RPC `ECO.set_subscription_status` que inserta el historial y actualiza
-- `subscriptions` de forma atómica.

-- ---------------------------------------------------------------------------
-- 1. Tabla subscription_history
-- ---------------------------------------------------------------------------
create table if not exists ECO.subscription_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references ECO.users (id) on delete cascade,
  action text not null check (action in ('activation', 'deactivation')),
  justification text not null,
  file_path text,
  created_at timestamptz not null default now()
);

create index if not exists subscription_history_user_id_created_at_idx
  on ECO.subscription_history (user_id, created_at);

alter table ECO.subscription_history enable row level security;

drop policy if exists subscription_history_select_admin on ECO.subscription_history;
create policy subscription_history_select_admin on ECO.subscription_history
  for select using (ECO.is_admin());

-- Sin política de INSERT/UPDATE/DELETE: solo la RPC (security definer) escribe.

-- ---------------------------------------------------------------------------
-- 2. Storage: bucket privado `eco-subscription-evidence`
-- ---------------------------------------------------------------------------
-- 150 KB: debe coincidir con SUBSCRIPTION_EVIDENCE_MAX_SIZE_BYTES en apps/web/src/features/users/limits.ts.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'eco-subscription-evidence', 'eco-subscription-evidence', false, 153600,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists eco_subscription_evidence_select on storage.objects;
drop policy if exists eco_subscription_evidence_insert on storage.objects;

-- Solo admin: ni el propio usuario ni otros web/escritorio pueden leer o subir estos archivos.
create policy eco_subscription_evidence_select on storage.objects
  for select to authenticated
  using (bucket_id = 'eco-subscription-evidence' and ECO.is_admin());
create policy eco_subscription_evidence_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'eco-subscription-evidence' and ECO.is_admin());

-- ---------------------------------------------------------------------------
-- 3. RPC: cambia el estado de suscripción + inserta el historial, atómicamente.
-- ---------------------------------------------------------------------------
create or replace function ECO.set_subscription_status(
  p_user_id uuid,
  p_action text,
  p_justification text,
  p_file_path text default null
)
returns ECO.subscriptions
language plpgsql security definer set search_path = ECO, extensions as $$
declare
  v_justification text;
  v_current_status text;
  v_sub ECO.subscriptions;
begin
  if not ECO.is_admin() then
    raise exception 'se requiere rol de administrador' using errcode = '42501';
  end if;

  if p_action not in ('activation', 'deactivation') then
    raise exception 'acción inválida: %', p_action;
  end if;

  v_justification := trim(coalesce(p_justification, ''));
  if length(v_justification) = 0 then
    raise exception 'la justificación es obligatoria';
  end if;
  if length(v_justification) > 1000 then
    raise exception 'la justificación debe tener como máximo 1000 caracteres';
  end if;

  if p_action = 'activation' and p_file_path is null then
    raise exception 'el archivo es obligatorio para activar la suscripción';
  end if;

  select status into v_current_status from ECO.subscriptions where user_id = p_user_id;

  if p_action = 'activation' and v_current_status = 'active' then
    raise exception 'la suscripción ya está activa';
  end if;
  if p_action = 'deactivation' and coalesce(v_current_status, 'inactive') <> 'active' then
    raise exception 'la suscripción no está activa';
  end if;

  insert into ECO.subscription_history (user_id, action, justification, file_path)
  values (p_user_id, p_action, v_justification, p_file_path);

  if v_current_status is null then
    insert into ECO.subscriptions (user_id, status, activated_at)
    values (p_user_id, 'active', now())
    returning * into v_sub;
  elsif p_action = 'activation' then
    update ECO.subscriptions set status = 'active', activated_at = now()
    where user_id = p_user_id
    returning * into v_sub;
  else
    update ECO.subscriptions set status = 'inactive'
    where user_id = p_user_id
    returning * into v_sub;
  end if;

  return v_sub;
end;
$$;

revoke execute on function ECO.set_subscription_status(uuid, text, text, text) from public;
grant execute on function ECO.set_subscription_status(uuid, text, text, text) to authenticated;
