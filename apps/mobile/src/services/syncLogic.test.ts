import { test } from 'node:test'
import assert from 'node:assert/strict'
// @ts-ignore TS5097: node's ESM loader needs the .ts extension to resolve this file directly; tsc forbids it otherwise.
import { RATING_COMMENT_INFO_ALERT, RATING_DAILY_LIMIT_MESSAGE, describeSyncOutcome, hasRecentLocalRating, isUnknownOrInactiveUserError, validateRatingInput } from './syncLogic.ts'

test('validateRatingInput rejects an empty comment', () => {
  const error = validateRatingInput({ businessId: 'biz-1', rating: 5, comentario: '' })
  assert.deepEqual(error, { field: 'comentario', message: 'El comentario es obligatorio.' })
})

test('validateRatingInput rejects a whitespace-only comment', () => {
  const error = validateRatingInput({ businessId: 'biz-1', rating: 5, comentario: '   \n\t  ' })
  assert.deepEqual(error, { field: 'comentario', message: 'El comentario es obligatorio.' })
})

test('validateRatingInput accepts a non-empty comment', () => {
  const error = validateRatingInput({ businessId: 'biz-1', rating: 5, comentario: 'Muy buen servicio' })
  assert.equal(error, null)
})

test('validateRatingInput still rejects a comment over 500 characters', () => {
  const error = validateRatingInput({ businessId: 'biz-1', rating: 5, comentario: 'a'.repeat(501) })
  assert.deepEqual(error, { field: 'comentario', message: 'El comentario debe tener como máximo 500 caracteres.' })
})

test('validateRatingInput still rejects a missing business id', () => {
  const error = validateRatingInput({ businessId: '  ', rating: 5, comentario: 'hola' })
  assert.deepEqual(error, { field: 'businessId', message: 'El negocio es obligatorio.' })
})

test('validateRatingInput still rejects an out-of-range rating', () => {
  const error = validateRatingInput({ businessId: 'biz-1', rating: 0, comentario: 'hola' })
  assert.deepEqual(error, { field: 'rating', message: 'La calificación debe ser un número entre 1 y 5.' })
})

test('info alert mentions the comment is required and warns about account deactivation', () => {
  assert.match(RATING_COMMENT_INFO_ALERT.message, /obligatorio/i)
  assert.match(RATING_COMMENT_INFO_ALERT.message, /ofensivo/i)
  assert.match(RATING_COMMENT_INFO_ALERT.message, /desactivaci[oó]n/i)
  assert.match(RATING_COMMENT_INFO_ALERT.message, /cuenta/i)
})

test('hasRecentLocalRating blocks a second rating for the same business within 24h', () => {
  const now = new Date('2026-01-02T10:00:00.000Z')
  const ratings = [{ businessId: 'biz-1', createdAt: '2026-01-02T08:00:00.000Z' }]
  assert.equal(hasRecentLocalRating(ratings, 'biz-1', now), true)
})

test('hasRecentLocalRating allows a different business', () => {
  const now = new Date('2026-01-02T10:00:00.000Z')
  const ratings = [{ businessId: 'biz-1', createdAt: '2026-01-02T08:00:00.000Z' }]
  assert.equal(hasRecentLocalRating(ratings, 'biz-2', now), false)
})

test('hasRecentLocalRating allows the same business after the 24h window', () => {
  const now = new Date('2026-01-02T10:00:00.000Z')
  const ratings = [{ businessId: 'biz-1', createdAt: '2026-01-01T09:00:00.000Z' }]
  assert.equal(hasRecentLocalRating(ratings, 'biz-1', now), false)
})

test('hasRecentLocalRating with no local ratings allows the rating', () => {
  const now = new Date('2026-01-02T10:00:00.000Z')
  assert.equal(hasRecentLocalRating([], 'biz-1', now), false)
})

test('RATING_DAILY_LIMIT_MESSAGE explains the 24h limit to the user', () => {
  assert.match(RATING_DAILY_LIMIT_MESSAGE, /24 horas/)
})

test('describeSyncOutcome surfaces a server/network error instead of the generic offline message', () => {
  const outcome = describeSyncOutcome({ error: 'No se pudo sincronizar: ya calificaste este negocio', ratingsPending: 1 })
  assert.deepEqual(outcome, {
    kind: 'error',
    message: 'No se pudo sincronizar: ya calificaste este negocio',
  })
})

test('describeSyncOutcome reports success when everything synced with no error', () => {
  const outcome = describeSyncOutcome({ ratingsPending: 0 })
  assert.equal(outcome.kind, 'synced')
})

test('describeSyncOutcome reports offline when pending with no error', () => {
  const outcome = describeSyncOutcome({ ratingsPending: 1 })
  assert.equal(outcome.kind, 'offline')
})

test('isUnknownOrInactiveUserError recognizes the exact backend message', () => {
  assert.equal(isUnknownOrInactiveUserError({ message: 'unknown or inactive mobile user' }), true)
})

test('isUnknownOrInactiveUserError ignores unrelated or partial messages', () => {
  assert.equal(isUnknownOrInactiveUserError({ message: 'only one rating per business is allowed every 24 hours' }), false)
  assert.equal(isUnknownOrInactiveUserError({ message: 'unknown business' }), false)
  assert.equal(isUnknownOrInactiveUserError(new Error('network request failed')), false)
})

test('isUnknownOrInactiveUserError also recognizes the three T25 diagnostic messages (0032)', () => {
  assert.equal(isUnknownOrInactiveUserError({ message: 'diag T16: mobile user id xyz does not exist in ECO.users' }), true)
  assert.equal(isUnknownOrInactiveUserError({ message: 'diag T16: id xyz exists but is not a mobile account (type=1)' }), true)
  assert.equal(isUnknownOrInactiveUserError({ message: 'diag T16: mobile user xyz exists but is not active (status=inactive)' }), true)
})
