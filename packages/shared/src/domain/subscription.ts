import type { ID } from './common'

export type SubscriptionStatus = 'active' | 'inactive'

export interface Subscription {
  id: ID
  userId: ID
  status: SubscriptionStatus
  activatedAt: string | null
}

export type SubscriptionHistoryAction = 'activation' | 'deactivation' | 'solicitud'

/** One row of `subscription_history`: `filePath` is the Storage object path, or null
 * when the action (only possible for a deactivation) was not justified with a file.
 * `requestedMonths` is set only for a 'solicitud' row (the duration the user chose: 1, 6 or 12). */
export interface SubscriptionHistoryEntry {
  id: ID
  userId: ID
  action: SubscriptionHistoryAction
  justification: string
  filePath: string | null
  requestedMonths: number | null
  createdAt: string
}
