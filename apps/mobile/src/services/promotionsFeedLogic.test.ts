import { strict as assert } from 'node:assert'
import { test } from 'node:test'
// @ts-ignore TS5097: node's ESM loader needs the .ts extension to resolve this file directly; tsc forbids it otherwise.
import { groupPromotionsForFeed, promotionDescriptionLabel, type PromotionFeedRow } from './promotionsFeedLogic.ts'

const CENTER = { latitude: 0, longitude: 0 }

/** ~0.5km north of CENTER (well under the 1km "nearby" radius). */
const NEARBY = { latitude: 0.0045, longitude: 0 }
/** ~50km north of CENTER (far outside the 1km "nearby" radius). */
const FAR = { latitude: 0.45, longitude: 0 }

function row(overrides: Partial<PromotionFeedRow> & { businessId: string }): PromotionFeedRow {
  return {
    promotionId: `promo-${overrides.businessId}`,
    businessName: overrides.businessId,
    businessLatitude: CENTER.latitude,
    businessLongitude: CENTER.longitude,
    businessSubscribed: false,
    productId: 'product-1',
    productName: 'Producto',
    description: 'Promo',
    imagePath: null,
    startAt: '2026-01-01T00:00:00Z',
    endAt: '2026-01-02T00:00:00Z',
    ...overrides,
  }
}

test('S7: a promotion from a business that is neither subscribed nor nearby must still appear (browse ALL promotions)', () => {
  const groups = groupPromotionsForFeed(
    [row({ businessId: 'far-unsubscribed', businessSubscribed: false, businessLatitude: FAR.latitude, businessLongitude: FAR.longitude })],
    CENTER
  )
  assert.equal(groups.length, 1, 'a far, unsubscribed business promotion must not be dropped from the feed')
  assert.equal(groups[0].businessId, 'far-unsubscribed')
})

test('S8: priority order is nearby+subscribed, then subscribed, then nearby, then everything else, each sorted by distance within its tier', () => {
  const groups = groupPromotionsForFeed(
    [
      row({ businessId: 'far-unsubscribed', businessSubscribed: false, businessLatitude: FAR.latitude, businessLongitude: FAR.longitude }),
      row({ businessId: 'nearby-subscribed', businessSubscribed: true, businessLatitude: NEARBY.latitude, businessLongitude: NEARBY.longitude }),
      row({ businessId: 'far-subscribed', businessSubscribed: true, businessLatitude: FAR.latitude, businessLongitude: FAR.longitude }),
      row({ businessId: 'nearby-unsubscribed', businessSubscribed: false, businessLatitude: NEARBY.latitude, businessLongitude: NEARBY.longitude }),
    ],
    CENTER
  )
  assert.deepEqual(
    groups.map((g) => g.businessId),
    ['nearby-subscribed', 'far-subscribed', 'nearby-unsubscribed', 'far-unsubscribed']
  )
  assert.deepEqual(
    groups.map((g) => g.tier),
    [1, 2, 3, 4]
  )
})

// S35 (odd/tasks/review-fixes-promotions-citas-ratings.md): the backend (0034) now includes
// not-yet-started promotions in the feed; the client must label them as upcoming instead of
// treating them the same as an already-running one.
test('S35: marks a not-yet-started promotion as upcoming', () => {
  const now = new Date('2026-06-01T12:00:00Z')
  const groups = groupPromotionsForFeed([row({ businessId: 'b1', startAt: '2026-06-03T00:00:00Z' })], CENTER, now)
  assert.equal(groups[0].promotions[0].upcoming, true)
})

test('S35: does not mark an already-started promotion as upcoming', () => {
  const now = new Date('2026-06-01T12:00:00Z')
  const groups = groupPromotionsForFeed([row({ businessId: 'b1', startAt: '2026-05-30T00:00:00Z' })], CENTER, now)
  assert.equal(groups[0].promotions[0].upcoming, false)
})

test('S35: promotionDescriptionLabel appends "(próximamente)" for an upcoming promotion', () => {
  assert.equal(
    promotionDescriptionLabel({ description: '2x1 en pan', upcoming: true }),
    '2x1 en pan (próximamente)'
  )
})

test('S35: promotionDescriptionLabel leaves an already-running promotion\'s description unchanged', () => {
  assert.equal(promotionDescriptionLabel({ description: '2x1 en pan', upcoming: false }), '2x1 en pan')
})

test('groups multiple promotions for the same business into one entry, keeping original order', () => {
  const groups = groupPromotionsForFeed(
    [
      row({ businessId: 'b1', promotionId: 'p1', businessSubscribed: true }),
      row({ businessId: 'b1', promotionId: 'p2', businessSubscribed: true }),
    ],
    CENTER
  )
  assert.equal(groups.length, 1)
  assert.deepEqual(
    groups[0].promotions.map((p) => p.promotionId),
    ['p1', 'p2']
  )
})
