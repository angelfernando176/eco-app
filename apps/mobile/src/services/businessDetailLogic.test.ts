import { test } from 'node:test'
import assert from 'node:assert/strict'
// @ts-ignore TS5097: node's ESM loader needs the .ts extension to resolve this file directly; tsc forbids it otherwise.
import { ratingSummaryLabel } from './businessDetailLogic.ts'

// S29 (odd/tasks/review-fixes-promotions-citas-ratings.md): verbatim user request — "La
// calificación del negocio es 4,4. Existen 9 calificaciones" instead of the previous
// "4,4 de 5 estrellas · 9 calificaciones".
test('ratingSummaryLabel formats the average with a comma and the plural noun', () => {
  const label = ratingSummaryLabel({ average: 4.4, total: 9 })
  assert.equal(label, 'La calificación del negocio es 4,4. Existen 9 calificaciones')
})

test('ratingSummaryLabel uses the singular noun for exactly one rating', () => {
  const label = ratingSummaryLabel({ average: 5, total: 1 })
  assert.equal(label, 'La calificación del negocio es 5,0. Existen 1 calificación')
})

test('ratingSummaryLabel reports zero ratings without crashing', () => {
  const label = ratingSummaryLabel({ average: 0, total: 0 })
  assert.equal(label, 'La calificación del negocio es 0,0. Existen 0 calificaciones')
})
