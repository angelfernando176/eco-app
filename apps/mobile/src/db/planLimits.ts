import { db } from './database'

/** Mirrors ECO.plan_limits (Supabase): parametrized per-plan catalog limits, cached locally
 * so the UI can gate the "Agregar" button without depending on network per keystroke. */
export interface PlanLimits {
  plan: string
  businesses: number | null
  products: number | null
  imagesPerProduct: number | null
  videosPerBusiness: number | null
  skills: number | null
  canUploadLogo: boolean
  canManageImages: boolean
  canManageVideos: boolean
  canMarkPrimarySecondary: boolean
}

interface PlanLimitsRow {
  plan: string
  businesses: number | null
  products: number | null
  images_per_product: number | null
  videos_per_business: number | null
  skills: number | null
  can_upload_logo: number
  can_manage_images: number
  can_manage_videos: number
  can_mark_primary_secondary: number
}

function mapRow(row: PlanLimitsRow): PlanLimits {
  return {
    plan: row.plan,
    businesses: row.businesses,
    products: row.products,
    imagesPerProduct: row.images_per_product,
    videosPerBusiness: row.videos_per_business,
    skills: row.skills,
    canUploadLogo: row.can_upload_logo === 1,
    canManageImages: row.can_manage_images === 1,
    canManageVideos: row.can_manage_videos === 1,
    canMarkPrimarySecondary: row.can_mark_primary_secondary === 1,
  }
}

/** Reads the cached limits for one plan ('free' | 'subscribed' | 'admin'), or null if never synced. */
export function obtenerPlanLimitsLocal(plan: string): PlanLimits | null {
  const row = db.getFirstSync<PlanLimitsRow>(
    `SELECT plan, businesses, products, images_per_product, videos_per_business, skills,
            can_upload_logo, can_manage_images, can_manage_videos, can_mark_primary_secondary
     FROM plan_limits WHERE plan = ?`,
    [plan]
  )
  return row ? mapRow(row) : null
}

/** Replaces the local cache with the given rows (full refresh from Supabase). */
export function reemplazarPlanLimitsLocal(limits: PlanLimits[]): void {
  db.withTransactionSync(() => {
    db.execSync('DELETE FROM plan_limits')
    for (const limit of limits) {
      db.runSync(
        `INSERT INTO plan_limits (
           plan, businesses, products, images_per_product, videos_per_business, skills,
           can_upload_logo, can_manage_images, can_manage_videos, can_mark_primary_secondary, synced_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
        [
          limit.plan,
          limit.businesses,
          limit.products,
          limit.imagesPerProduct,
          limit.videosPerBusiness,
          limit.skills,
          limit.canUploadLogo ? 1 : 0,
          limit.canManageImages ? 1 : 0,
          limit.canManageVideos ? 1 : 0,
          limit.canMarkPrimarySecondary ? 1 : 0,
        ]
      )
    }
  })
}
