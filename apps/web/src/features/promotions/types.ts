import type { ID } from '@eco/shared'

export type PromotionStatus = 'active' | 'inactive'

export interface Promotion {
  id: ID
  businessId: ID
  productId: ID
  externalCode: string
  description: string
  imagePath: string | null
  startAt: string
  endAt: string
  status: PromotionStatus
  createdAt: string
}

export interface PromotionInput {
  productId: string
  /** `YYYY-MM-DD`, from a native date input. */
  startDate: string
  endDate: string
  /** `HH:MM`, from a native time input. */
  startTime: string
  endTime: string
  description: string
}
