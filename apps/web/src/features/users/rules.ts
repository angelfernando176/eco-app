import { isValidEmail } from '../businesses/rules'
import { AGE_RANGES } from './ageRanges'
import { GENDERS } from './genders'
import {
  SUBSCRIPTION_EVIDENCE_ACCEPTED_TYPES,
  SUBSCRIPTION_EVIDENCE_MAX_SIZE_BYTES,
  SUBSCRIPTION_EVIDENCE_MAX_SIZE_KB,
  SUBSCRIPTION_JUSTIFICATION_MAX_LENGTH,
  USER_FIELD_LIMITS,
} from './limits'
import type { CreateUserInput, SubscriptionStatusChangeInput, UserInput } from './types'

export type UserFieldErrors = Partial<Record<keyof UserInput, string>>
export type CreateUserFieldErrors = Partial<Record<keyof CreateUserInput, string>>

function validateLength(value: string, min: number, max: number, label: string, errors: UserFieldErrors, key: keyof UserInput) {
  const length = value.trim().length
  if (length < min || length > max) {
    errors[key] = `${label} debe tener entre ${min} y ${max} caracteres.`
  }
}

export function validateUserInput(input: UserInput): UserFieldErrors {
  const errors: UserFieldErrors = {}
  const limits = USER_FIELD_LIMITS

  validateLength(input.firstName, limits.firstName.min, limits.firstName.max, 'El nombre', errors, 'firstName')
  validateLength(input.lastName, limits.lastName.min, limits.lastName.max, 'El apellido', errors, 'lastName')

  if (!AGE_RANGES.includes(input.ageRange)) {
    errors.ageRange = 'Seleccioná un rango de edad válido.'
  }

  if (!GENDERS.some((g) => g.value === input.gender)) {
    errors.gender = 'Seleccioná un género válido.'
  }

  return errors
}

/** Admins never deactivate their own profile from this screen (keeps at least one active admin session). */
export function canDeactivateUser({ isSelf }: { isSelf: boolean }): boolean {
  return !isSelf
}

export function validateCreateUserInput(input: CreateUserInput): CreateUserFieldErrors {
  const errors: CreateUserFieldErrors = validateUserInput(input)
  if (!isValidEmail(input.email)) {
    errors.email = 'Ingresá un correo válido.'
  }
  return errors
}

export interface SubscriptionStatusChangeFieldErrors {
  justification?: string
  file?: string
}

/** The file is mandatory only when activating; an activation's history row justifies turning
 * the subscription on, so it needs documented evidence (a deactivation does not). */
export function validateSubscriptionStatusChange(input: SubscriptionStatusChangeInput): SubscriptionStatusChangeFieldErrors {
  const errors: SubscriptionStatusChangeFieldErrors = {}

  const justification = input.justification.trim()
  if (justification.length === 0) {
    errors.justification = 'La justificación es obligatoria.'
  } else if (justification.length > SUBSCRIPTION_JUSTIFICATION_MAX_LENGTH) {
    errors.justification = `La justificación debe tener como máximo ${SUBSCRIPTION_JUSTIFICATION_MAX_LENGTH} caracteres.`
  }

  if (input.action === 'activation' && !input.file) {
    errors.file = 'El archivo es obligatorio para activar la suscripción.'
  } else if (input.file) {
    if (!(SUBSCRIPTION_EVIDENCE_ACCEPTED_TYPES as readonly string[]).includes(input.file.type)) {
      errors.file = 'El archivo debe ser una imagen (JPEG, PNG, WEBP) o un PDF.'
    } else if (input.file.size > SUBSCRIPTION_EVIDENCE_MAX_SIZE_BYTES) {
      errors.file = `El archivo supera el tamaño máximo permitido (${SUBSCRIPTION_EVIDENCE_MAX_SIZE_KB} KB).`
    }
  }

  return errors
}
