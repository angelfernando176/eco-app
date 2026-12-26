import { supabase } from '../lib/supabase'
import { marcarIngresoSincronizado, obtenerIngreso, type Ingreso } from '../db/ingreso'
import { listarCalificacionesPendientes, marcarCalificacionSincronizada } from '../db/calificaciones'
import {
  buildRatingPayload,
  decideSyncActions,
  isPermanentRejection,
  isUnknownOrInactiveUserError,
  mapSyncErrorToSpanish,
  reduceRatingPushError,
  type RatingSyncAttemptResult,
} from './syncLogic'
import { syncNegocioPendiente } from './businessSync'
import { verifyAccount } from './accountAuth'

export interface SyncResult {
  registered: boolean
  ratingsSynced: number
  ratingsPending: number
  error?: string
  businessSync?: { action: string; ok: boolean; error?: string }
}

let inFlight: Promise<SyncResult> | null = null

export type RepairResult = { ok: true; userId: string } | { ok: false; reason: string }

/**
 * The cached `ingreso.remote_user_id` can go stale the same way
 * odd/tasks/citas-fixes-round2.md T7 found for appointments: it is written once
 * (first registration) and never re-checked, so if the server-side row is ever
 * deleted/recreated/deactivated, every later sync keeps failing with 'unknown or
 * inactive mobile user' forever, using the same dead id. Mirrors T7's
 * `tryRepairMobileUserId`, but lives here so every consumer of the cached id
 * (ratings, not just citas) benefits: re-authenticate with the saved
 * email/password to recover the SAME account's current id, or, if this device
 * never created an account (anonymous first-access only), register a fresh one
 * — there is no other identity to recover for an anonymous user.
 *
 * DIAGNOSTIC (T25): the first shipped version of this repair returned only
 * `string | null`, so a repair failure was shown to the user as the exact
 * same unhelpful backend message as before the fix existed — indistinguishable
 * from the repair never running at all. This now reports WHY it failed, so the
 * on-screen error (see sync.ts below) can finally tell us the real cause
 * instead of us having to guess again.
 */
async function repairMobileUserId(ingreso: Ingreso): Promise<RepairResult> {
  if (ingreso.email && ingreso.password) {
    const result = await verifyAccount(ingreso.email, ingreso.password)
    if (!result.ok) {
      return { ok: false, reason: 'la cuenta guardada (correo/clave) no pudo validarse (eco-mobile-verify-account devolvió ok:false)' }
    }
    marcarIngresoSincronizado(ingreso.id, result.userId)
    return { ok: true, userId: result.userId }
  }

  if (!supabase) return { ok: false, reason: 'sin cliente de Supabase configurado' }
  const { data, error } = await supabase.rpc('register_mobile_user', {
    p_first_name: ingreso.nombre,
    p_age_range: ingreso.rangoEdad,
  })
  if (error) {
    return { ok: false, reason: `register_mobile_user falló: ${mapSyncErrorToSpanish(error)}` }
  }
  const newId = data as string
  marcarIngresoSincronizado(ingreso.id, newId)
  return { ok: true, userId: newId }
}

/**
 * Pushes local pending data (ingreso registration + calificaciones) to
 * Supabase. Never throws; safe to call repeatedly and concurrently.
 */
export function syncPending(): Promise<SyncResult> {
  if (!inFlight) {
    inFlight = runSync().finally(() => {
      inFlight = null
    })
  }
  return inFlight
}

