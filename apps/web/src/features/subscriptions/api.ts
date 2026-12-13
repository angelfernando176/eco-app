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

/** Uploads the receipt then calls the self-service `request_subscription` RPC. */
export async function requestSubscription(months: SubscriptionDurationMonths, file: File): Promise<void> {
  const client = requireClient()
  const userId = await getCurrentEcoUserId()
  const filePath = await uploadPaymentReceipt(client, userId, file)
  const { error } = await client.rpc('request_subscription', { p_months: months, p_file_path: filePath })
  if (error) throw mapSupabaseError(error)
}
