interface RatingDbError {
  message: string
  code?: string
}

/** Translates the exact DB error strings from `eco.delete_rating` (0018_rating_deletion.sql) to Spanish. */
export function mapRatingError(error: RatingDbError): Error {
  const { message } = error

  if (message.includes('calificación no encontrada')) {
    return new Error('La calificación ya no existe.')
  }

  if (message.includes('no se encontró el perfil del usuario autenticado')) {
    return new Error('No se encontró el perfil del usuario autenticado.')
  }

  if (message.includes('not authorized to delete this rating')) {
    return new Error('No tenés permiso para eliminar esta calificación.')
  }

  if (message.includes('only ratings of 1 to 3 stars can be deleted')) {
    return new Error('Solo se pueden eliminar calificaciones de 1 a 3 estrellas.')
  }

  const quota = message.match(/daily deletion limit reached \(max (\d+) per 24h\)/)
  if (quota) {
    return new Error(`Alcanzaste el límite de ${quota[1]} eliminaciones de calificaciones por día.`)
  }

  return new Error(message)
}
