/** Per-plan limits for the catalog feature (negocios, productos, imágenes, videos, skills). */
export interface PlanLimits {
  /** `null` means unlimited (Administrador). */
  businesses: number | null
  products: number | null
  imagesPerProduct: number | null
  videosPerBusiness: number | null
  skills: number | null
  canUploadLogo: boolean
  canManageImages: boolean
  canManageVideos: boolean
  canMarkPrimarySecondary: boolean
  /** `null` means no cap (admin/suscrito): puede tener promociones activas en todos sus productos a la vez. */
  maxActivePromotions: number | null
  canDeactivatePromotions: boolean
}

const ADMIN_LIMITS: PlanLimits = {
  businesses: null,
  products: null,
  imagesPerProduct: 10,
  videosPerBusiness: 10,
  skills: null,
  canUploadLogo: true,
  canManageImages: true,
  canManageVideos: true,
  canMarkPrimarySecondary: true,
  maxActivePromotions: null,
  canDeactivatePromotions: true,
}

const FREE_LIMITS: PlanLimits = {
  businesses: 1,
  products: 1,
  imagesPerProduct: 0,
  videosPerBusiness: 0,
  skills: 1,
  canUploadLogo: false,
  canManageImages: false,
  canManageVideos: false,
  canMarkPrimarySecondary: false,
  maxActivePromotions: 1,
  canDeactivatePromotions: false,
}

const SUBSCRIBED_LIMITS: PlanLimits = {
  businesses: 7,
  products: 7,
  imagesPerProduct: 7,
  videosPerBusiness: 2,
  skills: 10,
  canUploadLogo: true,
  canManageImages: true,
  canManageVideos: true,
  canMarkPrimarySecondary: false,
  maxActivePromotions: null,
  canDeactivatePromotions: true,
}

/** Fallback used only if `plan_limits` (Supabase) hasn't loaded yet or a plan key is missing there;
 * the table is the actual source of truth, see plan/api.ts and plan/rules.ts. */
export const DEFAULT_PLAN_LIMITS: Record<'admin' | 'subscribed' | 'free', PlanLimits> = {
  admin: ADMIN_LIMITS,
  free: FREE_LIMITS,
  subscribed: SUBSCRIBED_LIMITS,
}
