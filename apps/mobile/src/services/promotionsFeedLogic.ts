/**
 * Pure grouping/priority logic for the promotions feed (S6-S9 of
 * odd/tasks/promotions.md). Dependency-free like businessSearchLogic.ts, so it
 * can be sanity-checked outside of Expo/React Native/Supabase.
 */
import { haversineKm, type GeoPoint } from './geo'

export interface PromotionFeedRow {
  promotionId: string
  businessId: string
  businessName: string
  businessLatitude: number
  businessLongitude: number
  businessSubscribed: boolean
  productId: string
  productName: string
  description: string
  imagePath: string | null
  startAt: string
  endAt: string
}

export interface PromotionFeedItem {
  promotionId: string
  productId: string
  productName: string
  description: string
  imagePath: string | null
  /** S35: true when `startAt` is still in the future — the backend (0034) now includes these in
   * the feed too, so the client must label them instead of hiding them. */
  upcoming: boolean
}

export interface PromotionFeedGroup {
  businessId: string
  businessName: string
  distanceKm: number
  subscribed: boolean
  /** 1 = nearby (<=1km) + subscribed, 2 = subscribed, 3 = nearby (<=1km) not subscribed, 4 = everything else. */
  tier: 1 | 2 | 3 | 4
  promotions: PromotionFeedItem[]
}

const NEARBY_RADIUS_KM = 1

function tierFor(subscribed: boolean, distanceKm: number): 1 | 2 | 3 | 4 {
  const nearby = distanceKm <= NEARBY_RADIUS_KM
  if (subscribed && nearby) return 1
  if (subscribed) return 2
  if (nearby) return 3
  return 4
}

/**
 * Groups promotion rows by business, computes each business's distance from
 * `center` and its priority tier (S8), and sorts by tier then distance. S7
 * requires that the user can browse ALL active promotions ("como en
 * Facebook"): tiers only decide presentation ORDER, they never exclude a
 * business that fails every proximity/subscription condition — those simply
 * sort last (tier 4). Each group's own promotions are returned in their
 * original (most-recent-first, per the backend's `order by created_at desc`)
 * order, for the horizontal per-business carousel (S7).
 */
export function groupPromotionsForFeed(
  rows: ReadonlyArray<PromotionFeedRow>,
  center: GeoPoint,
  now: Date = new Date()
): PromotionFeedGroup[] {
  const groups = new Map<string, PromotionFeedGroup>()

  for (const row of rows) {
    let group = groups.get(row.businessId)
    if (!group) {
      const distanceKm = haversineKm(center, { latitude: row.businessLatitude, longitude: row.businessLongitude })
      const tier = tierFor(row.businessSubscribed, distanceKm)
      group = {
        businessId: row.businessId,
        businessName: row.businessName,
        distanceKm,
        subscribed: row.businessSubscribed,
        tier,
        promotions: [],
      }
      groups.set(row.businessId, group)
    }
    group.promotions.push({
      promotionId: row.promotionId,
      productId: row.productId,
      productName: row.productName,
      description: row.description,
      imagePath: row.imagePath,
      upcoming: new Date(row.startAt).getTime() > now.getTime(),
    })
  }

  return Array.from(groups.values()).sort((a, b) => a.tier - b.tier || a.distanceKm - b.distanceKm)
}

/** S35: "Descripción (próximamente)" for a promotion that hasn't started yet; otherwise just the description. */
export function promotionDescriptionLabel(item: Pick<PromotionFeedItem, 'description' | 'upcoming'>): string {
  return item.upcoming ? `${item.description} (próximamente)` : item.description
}
