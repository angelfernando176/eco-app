import { supabase } from '../../lib/supabase'
import { removeMedia, uploadMedia } from '../storage/mediaStorage'
import type { Promotion, PromotionInput } from './types'

interface PromotionRow {
  id: string
  business_id: string
  product_id: string
  external_code: string
  description: string
  image_path: string | null
  start_at: string
  end_at: string
  status: 'active' | 'inactive'
  created_at: string
}

function requireClient() {
  if (!supabase) throw new Error('Supabase no está configurado.')
  return supabase
}

/** All raised messages (DB triggers, check constraints) already come back in Spanish. */
function mapPromotionError(error: { message: string }): Error {
  return new Error(error.message)
}

function mapPromotionRow(row: PromotionRow): Promotion {
  return {
    id: row.id,
    businessId: row.business_id,
    productId: row.product_id,
    externalCode: row.external_code,
    description: row.description,
    imagePath: row.image_path,
    startAt: row.start_at,
    endAt: row.end_at,
    status: row.status,
    createdAt: row.created_at,
  }
}

/**
 * Lists this business's promotions via `list_business_promotions_web`
 * (0028_promotions_expiry.sql) instead of a raw `select`: the RPC
 * auto-expires any `status='active'` row whose `end_at` already passed
 * before returning rows, so a vencida promotion never shows as "Activa"
 * again (same lazy-expiry pattern as subscriptions). The RPC also resolves
 * the owning business by `auth.uid()`, same safeguard as
 * `reschedule_appointment_web`.
 */
export async function listPromotions(businessId: string): Promise<Promotion[]> {
  const client = requireClient()
  const { data, error } = await client.rpc('list_business_promotions_web', { p_business_id: businessId })
  if (error) throw mapPromotionError(error)
  return ((data ?? []) as PromotionRow[]).map((row) => mapPromotionRow(row))
}

/**
 * `image_path` stores the public URL (same convention as `products.url`/`businesses.logo_url`),
 * despite the column name inherited from the original request's "ruta_imagen_promocion" wording.
 */
export async function createPromotion(
  businessId: string,
  input: PromotionInput,
  imageFile: File | null,
): Promise<Promotion> {
  const client = requireClient()

  const { data: generatedCode, error: codeError } = await client.rpc('generate_promotion_code', {
    p_business_id: businessId,
  })
  if (codeError) throw mapPromotionError(codeError)

  let imagePath: string | null = null
  if (imageFile) {
    const uploaded = await uploadMedia('promotions', businessId, imageFile)
    imagePath = uploaded.publicUrl
  }

  const { data, error } = await client
    .from('promotions')
    .insert({
      business_id: businessId,
      product_id: input.productId,
      external_code: generatedCode as string,
      description: input.description.trim(),
      image_path: imagePath,
      start_at: `${input.startDate}T${input.startTime}:00`,
      end_at: `${input.endDate}T${input.endTime}:00`,
    })
    .select('*')
    .single()
  if (error) {
    if (imagePath) await removeMedia(imagePath).catch(() => {})
    throw mapPromotionError(error)
  }
  return mapPromotionRow(data as PromotionRow)
}

export async function setPromotionStatus(id: string, active: boolean): Promise<Promotion> {
  const client = requireClient()
  const { data, error } = await client
    .from('promotions')
    .update({ status: active ? 'active' : 'inactive' })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw mapPromotionError(error)
  return mapPromotionRow(data as PromotionRow)
}
