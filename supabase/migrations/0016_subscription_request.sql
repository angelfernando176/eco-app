-- 0016_subscription_request.sql
-- Solicitud de suscripción por autoservicio: el usuario web/escritorio sube un
-- comprobante y elige duración (1/6/12 meses); esto deja su suscripción en un
-- nuevo estado "pending" y agrega una fila "solicitud" al historial. El flujo
-- existente ECO.set_subscription_status (solo Administrador) no cambia: ya
-- transiciona correctamente desde cualquier estado no-activo hacia "active".
--
-- IMPORTANTE: todo vive en el esquema "ECO" (física: eco). El esquema "public"
-- pertenece a OTRO proyecto y no se lee ni se modifica. Idempotente.

-- ---------------------------------------------------------------------------
-- 1. subscriptions.status: agrega 'pending'.
-- ---------------------------------------------------------------------------
alter table ECO.subscriptions drop constraint if exists subscriptions_status_check;
alter table ECO.subscriptions add constraint subscriptions_status_check
  check (status in ('active', 'inactive', 'pending'));

-- ---------------------------------------------------------------------------
-- 2. subscription_history: nueva acción 'solicitud' + duración solicitada.
-- ---------------------------------------------------------------------------
alter table ECO.subscription_history drop constraint if exists subscription_history_action_check;
alter table ECO.subscription_history add constraint subscription_history_action_check
  check (action in ('activation', 'deactivation', 'solicitud'));

alter table ECO.subscription_history
  add column if not exists requested_months smallint check (requested_months in (1, 6, 12));

-- ---------------------------------------------------------------------------
-- 3. Storage: el propio usuario puede subir su comprobante (no leerlo; solo el
--    Administrador lee, como ya ocurre con la evidencia de activación). Misma
--    convención de ruta que uploadSubscriptionEvidence: "<eco.users.id>/<archivo>".
-- ---------------------------------------------------------------------------
drop policy if exists eco_subscription_evidence_insert_self on storage.objects;
create policy eco_subscription_evidence_insert_self on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'eco-subscription-evidence'
    and (storage.foldername(name))[1] = ECO.current_user_id()::text
  );

-- ---------------------------------------------------------------------------
-- 4. RPC: ECO.request_subscription — autoservicio, sin exigir is_admin().
--    Opera siempre sobre el usuario autenticado (nunca recibe un user_id del
--    cliente) para que nadie pueda solicitar en nombre de otro usuario.
-- ---------------------------------------------------------------------------
drop function if exists ECO.request_subscription(smallint, text);

create or replace function ECO.request_subscription(p_months integer, p_file_path text)
returns ECO.subscriptions
language plpgsql security definer set search_path = ECO, extensions as $$
declare
  v_user_id uuid;
  v_current_status text;
  v_months_label text;
  v_sub ECO.subscriptions;
begin
  v_user_id := ECO.current_user_id();
  if v_user_id is null then
    raise exception 'no se encontró el perfil del usuario autenticado';
  end if;

  if p_months not in (1, 6, 12) then
    raise exception 'duración de suscripción inválida: %', p_months;
  end if;

  if p_file_path is null or length(trim(p_file_path)) = 0 then
    raise exception 'el comprobante de pago es obligatorio';
  end if;

  select status into v_current_status from ECO.subscriptions where user_id = v_user_id;

  if v_current_status = 'active' then
    raise exception 'ya tiene una suscripción activa';
  end if;
  if v_current_status = 'pending' then
    raise exception 'ya existe una solicitud de suscripción pendiente';
  end if;

  v_months_label := case p_months when 1 then '1 mes' when 6 then '6 meses' else '12 meses' end;

  insert into ECO.subscription_history (user_id, action, justification, file_path, requested_months)
  values (v_user_id, 'solicitud', format('PENDIENTE. Solicitud de %s.', v_months_label), p_file_path, p_months);

  if v_current_status is null then
    insert into ECO.subscriptions (user_id, status) values (v_user_id, 'pending') returning * into v_sub;
  else
    update ECO.subscriptions set status = 'pending' where user_id = v_user_id returning * into v_sub;
  end if;

  return v_sub;
end;
$$;

revoke execute on function ECO.request_subscription(integer, text) from public;
grant execute on function ECO.request_subscription(integer, text) to authenticated;
