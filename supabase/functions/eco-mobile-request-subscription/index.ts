// POST { ownerId, months, fileBase64, mimeType } — self-service subscription request/renewal
// for a mobile account without a Supabase Auth session (same trust model as
// eco-mobile-media-upload: ownerId is validated server-side with the service-role client, never
// trusted from the client beyond that lookup).

import { handleCorsPreflight } from '../_shared/cors.ts'
import { adminClient } from '../_shared/auth.ts'
import { json, HttpError, errorResponse } from '../_shared/http.ts'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const VALID_MONTHS = [1, 6, 12] as const

// Must match the `eco-subscription-evidence` bucket's `allowed_mime_types`/`file_size_limit`
// in migration 0015_subscription_history.sql (150 KB).
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
}
const MAX_FILE_SIZE = 153600

interface RequestInput {
  ownerId: string
  months: 1 | 6 | 12
  fileBase64: string
  mimeType: string
}

function parseInput(body: unknown): RequestInput {
  if (typeof body !== 'object' || body === null) throw new HttpError(400, 'Cuerpo de la solicitud inválido.')
  const { ownerId, months, fileBase64, mimeType } = body as Record<string, unknown>

  if (typeof ownerId !== 'string' || !UUID_RE.test(ownerId)) {
    throw new HttpError(400, 'El identificador del dueño no es válido.')
  }
  if (typeof months !== 'number' || !VALID_MONTHS.includes(months as 1 | 6 | 12)) {
    throw new HttpError(400, 'La duración de la suscripción no es válida.')
  }
  if (typeof fileBase64 !== 'string' || fileBase64.length === 0) {
    throw new HttpError(400, 'El comprobante de pago es obligatorio.')
  }
  if (typeof mimeType !== 'string' || !ALLOWED_MIME_TYPES.includes(mimeType)) {
    throw new HttpError(400, 'El tipo de archivo del comprobante no es válido.')
  }

  return { ownerId, months: months as 1 | 6 | 12, fileBase64, mimeType }
}

function decodeBase64(data: string): Uint8Array {
  let binary: string
  try {
    binary = atob(data)
  } catch {
    throw new HttpError(400, 'El archivo no es válido.')
  }
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/** Maps ECO.request_subscription_mobile's Postgres exceptions into readable Spanish text. */
function mapRequestError(error: unknown): HttpError {
  const message = error instanceof Error ? error.message : String(error)
  if (message.includes('unknown or inactive owner')) return new HttpError(403, 'No se pudo identificar tu cuenta.')
  if (message.includes('duración de suscripción inválida')) return new HttpError(400, 'Seleccioná una duración de suscripción válida.')
  if (message.includes('comprobante de pago es obligatorio')) return new HttpError(400, 'Subí el comprobante de pago.')
  if (message.includes('ya existe una solicitud de suscripción pendiente')) return new HttpError(409, 'Ya tenés una solicitud de suscripción pendiente.')
  return new HttpError(500, 'No se pudo enviar la solicitud.')
}

Deno.serve(async (req) => {
  const preflight = handleCorsPreflight(req)
  if (preflight) return preflight

  try {
    if (req.method !== 'POST') throw new HttpError(405, 'Método no permitido.')

    const input = parseInput(await req.json().catch(() => null))
    const client = adminClient()

    const { data: owner, error: ownerError } = await client
      .from('users')
      .select('id, status')
      .eq('id', input.ownerId)
      .maybeSingle()
    if (ownerError) throw new HttpError(500, 'No se pudo verificar la cuenta.')
    if (!owner || owner.status !== 'active') throw new HttpError(403, 'No se pudo identificar tu cuenta.')

    const bytes = decodeBase64(input.fileBase64)
    if (bytes.length === 0) throw new HttpError(400, 'El archivo está vacío.')
    if (bytes.length > MAX_FILE_SIZE) throw new HttpError(400, 'El comprobante supera el tamaño máximo permitido (150 KB).')

    const path = `${input.ownerId}/${crypto.randomUUID()}.${EXT_BY_MIME[input.mimeType]}`
    const { error: uploadError } = await client.storage
      .from('eco-subscription-evidence')
      .upload(path, bytes, { contentType: input.mimeType })
    if (uploadError) throw new HttpError(500, 'No se pudo subir el comprobante.')

    try {
      const { error: rpcError } = await client.rpc('request_subscription_mobile', {
        p_owner_id: input.ownerId,
        p_months: input.months,
        p_file_path: path,
      })
      if (rpcError) throw rpcError
    } catch (rpcError) {
      const { error: removeError } = await client.storage.from('eco-subscription-evidence').remove([path])
      if (removeError) console.error('No se pudo eliminar el comprobante huérfano de Storage:', removeError)
      throw mapRequestError(rpcError)
    }

    return json(200, { ok: true })
  } catch (error) {
    return errorResponse(error)
  }
})
