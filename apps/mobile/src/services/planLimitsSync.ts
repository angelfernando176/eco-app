import { supabase } from '../lib/supabase'
import { obtenerPlanLimitsLocal, reemplazarPlanLimitsLocal, type PlanLimits } from '../db/planLimits'

interface PlanLimitsRow {
  plan: string
  businesses: number | null
  products: number | null
  images_per_product: number | null
  videos_per_business: number | null
  skills: number | null
  can_upload_logo: boolean
  can_manage_images: boolean
  can_manage_videos: boolean
  can_mark_primary_secondary: boolean
}

let inFlight: Promise<void> | null = null

/**
 * Refreshes the local `plan_limits` cache from Supabase. Never throws: on any
 * failure (offline, misconfigured client) the previously cached values (if
 * any) keep being used by the UI. Safe to call repeatedly/concurrently.
 */
export function syncPlanLimits(): Promise<void> {
  if (!inFlight) {
    inFlight = runSync().finally(() => {
      inFlight = null
    })
  }
  return inFlight
}

async function runSync(): Promise<void> {
  if (!supabase) return

  try {
    const { data, error } = await supabase
      .from('plan_limits')
      .select('plan, businesses, products, images_per_product, videos_per_business, skills, can_upload_logo, can_manage_images, can_manage_videos, can_mark_primary_secondary')
    if (error) throw error

    const limits: PlanLimits[] = (data as PlanLimitsRow[]).map((row) => ({
      plan: row.plan,
      businesses: row.businesses,
      products: row.products,
      imagesPerProduct: row.images_per_product,
      videosPerBusiness: row.videos_per_business,
      skills: row.skills,
      canUploadLogo: row.can_upload_logo,
      canManageImages: row.can_manage_images,
      canManageVideos: row.can_manage_videos,
      canMarkPrimarySecondary: row.can_mark_primary_secondary,
    }))
    reemplazarPlanLimitsLocal(limits)
  } catch {
    // Offline or misconfigured: keep whatever was cached locally.
  }
}

export type { PlanLimits }
export { obtenerPlanLimitsLocal }
