/** Single source of truth for user form field limits (used by both validation and input maxLength). */
export const USER_FIELD_LIMITS = {
  firstName: { min: 2, max: 50 },
  lastName: { min: 2, max: 50 },
} as const

/** Must match the subscription_history.justification length check in migration 0015. */
export const SUBSCRIPTION_JUSTIFICATION_MAX_LENGTH = 1000

/** Must match the `eco-subscription-evidence` bucket's `allowed_mime_types` in migration 0015. */
export const SUBSCRIPTION_EVIDENCE_ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const
export const SUBSCRIPTION_EVIDENCE_ACCEPT = '.jpg,.jpeg,.png,.webp,.pdf'

/** Must match the bucket's `file_size_limit` in migration 0015 (150 KB). */
export const SUBSCRIPTION_EVIDENCE_MAX_SIZE_KB = 150
export const SUBSCRIPTION_EVIDENCE_MAX_SIZE_BYTES = SUBSCRIPTION_EVIDENCE_MAX_SIZE_KB * 1024

export const SUBSCRIPTION_EVIDENCE_TOOLTIP = [
  `Tamaño máximo: ${SUBSCRIPTION_EVIDENCE_MAX_SIZE_KB} KB.`,
  'Tipos aceptados: JPEG, PNG, WEBP o PDF.',
]
