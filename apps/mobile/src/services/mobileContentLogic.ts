/**
 * Dependency-free photo/video/skill management logic (mime inference, skill
 * name validation, upload error mapping) so it can be sanity-checked outside
 * of Expo/React Native. Mirrors mobileBusinessLogic.ts.
 */

export { mapSyncErrorToSpanish } from './syncLogic'

// Must match ALLOWED_MIME_TYPES/EXT_BY_MIME in supabase/functions/eco-mobile-media-upload/index.ts.
const EXT_TO_MIME_BY_KIND: Record<'photo' | 'video', Record<string, string>> = {
  photo: {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    gif: 'image/gif',
  },
  video: {
    mp4: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
  },
}

/** Derives the MIME type from a file's extension when the picker result doesn't expose one reliably. */
export function inferMimeType(uriOrFileName: string, kind: 'photo' | 'video'): string | null {
  const match = /\.([a-zA-Z0-9]+)(?:\?.*)?$/.exec(uriOrFileName)
  if (!match) return null
  const ext = match[1].toLowerCase()
  return EXT_TO_MIME_BY_KIND[kind][ext] ?? null
}

/** Mirrors the exact rule enforced server-side in eco.add_mobile_skill (0006). */
export function validateSkillName(name: string): string | null {
  const trimmed = name.trim()
  if (trimmed.length < 1 || trimmed.length > 50) {
    return 'El nombre del skill debe tener entre 1 y 50 caracteres.'
  }
  return null
}

/** Mirrors the exact rule enforced server-side in eco.add_mobile_product (0012). */
export function validateProductName(name: string): string | null {
  const trimmed = name.trim()
  if (trimmed.length < 1 || trimmed.length > 100) {
    return 'El nombre del producto/servicio debe tener entre 1 y 100 caracteres.'
  }
  return null
}

/** Extracts a usable message from an Error, a Postgrest-error-shaped object (`{ message }`), or anything else. */
function extractErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'object' && error !== null && typeof (error as { message?: unknown }).message === 'string') {
    return (error as { message: string }).message
  }
  return String(error)
}

/**
 * Maps an already-extracted error message (edge function `{ error }` body, RPC
 * error, or raw Error) to Spanish. Pure/sync: the caller is responsible for
 * extracting the response body from a FunctionsHttpError before calling this.
 */
/** Shown as a popup (not an inline banner) when the free plan's 1-promotion limit is hit. */
export const PROMOTION_LIMIT_MESSAGE = 'Activa ahora tu suscripción y crea mas promociones para tus productos'

export function mapUploadErrorToSpanish(error: unknown): string {
  const message = extractErrorMessage(error)

  if (message.includes('skill limit exceeded')) {
    return 'Ya alcanzaste el máximo de skills para tu plan.'
  }

  if (message.includes('product limit exceeded')) {
    return 'Ya alcanzaste el máximo de productos/servicios para tu plan.'
  }

  if (message.includes('promotion limit exceeded')) {
    return PROMOTION_LIMIT_MESSAGE
  }

  if (/network|fetch|timeout/i.test(message)) {
    return 'Sin conexión a internet. Intentá nuevamente.'
  }

  // The edge function/RPC already returns its own Spanish message; surface it verbatim.
  return message
}

/**
 * Maps a caught read-only fetch error (Supabase/Postgres) to a generic Spanish
 * message. Unlike mapUploadErrorToSpanish, this never interpolates the
 * underlying error.message into the returned text, since read-only fetches
 * can surface raw Postgres schema details (table/column/constraint names).
 */
export function mapReadErrorToSpanish(context: string, error: unknown): Error {
  const message = extractErrorMessage(error)

  if (/network|fetch|timeout/i.test(message)) {
    return new Error('Sin conexión a internet. Intentá nuevamente.')
  }

  return new Error(`${context}. Intentá nuevamente.`)
}
