import { supabase } from '../../lib/supabase'
import { DEFAULT_PLAN_LIMITS, type PlanLimits } from './limits'

function requireClient() {
  if (!supabase) throw new Error('Supabase no está configurado.')
  return supabase
}

function mapSupabaseError(error: { message: string }): Error {
  return new Error(error.message)
}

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

/**
 * `maxActivePromotions`/`canDeactivatePromotions` are not columns in `ECO.plan_limits` (fixed
 * business rule enforced by a DB trigger, not an admin-tunable limit like the others): fall back
 * to the hardcoded default for this plan so they're never `undefined` at runtime.
 */
function mapRow(row: PlanLimitsRow): PlanLimits {
  const fallback = DEFAULT_PLAN_LIMITS[row.plan as keyof typeof DEFAULT_PLAN_LIMITS] ?? DEFAULT_PLAN_LIMITS.free
  return {
    ...fallback,
    businesses: row.businesses,
    products: row.products,
    imagesPerProduct: row.images_per_product,
    videosPerBusiness: row.videos_per_business,
    skills: row.skills,
    canUploadLogo: row.can_upload_logo,
    canManageImages: row.can_manage_images,
    canManageVideos: row.can_manage_videos,
    canMarkPrimarySecondary: row.can_mark_primary_secondary,
  }
}

/** Fetches every row of `ECO.plan_limits`, keyed by `plan` (e.g. "free", "subscribed", "admin"). */
export async function fetchPlanLimitsByPlan(): Promise<Record<string, PlanLimits>> {
  const client = requireClient()
  const { data, error } = await client
    .from('plan_limits')
    .select('plan, businesses, products, images_per_product, videos_per_business, skills, can_upload_logo, can_manage_images, can_manage_videos, can_mark_primary_secondary')
  if (error) throw mapSupabaseError(error)

  const byPlan: Record<string, PlanLimits> = {}
  for (const row of data as PlanLimitsRow[]) {
    byPlan[row.plan] = mapRow(row)
  }
  return byPlan
}

export interface PlanLimitsPatch {
  businesses?: number | null
  products?: number | null
  imagesPerProduct?: number | null
  videosPerBusiness?: number | null
  skills?: number | null
  canUploadLogo?: boolean
  canManageImages?: boolean
  canManageVideos?: boolean
  canMarkPrimarySecondary?: boolean
}

/** Admin-only: updates one plan's limits (RLS restricts writes to admins). */
export async function updatePlanLimits(plan: string, patch: PlanLimitsPatch): Promise<void> {
  const client = requireClient()
  const update: Partial<PlanLimitsRow> = {}
  if (patch.businesses !== undefined) update.businesses = patch.businesses
  if (patch.products !== undefined) update.products = patch.products
  if (patch.imagesPerProduct !== undefined) update.images_per_product = patch.imagesPerProduct
  if (patch.videosPerBusiness !== undefined) update.videos_per_business = patch.videosPerBusiness
  if (patch.skills !== undefined) update.skills = patch.skills
  if (patch.canUploadLogo !== undefined) update.can_upload_logo = patch.canUploadLogo
  if (patch.canManageImages !== undefined) update.can_manage_images = patch.canManageImages
  if (patch.canManageVideos !== undefined) update.can_manage_videos = patch.canManageVideos
  if (patch.canMarkPrimarySecondary !== undefined) update.can_mark_primary_secondary = patch.canMarkPrimarySecondary

  const { error } = await client.from('plan_limits').update(update).eq('plan', plan)
  if (error) throw mapSupabaseError(error)
}
