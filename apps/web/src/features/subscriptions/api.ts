import { supabase } from '../../lib/supabase'

const SUBSCRIPTION_EVIDENCE_BUCKET = 'eco-subscription-evidence'

export type SubscriptionDurationMonths = 1 | 6 | 12

function requireClient() {
  if (!supabase) throw new Error('Supabase no está configurado.')
  return supabase
}

function mapSupabaseError(error: { message: string }): Error {
  return new Error(error.message)
}

/** Extracts a lowercase file extension from a name, or undefined if it has none (e.g. "recibo" → undefined). */
function fileExtension(fileName: string): string | undefined {
  const dotIndex = fileName.lastIndexOf('.')
  if (dotIndex <= 0 || dotIndex === fileName.length - 1) return undefined
  return fileName.slice(dotIndex + 1).toLowerCase()
}

/** Resolves the signed-in user's own eco.users id, the same auth_user_id lookup useProfile uses. */
export async function getCurrentEcoUserId(): Promise<string> {
  const client = requireClient()
  const { data: sessionData, error: sessionError } = await client.auth.getSession()
  if (sessionError) throw mapSupabaseError(sessionError)
  const authUserId = sessionData.session?.user.id
  if (!authUserId) throw new Error('No tenés una sesión válida. Iniciá sesión nuevamente.')

  const { data, error } = await client.from('users').select('id').eq('auth_user_id', authUserId).maybeSingle()
  if (error) throw mapSupabaseError(error)
  if (!data) throw new Error('No se encontró tu perfil de usuario.')
  return (data as { id: string }).id
}

/** Uploads the payment receipt to the private evidence bucket, under the caller's own user folder
 * (storage policy only allows a user to insert under their own `eco.users.id` folder). */
async function uploadPaymentReceipt(client: ReturnType<typeof requireClient>, userId: string, file: File): Promise<string> {
  const extension = fileExtension(file.name)
  const path = `${userId}/${crypto.randomUUID()}${extension ? `.${extension}` : ''}`
  const { error } = await client.storage.from(SUBSCRIPTION_EVIDENCE_BUCKET).upload(path, file, { contentType: file.type })
  if (error) throw mapSupabaseError(error)
  return path
}

/** Uploads the receipt then calls the self-service `request_subscription` RPC
 * (also used to request a renewal while the subscription is still active). */
export async function requestSubscription(months: SubscriptionDurationMonths, file: File): Promise<void> {
  const client = requireClient()
  const userId = await getCurrentEcoUserId()
  const filePath = await uploadPaymentReceipt(client, userId, file)
  const { error } = await client.rpc('request_subscription', { p_months: months, p_file_path: filePath })
  if (error) throw mapSupabaseError(error)
}

export interface SubscriptionPrice {
  periodoMeses: SubscriptionDurationMonths
  precioNormal: number
  precioPromocional: number | null
  fechaExpiracionPromo: string | null
}

interface SubscriptionPriceRow {
  periodo_meses: SubscriptionDurationMonths
  precio_normal: number
  precio_promocional: number | null
  fecha_expiracion_promo: string | null
}

/** Effective price for a period: the promotional price while its expiration hasn't passed, else the normal price. */
export function effectiveSubscriptionPrice(price: SubscriptionPrice): number {
  if (price.precioPromocional !== null && price.fechaExpiracionPromo && new Date(price.fechaExpiracionPromo) > new Date()) {
    return price.precioPromocional
  }
  return price.precioNormal
}

export async function listSubscriptionPrices(): Promise<SubscriptionPrice[]> {
  const client = requireClient()
  const { data, error } = await client
    .from('subscription_prices')
    .select('periodo_meses, precio_normal, precio_promocional, fecha_expiracion_promo')
    .order('periodo_meses', { ascending: true })
  if (error) throw mapSupabaseError(error)
  return (data as SubscriptionPriceRow[]).map((row) => ({
    periodoMeses: row.periodo_meses,
    precioNormal: row.precio_normal,
    precioPromocional: row.precio_promocional,
    fechaExpiracionPromo: row.fecha_expiracion_promo,
  }))
}

export interface SubscriptionPricePatch {
  precioNormal?: number
  precioPromocional?: number | null
  fechaExpiracionPromo?: string | null
}

/** Admin-only update of one of the 3 fixed periods; RLS rejects the write for non-admins. */
export async function updateSubscriptionPrice(
  periodoMeses: SubscriptionDurationMonths,
  patch: SubscriptionPricePatch,
): Promise<void> {
  const client = requireClient()
  const update: Record<string, unknown> = {}
  if (patch.precioNormal !== undefined) update.precio_normal = patch.precioNormal
  if (patch.precioPromocional !== undefined) update.precio_promocional = patch.precioPromocional
  if (patch.fechaExpiracionPromo !== undefined) update.fecha_expiracion_promo = patch.fechaExpiracionPromo
  const { error } = await client.from('subscription_prices').update(update).eq('periodo_meses', periodoMeses)
  if (error) throw mapSupabaseError(error)
}

export interface MySubscriptionSummary {
  activatedAt: string | null
  expiresAt: string | null
}

/** Triggers the lazy auto-expiry check, then reads the caller's own subscription dates. */
export async function getMySubscriptionSummary(): Promise<MySubscriptionSummary> {
  const client = requireClient()
  const { error: checkError } = await client.rpc('has_active_subscription')
  if (checkError) throw mapSupabaseError(checkError)

  const userId = await getCurrentEcoUserId()
  const { data, error } = await client
    .from('subscriptions')
    .select('activated_at, expires_at')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw mapSupabaseError(error)
  const row = data as { activated_at: string | null; expires_at: string | null } | null
  return { activatedAt: row?.activated_at ?? null, expiresAt: row?.expires_at ?? null }
}
