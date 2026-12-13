import type { Gender, SubscriptionHistoryAction, SubscriptionHistoryEntry, UserTypeValue } from '@eco/shared'

/** User search fields exposed by the list screen (per-field `ilike` filters). */
export type SearchableField = 'first_name' | 'last_name' | 'age_range' | 'email'

/** Editable user fields (email and type are read-only on edit: email is the Auth identity
 * and type is assigned at sign-up — see rules.ts). */
export interface UserInput {
  firstName: string
  lastName: string
  ageRange: string
  gender: Gender
}

/** Input for creating a web/desktop account: adds the email the invitation is sent to. */
export interface CreateUserInput extends UserInput {
  email: string
}

/** Optional type filter for the list screen (1 = web/escritorio, 2 = móvil). */
export type TypeFilter = UserTypeValue | ''

export interface UserListFilters extends Partial<Record<SearchableField, string>> {
  type?: UserTypeValue
}

/** Whitelisted sortable columns: never pass an arbitrary client-supplied string to `.order()`. */
export type UserSortField = SearchableField | 'type' | 'created_at'
export type SortDirection = 'asc' | 'desc'
export interface UserListSort {
  field: UserSortField
  direction: SortDirection
}

/** Per-row subscription state shown as a badge in the user list (avoids N+1 queries). */
export type SubscriptionBadgeState = 'active' | 'pending' | 'none'

export type { SubscriptionHistoryEntry }

/** Input for `setSubscriptionStatus`: admin-only action (never 'solicitud', which is
 * self-service and has no justification/file from an admin). The file is required for
 * 'activation', optional for 'deactivation' (validated both client-side and by the
 * `set_subscription_status` RPC). */
export interface SubscriptionStatusChangeInput {
  action: Exclude<SubscriptionHistoryAction, 'solicitud'>
  justification: string
  file: File | null
}
