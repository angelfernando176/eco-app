import { FunctionsHttpError } from '@supabase/supabase-js'
import type { Subscription, User, UserTypeValue } from '@eco/shared'
import { supabase } from '../../lib/supabase'
import type {
  CreateUserInput,
  SearchableField,
  SubscriptionBadgeState,
  SubscriptionHistoryEntry,
  SubscriptionStatusChangeInput,
  UserInput,
  UserListFilters,
  UserListSort,
  UserSortField,
} from './types'

const SUBSCRIPTION_EVIDENCE_BUCKET = 'eco-subscription-evidence'
/** The signed URL only needs to live long enough for the admin to open "ver archivo". */
const SUBSCRIPTION_EVIDENCE_SIGNED_URL_TTL_SECONDS = 60

const SEARCHABLE_FIELDS: SearchableField[] = ['first_name', 'last_name', 'age_range', 'email']

/** Explicit whitelist: a sort column never flows from the client straight into `.order()`. */
const SORTABLE_FIELDS: UserSortField[] = [...SEARCHABLE_FIELDS, 'type', 'created_at']

function isSortableField(field: string): field is UserSortField {
  return (SORTABLE_FIELDS as string[]).includes(field)
}

interface UserRow {
  id: string
  first_name: string
  last_name: string
  age_range: string
  gender: 1 | 2 | 3 | null
  email: string
  type: UserTypeValue
  status: 'active' | 'inactive'
  created_at: string
}

interface SubscriptionRow {
  id: string
  user_id: string
  status: 'active' | 'inactive'
  activated_at: string | null
}

interface SubscriptionStateRow {
  user_id: string
  status: 'active' | 'inactive' | 'pending'
}

function requireClient() {
  if (!supabase) throw new Error('Supabase no está configurado.')
  return supabase
}

/** Strips PostgREST `ilike` wildcard/separator characters from user-provided filter text. */
function sanitizeFilterValue(value: string): string {
  return value.replace(/[%,]/g, '')
}

function mapSupabaseError(error: { message: string }): Error {
  return new Error(error.message)
}

function mapUserRow(row: UserRow): User {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    ageRange: row.age_range,
    gender: row.gender,
    email: row.email,
    type: row.type,
    status: row.status,
    createdAt: row.created_at,
  }
}

function mapSubscriptionRow(row: SubscriptionRow): Subscription {
  return { id: row.id, userId: row.user_id, status: row.status, activatedAt: row.activated_at }
}

interface SubscriptionHistoryRow {
  id: string
  user_id: string
  action: 'activation' | 'deactivation' | 'solicitud'
  justification: string
  file_path: string | null
  requested_months: number | null
  created_at: string
}

function mapSubscriptionHistoryRow(row: SubscriptionHistoryRow): SubscriptionHistoryEntry {
  return {
    id: row.id,
    userId: row.user_id,
    action: row.action,
    justification: row.justification,
    filePath: row.file_path,
    requestedMonths: row.requested_months,
    createdAt: row.created_at,
  }
}

export interface ListUsersParams {
  page: number
  pageSize: number
  filters?: UserListFilters
  sort?: UserListSort
}

export interface UserListRow {
  user: User
  subscriptionState: SubscriptionBadgeState
}

export interface ListUsersResult {
  rows: UserListRow[]
  total: number
}

/** Admin-only: lists active users with per-field filters, paginated, newest first. */
export async function listUsers({ page, pageSize, filters, sort }: ListUsersParams): Promise<ListUsersResult> {
  const client = requireClient()
  const from = page * pageSize
  const to = from + pageSize - 1

  const sortField = sort && isSortableField(sort.field) ? sort.field : 'created_at'
  const sortAscending = sort?.direction === 'asc'

  let query = client
    .from('users')
    .select('id, first_name, last_name, age_range, gender, email, type, status, created_at', { count: 'exact' })
    .eq('status', 'active')
    .order(sortField, { ascending: sortAscending })
    .range(from, to)

  if (filters?.type) query = query.eq('type', filters.type)

  if (filters) {
    for (const field of SEARCHABLE_FIELDS) {
      const raw = filters[field]
      if (!raw) continue
      const sanitized = sanitizeFilterValue(raw)
      if (sanitized) query = query.ilike(field, `%${sanitized}%`)
    }
  }

  const { data, error, count } = await query
  if (error) throw mapSupabaseError(error)
  const users = (data ?? []).map((row) => mapUserRow(row as UserRow))

  const subscriptionByUserId = await loadSubscriptionStates(users.map((u) => u.id))
  const rows: UserListRow[] = users.map((user) => ({
    user,
    subscriptionState: subscriptionByUserId.get(user.id) ?? 'none',
  }))

  return { rows, total: count ?? 0 }
}

