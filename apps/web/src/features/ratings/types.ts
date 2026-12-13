import type { ID } from '@eco/shared'

export interface Rating {
  id: ID
  businessId: ID
  rating: number
  comment: string
  createdAt: string
}
