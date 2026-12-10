import type { ID } from './common'

export type SubscriptionStatus = 'active' | 'inactive'

export interface Subscription {
  id: ID
  userId: ID
  status: SubscriptionStatus
  activatedAt: string | null
}

export type SubscriptionHistoryAction = 'activation' | 'deactivation'

/** One row of `subscription_history`: `filePath` is the Storage object path, or null
 * when the action (only possible for a deactivation) was not justified with a file. */
export interface SubscriptionHistoryEntry {
  id: ID
  userId: ID
  action: SubscriptionHistoryAction
  justification: string
  filePath: string | null
  createdAt: string
}