async function runSync(): Promise<SyncResult> {
  const ingreso = obtenerIngreso()
  if (!ingreso) {
    return {
      registered: false,
      ratingsSynced: 0,
      ratingsPending: 0,
      error: 'No hay datos de ingreso guardados localmente.',
    }
  }

  if (!supabase) {
    return {
      registered: Boolean(ingreso.remoteUserId),
      ratingsSynced: 0,
      ratingsPending: listarCalificacionesPendientes().length,
      error: 'La app no está configurada para conectarse a Supabase.',
    }
  }

  let remoteUserId = ingreso.remoteUserId
  let registered = Boolean(remoteUserId)
  let registerError: string | undefined

  const preCheck = decideSyncActions({ hasRemoteUserId: registered, pendingCount: 0 })
  if (preCheck.needsRegister) {
    try {
      const { data, error } = await supabase.rpc('register_mobile_user', {
        p_first_name: ingreso.nombre,
        p_age_range: ingreso.rangoEdad,
      })
      if (error) throw error
      remoteUserId = data as string
      marcarIngresoSincronizado(ingreso.id, remoteUserId)
      registered = true
    } catch (err) {
      registerError = mapSyncErrorToSpanish(err)
    }
  }

  const pendientes = listarCalificacionesPendientes()
  const decision = decideSyncActions({ hasRemoteUserId: registered, pendingCount: pendientes.length })

  const businessSync = remoteUserId ? await syncNegocioPendiente(remoteUserId) : undefined

  if (!decision.canPushRatings) {
    return {
      registered,
      ratingsSynced: 0,
      ratingsPending: pendientes.length,
      error: registerError ?? decision.skipReason ?? undefined,
      businessSync,
    }
  }

  let ratingsSynced = 0
  let repairAttempted = false
  // S27: one error per attempted pending rating, in processing order (oldest first). The last
  // entry wins (see reduceRatingPushError) so an old, permanently-stuck rating never masks that
  // the rating the user just submitted — always the newest pending item — synced successfully.
  const attempts: RatingSyncAttemptResult[] = []

  for (const pendiente of pendientes) {
    try {
      const payload = buildRatingPayload(remoteUserId as string, {
        businessId: pendiente.businessId,
        rating: pendiente.rating,
        comentario: pendiente.comentario,
      })
      const { data, error } = await supabase.rpc('submit_rating', payload)
      if (error) throw error
      marcarCalificacionSincronizada(pendiente.id, data as string)
      ratingsSynced += 1
      attempts.push({ ok: true })
    } catch (err) {
      // The cached remote_user_id can be stale (see repairMobileUserId above); try to recover it
      // ONCE per sync run (not once per rating, to avoid hammering verifyAccount/register) and
      // retry this same rating with the repaired id before giving up on it.
      if (isUnknownOrInactiveUserError(err) && !repairAttempted) {
        repairAttempted = true
        const repair = await repairMobileUserId(ingreso)
        if (repair.ok) {
          remoteUserId = repair.userId
          try {
            const retryPayload = buildRatingPayload(repair.userId, {
              businessId: pendiente.businessId,
              rating: pendiente.rating,
              comentario: pendiente.comentario,
            })
            const { data: retryData, error: retryError } = await supabase.rpc('submit_rating', retryPayload)
            if (retryError) throw retryError
            marcarCalificacionSincronizada(pendiente.id, retryData as string)
            ratingsSynced += 1
            attempts.push({ ok: true })
            continue
          } catch (retryErr) {
            // DIAGNOSTIC (T25): show both the original rejection and why the repaired id still
            // failed, instead of just repeating the original message as if nothing was tried.
            const message = `${mapSyncErrorToSpanish(retryErr)} [T16 diag: reparado a ${repair.userId}, también rechazado]`
            attempts.push({ ok: false, errorMessage: message })
            if (!isPermanentRejection(retryErr)) break
            continue
          }
        }
        // DIAGNOSTIC (T25): the repair itself could not even get a candidate id to retry with —
        // surface why, so this is no longer indistinguishable from "the repair never ran".
        const message = `${mapSyncErrorToSpanish(err)} [T16 diag: reparación automática falló — ${repair.reason}]`
        attempts.push({ ok: false, errorMessage: message })
        if (!isPermanentRejection(err)) break
        continue
      }
      attempts.push({ ok: false, errorMessage: mapSyncErrorToSpanish(err) })
      // A server rejection of this one rating must not block the others; a network failure
      // means everything after it would fail too, so stop and retry later.
      if (!isPermanentRejection(err)) break
    }
  }

  return {
    registered,
    ratingsSynced,
    ratingsPending: listarCalificacionesPendientes().length,
    error: registerError ?? reduceRatingPushError(attempts),
    businessSync,
  }
}