/** Loads subscription state for a page of user ids in a single query (avoids N+1). */
async function loadSubscriptionStates(userIds: string[]): Promise<Map<string, SubscriptionBadgeState>> {
  const result = new Map<string, SubscriptionBadgeState>()
  if (userIds.length === 0) return result

  const client = requireClient()
  const { data, error } = await client
    .from('subscriptions')
    .select('user_id, status')
    .in('user_id', userIds)
    .in('status', ['active', 'pending'])
  if (error) throw mapSupabaseError(error)

  for (const row of (data ?? []) as SubscriptionStateRow[]) {
    result.set(row.user_id, row.status === 'active' ? 'active' : 'pending')
  }
  return result
}

export interface UserWithSubscription {
  user: User
  subscription: Subscription | null
}

export async function getUser(id: string): Promise<UserWithSubscription> {
  const client = requireClient()
  const { data, error } = await client
    .from('users')
    .select('id, first_name, last_name, age_range, gender, email, type, status, created_at')
    .eq('id', id)
    .single()
  if (error) throw mapSupabaseError(error)

  const subscription = await getSubscription(id)
  return { user: mapUserRow(data as UserRow), subscription }
}

/** Email and type are read-only on edit: email is the Supabase Auth identity (changing it
 * requires re-confirmation via Auth, not this screen) and type is assigned at sign-up. */
export async function updateUser(id: string, input: UserInput): Promise<User> {
  const client = requireClient()
  const { data, error } = await client
    .from('users')
    .update({ first_name: input.firstName, last_name: input.lastName, age_range: input.ageRange, gender: input.gender })
    .eq('id', id)
    .select('id, first_name, last_name, age_range, gender, email, type, status, created_at')
    .single()
  if (error) throw mapSupabaseError(error)
  return mapUserRow(data as UserRow)
}

/** Soft delete: the inactive row stays in the database but never appears in the active list. */
export async function deactivateUser(id: string): Promise<void> {
  const client = requireClient()
  const { error } = await client.from('users').update({ status: 'inactive' }).eq('id', id)
  if (error) throw mapSupabaseError(error)
}

export async function getSubscription(userId: string): Promise<Subscription | null> {
  const client = requireClient()
  const { data, error } = await client.from('subscriptions').select('*').eq('user_id', userId).maybeSingle()
  if (error) throw mapSupabaseError(error)
  return data ? mapSubscriptionRow(data as SubscriptionRow) : null
}

/** Extracts a lowercase file extension from a name, or undefined if it has none (e.g. "logo" → undefined). */
function fileExtension(fileName: string): string | undefined {
  const dotIndex = fileName.lastIndexOf('.')
  if (dotIndex <= 0 || dotIndex === fileName.length - 1) return undefined
  return fileName.slice(dotIndex + 1).toLowerCase()
}

/** Uploads the justification file to the private evidence bucket, under a per-user folder
 * (RLS on storage.objects only allows admins to read/write this bucket). */
async function uploadSubscriptionEvidence(client: ReturnType<typeof requireClient>, userId: string, file: File): Promise<string> {
  const extension = fileExtension(file.name)
  const path = `${userId}/${crypto.randomUUID()}${extension ? `.${extension}` : ''}`
  const { error } = await client.storage.from(SUBSCRIPTION_EVIDENCE_BUCKET).upload(path, file, { contentType: file.type })
  if (error) throw mapSupabaseError(error)
  return path
}

