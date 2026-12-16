import { supabase } from '../lib/supabase'
import { mapReadErrorToSpanish, mapUploadErrorToSpanish } from './mobileContentLogic'
import type { PromotionFeedRow } from './promotionsFeedLogic'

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
    p_image_path: null,
  })
  if (error) throw new Error(mapUploadErrorToSpanish(error))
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
