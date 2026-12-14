import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

const NOT_CONFIGURED_MESSAGE = 'La app no está configurada para conectarse a Supabase.'

export type SubscriptionDurationMonths = 1 | 6 | 12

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
  if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE)

  const { data, error } = await supabase
    .from('subscription_prices')
    .select('periodo_meses, precio_normal, precio_promocional, fecha_expiracion_promo')
    .order('periodo_meses', { ascending: true })
  if (error) throw new Error(error.message)

  return (data as SubscriptionPriceRow[]).map((row) => ({
    periodoMeses: row.periodo_meses,
    precioNormal: row.precio_normal,
    precioPromocional: row.precio_promocional,
    fechaExpiracionPromo: row.fecha_expiracion_promo,
  }))
}

export interface MobileSubscriptionSummary {
  status: string
  activatedAt: string | null
  expiresAt: string | null
  renewalPending: boolean
}

export async function getSubscriptionSummary(ownerId: string): Promise<MobileSubscriptionSummary | null> {
  if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE)

  const { data, error } = await supabase.rpc('get_mobile_subscription_summary', { p_owner_id: ownerId })
  if (error) throw new Error(error.message)

  const rows = data as { status: string; activated_at: string | null; expires_at: string | null; renewal_pending: boolean }[]
  const row = rows?.[0]
  if (!row) return null

  return {
    status: row.status,
    activatedAt: row.activated_at,
    expiresAt: row.expires_at,
    renewalPending: row.renewal_pending,
  }
}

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

/** Maps the Postgres error messages raised by ECO.request_subscription_mobile into readable Spanish text. */
function mapRequestSubscriptionError(message: string): string {
  if (message.includes('duración de suscripción inválida')) return 'Seleccioná una duración de suscripción válida.'
  if (message.includes('comprobante de pago es obligatorio')) return 'Subí el comprobante de pago.'
  if (message.includes('ya tiene una suscripción activa')) return 'Ya tenés una suscripción activa.'
  if (message.includes('ya existe una solicitud de suscripción pendiente')) return 'Ya tenés una solicitud de suscripción pendiente.'
  return message
}

export async function requestSubscription(
  ownerId: string,
  months: SubscriptionDurationMonths,
  fileUri: string,
  mimeType: string,
  fileBase64: string
): Promise<void> {
  if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE)

  const { error } = await supabase.functions.invoke('eco-mobile-request-subscription', {
    body: { ownerId, months, fileBase64, mimeType },
  })

  if (error) {
    const extracted = await extractEdgeFunctionError(error)
    throw new Error(mapRequestSubscriptionError(extracted))
  }
}
