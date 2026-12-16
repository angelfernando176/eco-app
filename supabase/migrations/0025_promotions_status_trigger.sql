-- 0025_promotions_status_trigger.sql
-- Corrige un hueco de 0024_promotions.sql: el gating de suscripción al activar/
-- desactivar (S2-S5 de odd/tasks/promotions.md) solo estaba validado dentro de
-- `set_promotion_status_mobile`. La web actualiza `ECO.promotions` directo por
-- RLS (mismo patrón que products/videos), así que ese camino podía saltarse la
-- regla por completo. Se mueve la regla a un trigger de tabla: única fuente de
-- verdad para cualquier camino de escritura (web RLS o RPC móvil).
--
-- IMPORTANTE: todo vive en el esquema "ECO" (física: eco). El esquema
-- "public" pertenece a OTRO proyecto y no se lee ni se modifica. Idempotente.

create or replace function ECO.enforce_promotion_status_change() returns trigger as $$
declare
  v_owner_id uuid;
  v_subscribed boolean;
  v_active_count integer;
begin
  if new.status = old.status then
    return new;
  end if;

  select owner_id into v_owner_id from ECO.businesses where id = new.business_id;
  v_subscribed := ECO.is_admin() or ECO.owner_has_active_subscription(v_owner_id);

  if new.status = 'inactive' and not v_subscribed then
    raise exception 'se requiere una suscripción activa para desactivar una promoción';
  end if;

  if new.status = 'active' and not v_subscribed then
    select count(*) into v_active_count
    from ECO.promotions
    where business_id = new.business_id and status = 'active' and id <> new.id;
    if v_active_count > 0 then
      raise exception 'sin suscripción solo se puede tener 1 promoción activa a la vez';
    end if;
  end if;

  return new;
end;
$$ language plpgsql security definer set search_path = ECO, extensions;

drop trigger if exists promotions_check_status_change on ECO.promotions;
create trigger promotions_check_status_change
  before update of status on ECO.promotions
  for each row execute function ECO.enforce_promotion_status_change();

-- set_promotion_status_mobile ya no necesita duplicar la regla: el trigger la
-- aplica para cualquier camino (incluido este RPC) y su excepción se propaga
-- igual al caller. Se simplifica a validar solo pertenencia (dueño del
-- negocio) y dejar que el trigger decida sobre el cambio de estado.
create or replace function ECO.set_promotion_status_mobile(
  p_promotion_id uuid,
  p_owner_id uuid,
  p_active boolean
)
returns ECO.promotions
language plpgsql security definer set search_path = ECO, extensions as $$
declare
  v_promotion ECO.promotions;
begin
  if not exists (
    select 1 from ECO.promotions pr
    join ECO.businesses b on b.id = pr.business_id
    where pr.id = p_promotion_id and b.owner_id = p_owner_id
  ) then
    raise exception 'unknown or not owned promotion';
  end if;

  update ECO.promotions set status = case when p_active then 'active' else 'inactive' end
  where id = p_promotion_id
  returning * into v_promotion;
  return v_promotion;
end;
$$;
