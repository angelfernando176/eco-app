/**
 * Dependency-free sync decisions (validation, payload building, error
 * mapping) so they can be sanity-checked outside of Expo/React Native.
 */

export interface RatingInput {
  businessId: string
  rating: number
  comentario: string
}

export interface RatingValidationError {
  field: 'businessId' | 'rating' | 'comentario'
  message: string
}

export function validateRatingInput(input: RatingInput): RatingValidationError | null {
  if (!input.businessId.trim()) {
    return { field: 'businessId', message: 'El negocio es obligatorio.' }
  }
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) {
    return { field: 'rating', message: 'La calificación debe ser un número entre 1 y 5.' }
  }
  if (!input.comentario.trim()) {
    return { field: 'comentario', message: 'El comentario es obligatorio.' }
  }
  if (input.comentario.trim().length > 500) {
    return { field: 'comentario', message: 'El comentario debe tener como máximo 500 caracteres.' }
  }
  return null
}

/** Shown by the info icon next to the "Comentario" label on the rating form. */
export const RATING_COMMENT_INFO_ALERT = {
  title: 'Sobre el comentario',
  message:
    'El comentario es obligatorio para registrar una calificación. Evita el uso de lenguaje ofensivo: hacerlo pone en riesgo la desactivación de tu cuenta.',
}

/** Shown on the rating form when a local recent rating already covers this business. */
export const RATING_DAILY_LIMIT_MESSAGE =
  'Ya calificaste este negocio en las últimas 24 horas. Podrás volver a calificarlo cuando se cumpla ese plazo.'

export interface LocalRatingRecord {
  businessId: string
  createdAt: string
}

/**
 * Client-side convenience check mirroring the server's authoritative rolling 24h limit per
 * (mobile user, business). Local records already belong to a single device user, so only the
 * business needs matching here.
 */
export function hasRecentLocalRating(
  ratings: LocalRatingRecord[],
  businessId: string,
  now: Date,
  windowHours = 24
): boolean {
  const windowMs = windowHours * 60 * 60 * 1000
  return ratings.some(
    (ratingRecord) =>
      ratingRecord.businessId === businessId && now.getTime() - new Date(ratingRecord.createdAt).getTime() < windowMs
  )
}

export interface RatingPayload {
  p_mobile_user_id: string
  p_business_id: string
  p_rating: number
  p_comment: string
}

export function buildRatingPayload(mobileUserId: string, input: RatingInput): RatingPayload {
  return {
    p_mobile_user_id: mobileUserId,
    p_business_id: input.businessId,
    p_rating: input.rating,
    p_comment: input.comentario.trim().slice(0, 500),
  }
}

export interface SyncState {
  hasRemoteUserId: boolean
  pendingCount: number
}

export interface SyncDecision {
  needsRegister: boolean
  canPushRatings: boolean
  skipReason: string | null
}

export function decideSyncActions(state: SyncState): SyncDecision {
  const needsRegister = !state.hasRemoteUserId

  if (state.pendingCount === 0) {
    return { needsRegister, canPushRatings: false, skipReason: null }
  }

  if (!state.hasRemoteUserId) {
    return {
      needsRegister,
      canPushRatings: false,
      skipReason: 'No se pudieron enviar las calificaciones: falta registrar el usuario.',
    }
  }

  return { needsRegister, canPushRatings: true, skipReason: null }
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'object' && error !== null && 'message' in error) {
    return String((error as { message: unknown }).message)
  }
  return String(error)
}

/**
 * True when the server explicitly rejected the request (a Postgres error carries a non-empty
 * `code`, e.g. P0001 for a RAISE EXCEPTION). Retrying will never succeed, so one such item must
 * not block the rest of the queue. Network failures have no code and stay retryable.
 */
export function isPermanentRejection(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) return false
  const code = (error as { code: unknown }).code
  return typeof code === 'string' && code.length > 0 && !/network|fetch|timeout/i.test(errorMessage(error))
}

/**
 * True for the error ECO.submit_rating raises when the cached `ingreso.remote_user_id` no longer
 * matches an active row (deleted/recreated/deactivated on the server) — see
 * supabase/migrations/0017_rating_limits.sql and 0005_mobile.sql. This is the same stale-local-id
 * symptom already fixed for appointments in odd/tasks/citas-fixes-round2.md T7; the sync layer
 * uses this to trigger the same repair-and-retry for ratings.
 *
 * 0032_temp_diagnose_inactive_mobile_user.sql (T25, TEMPORARY) splits the original single message
 * into three ('...does not exist...', '...is not a mobile account...', '...is not active...') to
 * find out WHICH case is actually happening in production; all three still mean "this id is no
 * good, try to repair it", so all three (prefixed `diag T16:`) are matched here too. Revert this
 * check back to the single exact-string match when 0032 itself is reverted.
 */
export function isUnknownOrInactiveUserError(error: unknown): boolean {
  const message = errorMessage(error)
  return message === 'unknown or inactive mobile user' || message.startsWith('diag T16:')
}

export function mapSyncErrorToSpanish(error: unknown): string {
  const message = errorMessage(error)
  if (/network|fetch|timeout/i.test(message)) {
    return 'Sin conexión a internet. Se reintentará más adelante.'
  }
  return `No se pudo sincronizar: ${message}`
}

export interface SyncOutcomeInput {
  error?: string
  ratingsPending: number
}

export interface SyncOutcome {
  kind: 'synced' | 'offline' | 'error'
  message: string
}

/**
 * Decides what the rating form should show after a sync attempt. A non-empty `error` always wins:
 * it carries the mapped server/network message (see mapSyncErrorToSpanish) and must reach the
 * user instead of being overridden by the generic offline/synced copy.
 */
export function describeSyncOutcome(result: SyncOutcomeInput): SyncOutcome {
  if (result.error) {
    return { kind: 'error', message: result.error }
  }
  if (result.ratingsPending === 0) {
    return { kind: 'synced', message: '¡Gracias! Tu calificación fue enviada.' }
  }
  return { kind: 'offline', message: 'Guardamos tu calificación y se enviará cuando haya conexión.' }
}
