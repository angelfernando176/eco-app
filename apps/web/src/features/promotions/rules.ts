/** Single source of truth for promotion text-field limits (used by validation and input maxLength). */
export const PROMOTION_FIELD_LIMITS = {
  description: { min: 1, max: 100 },
} as const

export function validatePromotionDescription(description: string): string | null {
  const { min, max } = PROMOTION_FIELD_LIMITS.description
  const length = description.trim().length
  if (length < min) {
    return 'Ingresá una descripción para la promoción.'
  }
  if (length > max) {
    return `La descripción no puede superar los ${max} caracteres.`
  }
  return null
}

export function validatePromotionRange(
  startDate: string,
  endDate: string,
  startTime: string,
  endTime: string,
): string | null {
  if (!startDate || !endDate || !startTime || !endTime) {
    return 'Completá el rango de fecha y hora de la promoción.'
  }
  const startAt = new Date(`${startDate}T${startTime}:00`)
  const endAt = new Date(`${endDate}T${endTime}:00`)
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
    return 'El rango de fecha/hora de la promoción no es válido.'
  }
  if (startAt >= endAt) {
    return 'La fecha/hora de fin debe ser posterior a la de inicio.'
  }
  return null
}
