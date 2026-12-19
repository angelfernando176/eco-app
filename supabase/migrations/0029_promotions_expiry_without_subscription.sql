-- 0029_promotions_expiry_without_subscription.sql
-- Corrige un bug encontrado en pruebas reales: para un negocio SIN
-- suscripción activa, la pestaña web "Promociones" (PromotionsTab.tsx)
-- mostraba solo un mensaje de error ("se requiere una suscripción activa para
-- desactivar una promoción") en vez de la lista de promociones, incluso para
-- ver sus promociones ya inactivas.
--
-- Causa raíz: `ECO.expire_promotions_if_lapsed` (0028_promotions_expiry.sql)
-- hace `UPDATE ... SET status = 'inactive'` para auto-vencer promociones cuyo
-- `end_at` ya pasó. Ese UPDATE dispara el trigger `promotions_check_status_change`
-- (0025_promotions_status_trigger.sql), que bloqueaba CUALQUIER transición a
-- 'inactive' sin suscripción activa — incluida la del propio sistema, no solo
-- un clic manual del dueño. `list_business_promotions_web` llama primero a
-- `expire_promotions_if_lapsed`, así que un negocio sin suscripción con AL
-- MENOS una promoción vencida veía esa excepción propagarse y reventar el
-- listado entero.
--
-- Spec (odd/tasks/promotions.md S3): "no se puede borrar o inactivar (se
-- desactiva automáticamente cuando finalice el periodo indicado)" — el
-- vencimiento automático SIEMPRE debe estar permitido, sin importar la
-- suscripción; lo que requiere suscripción es la desactivación MANUAL
-- anticipada (antes de que termine el período). El fix distingue ambos casos
-- comparando `end_at` contra `now()`.
--
-- Además, endurece el borrado: la tabla solo tenía la política RLS `for all`
-- de 0024_promotions.sql, que técnicamente permitía un DELETE directo sin
-- chequear suscripción (ningún camino del cliente lo expone hoy — no existe
-- botón de borrar en PromotionsTab.tsx ni función de borrado en api.ts —, pero
-- la regla escrita "no se puede borrar... sin suscripción" no estaba
-- garantizada a nivel de base de datos, que es la única fuente de verdad real
-- en este proyecto para reglas de negocio, mismo criterio que 0025). Se agrega
-- un trigger BEFORE DELETE con la misma regla, sin la excepción de
-- vencimiento: una promoción vencida tampoco se puede borrar, solo queda
-- 'inactive' para siempre si el negocio nunca se suscribe.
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

  -- Vencimiento automático (el período ya terminó): siempre permitido, sin
  -- suscripción, porque es exactamente la transición que la propia promesa de
  -- la app ("se desactiva sola cuando termine el período") describe. Solo se
  -- bloquea la desactivación MANUAL anticipada (todavía dentro de su ventana)
  -- sin suscripción.
  if new.status = 'inactive' and not v_subscribed and old.end_at > now() then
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

-- Borrado: nunca permitido sin suscripción activa, ni siquiera si la
-- promoción ya venció (una promoción vencida sin suscripción queda
-- 'inactive' para siempre, igual que antes de este fix, solo que ahora sin
-- reventar el listado).
create or replace function ECO.enforce_promotion_delete() returns trigger as $$
declare
  v_owner_id uuid;
begin
  select owner_id into v_owner_id from ECO.businesses where id = old.business_id;
  if not (ECO.is_admin() or ECO.owner_has_active_subscription(v_owner_id)) then
    raise exception 'se requiere una suscripción activa para borrar una promoción';
  end if;
  return old;
end;
$$ language plpgsql security definer set search_path = ECO, extensions;

drop trigger if exists promotions_check_delete on ECO.promotions;
create trigger promotions_check_delete
  before delete on ECO.promotions
  for each row execute function ECO.enforce_promotion_delete();
