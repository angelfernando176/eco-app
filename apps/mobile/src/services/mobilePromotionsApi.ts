import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { mapReadErrorToSpanish, mapUploadErrorToSpanish } from './mobileContentLogic'
import type { PromotionFeedRow } from './promotionsFeedLogic'

/** Extracts the edge function's own `{ error }` JSON message, if present. */
async function extractEdgeFunctionError(error: unknown): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    try {
      const body = (await error.context.json()) as { error?: string }
      if (body?.error) return body.error
    } catch {
      // Body wasn't JSON; fall through to the generic error.
    }
  }
  return error instanceof Error ? error.message : String(error)
}

const NOT_CONFIGURED_MESSAGE = 'La app no está configurada para conectarse a Supabase.'

export type PromotionStatus = 'active' | 'inactive'

export interface BusinessPromotion {
  id: string
  productId: string
  productName: string
  externalCode: string
  description: string
  imagePath: string | null
  startAt: string
  endAt: string
  status: PromotionStatus
}

interface BusinessPromotionRow {
  id: string
  product_id: string
  product_name: string
  external_code: string
  description: string
  image_path: string | null
  start_at: string
  end_at: string
  status: PromotionStatus
}

export async function listPromotionsForBusiness(businessId: string, ownerId: string): Promise<BusinessPromotion[]> {
  if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE)

  const { data, error } = await supabase.rpc('list_promotions_for_business_mobile', {
    p_business_id: businessId,
    p_owner_id: ownerId,
  })
  if (error) throw mapReadErrorToSpanish('No se pudieron cargar las promociones', error)
  return (data as BusinessPromotionRow[]).map((row) => ({
    id: row.id,
    productId: row.product_id,
    productName: row.product_name,
    externalCode: row.external_code,
    description: row.description,
    imagePath: row.image_path,
    startAt: row.start_at,
    endAt: row.end_at,
    status: row.status,
  }))
}

export interface CreatePromotionInput {
  businessId: string
  ownerId: string
  productId: string
  startDate: string
  endDate: string
  startTime: string
  endTime: string
  description: string
  imagePath?: string | null
}

export async function createPromotion(input: CreatePromotionInput): Promise<void> {
  if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE)

  const { error } = await supabase.rpc('create_promotion_mobile', {
    p_business_id: input.businessId,
    p_owner_id: input.ownerId,
    p_product_id: input.productId,
    p_start_date: input.startDate,
    p_end_date: input.endDate,
    p_start_time: input.startTime,
    p_end_time: input.endTime,
    p_description: input.description,
    p_image_path: input.imagePath ?? null,
  })
  if (error) throw new Error(mapUploadErrorToSpanish(error))
}

export interface UploadPromotionImageInput {
  ownerId: string
  businessId: string
  productId: string
  fileBase64: string
  mimeType: string
}

/** Uploads a promotion image to Storage via the shared media-upload edge function (no subscription required). */
export async function uploadPromotionImage(input: UploadPromotionImageInput): Promise<string> {
  if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE)

  const { data, error } = await supabase.functions.invoke('eco-mobile-media-upload', {
    method: 'POST',
    body: {
      ownerId: input.ownerId,
      businessId: input.businessId,
      productId: input.productId,
      kind: 'promotion',
      fileBase64: input.fileBase64,
      mimeType: input.mimeType,
    },
  })

  if (error) {
    const extracted = await extractEdgeFunctionError(error)
    throw new Error(mapUploadErrorToSpanish(new Error(extracted)))
  }

  return (data as { url: string }).url
}

interface PromotionFeedQueryRow {
  promotion_id: string
  business_id: string
  business_name: string
  business_latitude: number
  business_longitude: number
  business_subscribed: boolean
  product_id: string
  product_name: string
  description: string
  image_path: string | null
  start_at: string
  end_at: string
}

export async function searchPromotionsFeed(searchTerm: string): Promise<PromotionFeedRow[]> {
  if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE)

  const { data, error } = await supabase.rpc('search_promotions_mobile', { p_search_term: searchTerm })
  if (error) throw mapReadErrorToSpanish('No se pudieron cargar las promociones', error)
  return (data as PromotionFeedQueryRow[]).map((row) => ({
    promotionId: row.promotion_id,
    businessId: row.business_id,
    businessName: row.business_name,
    businessLatitude: row.business_latitude,
    businessLongitude: row.business_longitude,
    businessSubscribed: row.business_subscribed,
    productId: row.product_id,
    productName: row.product_name,
    description: row.description,
    imagePath: row.image_path,
    startAt: row.start_at,
    endAt: row.end_at,
  }))
}

export async function setPromotionStatus(promotionId: string, ownerId: string, active: boolean): Promise<void> {
  if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE)

  const { error } = await supabase.rpc('set_promotion_status_mobile', {
    p_promotion_id: promotionId,
    p_owner_id: ownerId,
    p_active: active,
  })
  if (error) throw new Error(mapUploadErrorToSpanish(error))
}

export interface CustomerPromotion {
  id: string
  productId: string
  productName: string
  description: string
  imagePath: string | null
  startAt: string
  endAt: string
}

interface CustomerPromotionRow {
  id: string
  product_id: string
  product_name: string
  description: string
  image_path: string | null
  start_at: string
  end_at: string
}

/** Active, in-range promotions of a business, for the customer-facing Promociones tab (S11). */
export async function listBusinessPromotions(businessId: string): Promise<CustomerPromotion[]> {
  if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE)

  const { data, error } = await supabase.rpc('list_business_promotions_mobile', { p_business_id: businessId })
  if (error) throw mapReadErrorToSpanish('No se pudieron cargar las promociones', error)
  return (data as CustomerPromotionRow[]).map((row) => ({
    id: row.id,
    productId: row.product_id,
    productName: row.product_name,
    description: row.description,
    imagePath: row.image_path,
    startAt: row.start_at,
    endAt: row.end_at,
  }))
}

export async function isPromotionMuted(businessId: string, mobileUserId: string): Promise<boolean> {
  if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE)

  const { data, error } = await supabase.rpc('is_promotion_muted_mobile', {
    p_business_id: businessId,
    p_mobile_user_id: mobileUserId,
  })
  if (error) throw mapReadErrorToSpanish('No se pudo cargar tu preferencia de promociones', error)
  return Boolean(data)
}

export async function setPromotionMute(businessId: string, mobileUserId: string, muted: boolean): Promise<void> {
  if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE)

  const { error } = await supabase.rpc('set_promotion_mute_mobile', {
    p_business_id: businessId,
    p_mobile_user_id: mobileUserId,
    p_muted: muted,
  })
  if (error) throw new Error(mapUploadErrorToSpanish(error))
}

export type PromotionReaction = 'like' | 'love' | 'dislike'

export async function reactToPromotion(promotionId: string, mobileUserId: string, reaction: PromotionReaction): Promise<void> {
  if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE)

  const { error } = await supabase.rpc('react_to_promotion_mobile', {
    p_promotion_id: promotionId,
    p_mobile_user_id: mobileUserId,
    p_reaction: reaction,
  })
  if (error) throw new Error(mapUploadErrorToSpanish(error))
}