/** Single-step activation/deactivation: uploads the justification file (if any), then runs the
 * `set_subscription_status` RPC, which inserts the history row and updates `subscriptions`
 * atomically (and enforces the same rules the UI already checked: admin-only, justification
 * required, file required only for activation, no-op transitions rejected). */
export async function setSubscriptionStatus(userId: string, input: SubscriptionStatusChangeInput): Promise<Subscription> {
  const client = requireClient()
  const filePath = input.file ? await uploadSubscriptionEvidence(client, userId, input.file) : null

  const { data, error } = await client.rpc('set_subscription_status', {
    p_user_id: userId,
    p_action: input.action,
    p_justification: input.justification,
    p_file_path: filePath,
  })
  if (error) throw mapSupabaseError(error)
  return mapSubscriptionRow(data as SubscriptionRow)
}

/** Admin-only (RLS): the full activation/deactivation history for a user, newest first. */
export async function listSubscriptionHistory(userId: string): Promise<SubscriptionHistoryEntry[]> {
  const client = requireClient()
  const { data, error } = await client
    .from('subscription_history')
    .select('id, user_id, action, justification, file_path, requested_months, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
  if (error) throw mapSupabaseError(error)
  return (data ?? []).map((row) => mapSubscriptionHistoryRow(row as SubscriptionHistoryRow))
}

/** Admin-only (RLS): a short-lived URL to open one "ver archivo" evidence file. */
export async function getSubscriptionEvidenceUrl(filePath: string): Promise<string> {
  const client = requireClient()
  const { data, error } = await client.storage
    .from(SUBSCRIPTION_EVIDENCE_BUCKET)
    .createSignedUrl(filePath, SUBSCRIPTION_EVIDENCE_SIGNED_URL_TTL_SECONDS)
  if (error) throw mapSupabaseError(error)
  return data.signedUrl
}

/** Error from an Edge Function call, with the HTTP status when available (e.g. for 409 field errors). */
export class WebFunctionError extends Error {
  readonly status?: number

  constructor(message: string, status?: number) {
    super(message)
    this.status = status
  }
}

async function mapFunctionError(error: unknown, fallback: string): Promise<WebFunctionError> {
  if (error instanceof FunctionsHttpError) {
    const response = error.context as Response | undefined
    const status = response?.status
    let serverMessage: string | undefined
    try {
      const body = await response?.json()
      serverMessage = typeof body?.error === 'string' ? body.error : undefined
    } catch {
      serverMessage = undefined
    }
    if (status === 401) return new WebFunctionError('No tenés una sesión válida. Iniciá sesión nuevamente.', status)
    if (status === 403) return new WebFunctionError('No tenés permisos de administrador para esta acción.', status)
    if (status === 409) return new WebFunctionError(serverMessage ?? 'Ya existe una cuenta con ese correo electrónico.', status)
    return new WebFunctionError(serverMessage ?? fallback, status)
  }
  return new WebFunctionError('No se pudo contactar el servidor.')
}

export interface CreateWebUserResult {
  created: boolean
  userId: string
  emailSent: boolean
  emailError?: string
}

/** Admin-only: creates a web/desktop Auth account (type=1) and sends the invitation email. */
export async function createWebUser(input: CreateUserInput): Promise<CreateWebUserResult> {
  const client = requireClient()
  const { data, error } = await client.functions.invoke('eco-admin-create-user', { body: input })
  if (error) throw await mapFunctionError(error, 'No se pudo crear el usuario.')
  return data as CreateWebUserResult
}

export interface NotifySubscriptionResult {
  sent: boolean
  error?: string
}

/** Sends the "subscription activated" email. Never throws for provider failure: by the time
 * this runs the subscription is already active in the database, so the caller should show an
 * honest partial-success message instead of treating this as a failed activation. */
export async function notifySubscriptionActivated(userId: string): Promise<NotifySubscriptionResult> {
  const client = requireClient()
  const { data, error } = await client.functions.invoke('eco-notify-subscription', { body: { userId } })
  if (error) {
    const mapped = await mapFunctionError(error, 'No se pudo enviar el correo de aviso.')
    return { sent: false, error: mapped.message }
  }
  return data as NotifySubscriptionResult
}
