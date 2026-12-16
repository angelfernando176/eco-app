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
}

export interface PromotionFeedGroup {
  businessId: string
  businessName: string
  distanceKm: number
  subscribed: boolean
  /** 1 = nearby (<=1km) + subscribed, 2 = subscribed, 3 = nearby (<=1km), not subscribed. */
  tier: 1 | 2 | 3
  promotions: PromotionFeedItem[]
}

const NEARBY_RADIUS_KM = 1

function tierFor(subscribed: boolean, distanceKm: number): 1 | 2 | 3 | null {
  const nearby = distanceKm <= NEARBY_RADIUS_KM
  if (subscribed && nearby) return 1
  if (subscribed) return 2
  if (nearby) return 3
  return null
}

/**
 * Groups promotion rows by business, computes each business's distance from
 * `center` and its priority tier (S8), drops businesses that don't qualify
 * for any tier (unsubscribed and farther than 1km), and sorts by tier then
 * distance. Each group's own promotions are returned in their original
 * (most-recent-first, per the backend's `order by created_at desc`) order,
 * for the horizontal per-business carousel (S7).
 */
export function groupPromotionsForFeed(rows: ReadonlyArray<PromotionFeedRow>, center: GeoPoint): PromotionFeedGroup[] {
  const groups = new Map<string, PromotionFeedGroup>()

  for (const row of rows) {
    let group = groups.get(row.businessId)
    if (!group) {
      const distanceKm = haversineKm(center, { latitude: row.businessLatitude, longitude: row.businessLongitude })
      const tier = tierFor(row.businessSubscribed, distanceKm)
      if (tier === null) continue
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
    })
  }

  return Array.from(groups.values()).sort((a, b) => a.tier - b.tier || a.distanceKm - b.distanceKm)
}
