-- 0034_promotions_feed_include_upcoming.sql
-- Pedido explícito del usuario (odd/tasks/review-fixes-promotions-citas-ratings.md,
-- S35): las promociones que todavía no empezaron (`start_at` en el futuro)
-- también deben verse en el feed móvil, marcadas "(próximamente)" por el
-- cliente (apps/mobile/src/services/promotionsFeedLogic.ts, no esta
-- función). Antes, `ECO.search_promotions_mobile` exigía
-- `now() between start_at and end_at`, así que una promoción programada
-- para empezar en el futuro era invisible hasta su fecha de inicio — el
-- reporte real del usuario en producción: 3 promociones con
-- `status='active'`, 2 con inicio futuro y 1 ya vencida, ninguna visible en
-- el feed.
--
-- Solo se afloja el límite INFERIOR (start_at); el superior (end_at) se
-- mantiene sin cambios: una promoción ya vencida sigue sin mostrarse.
--
-- IMPORTANTE: todo vive en el esquema "ECO" (física: eco). El esquema
-- "public" pertenece a OTRO proyecto y no se lee ni se modifica.
-- Idempotente.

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
      and pr.end_at > now()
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
