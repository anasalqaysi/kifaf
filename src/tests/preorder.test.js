import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeLeadTimeHours,
  getOrderMaxLeadHours,
  hasMixedPreorderAndInstant,
  getMinPreorderDate,
  toDatetimeLocalValue,
  formatLeadTimeBadge,
  validatePreorderTime,
  buildPreorderDayOptions,
  buildPreorderTimeSlots,
} from '../utils/preorder.js'

test('normalizeLeadTimeHours clamps invalid and negative values to zero', () => {
  assert.equal(normalizeLeadTimeHours(0), 0)
  assert.equal(normalizeLeadTimeHours(-5), 0)
  assert.equal(normalizeLeadTimeHours('4'), 4)
  assert.equal(normalizeLeadTimeHours('abc'), 0)
  assert.equal(normalizeLeadTimeHours(3.6), 4)
})

test('getOrderMaxLeadHours and hasMixedPreorderAndInstant evaluate cart combinations accurately', () => {
  const coffee = { p: { id: 'c1', leadTimeHours: 0 } }
  const tiramisu = { p: { id: 's1', leadTimeHours: 4 } }
  const box = { p: { id: 's2', leadTimeHours: 12 } }

  assert.equal(getOrderMaxLeadHours([coffee]), 0)
  assert.equal(hasMixedPreorderAndInstant([coffee]), false)

  assert.equal(getOrderMaxLeadHours([coffee, tiramisu]), 4)
  assert.equal(hasMixedPreorderAndInstant([coffee, tiramisu]), true)

  assert.equal(getOrderMaxLeadHours([tiramisu, box]), 12)
  assert.equal(hasMixedPreorderAndInstant([tiramisu, box]), false)
})

test('getMinPreorderDate rounds up to the next 15-minute slot after lead time', () => {
  const now = new Date('2026-12-31T10:07:00').getTime()
  const minDate = getMinPreorderDate(4, now)
  assert.equal(toDatetimeLocalValue(minDate), '2026-12-31T14:15')
})

test('formatLeadTimeBadge formats Arabic labels cleanly', () => {
  assert.equal(formatLeadTimeBadge(0), '')
  assert.equal(formatLeadTimeBadge(1), 'طلب مسبق · قبل ساعة')
  assert.equal(formatLeadTimeBadge(2), 'طلب مسبق · قبل ساعتين')
  assert.equal(formatLeadTimeBadge(4), 'طلب مسبق · قبل 4 ساعات')
  assert.equal(formatLeadTimeBadge(12), 'طلب مسبق · قبل 12 ساعة')
})

test('validatePreorderTime enforces lead time with 5-minute grace window', () => {
  const now = new Date('2026-12-31T10:00:00Z').getTime()

  // Instant order needs no scheduled time
  assert.deepEqual(validatePreorderTime('', 0, now), { valid: true, iso: null })

  // Missing time for pre-order rejects
  assert.equal(validatePreorderTime('', 4, now).valid, false)

  // Too soon (2 hours ahead when 4 required) rejects
  assert.equal(validatePreorderTime('2026-12-31T12:00:00Z', 4, now).valid, false)

  // Within 5-minute grace window (3h57m) passes
  assert.equal(validatePreorderTime('2026-12-31T13:57:00Z', 4, now).valid, true)

  // Valid future time (4h30m) passes and returns ISO string
  const ok = validatePreorderTime('2026-12-31T14:30:00Z', 4, now)
  assert.equal(ok.valid, true)
  assert.equal(ok.iso, '2026-12-31T14:30:00.000Z')
})

test('buildPreorderDayOptions and buildPreorderTimeSlots respect lead time and skip past days', () => {
  const now = new Date('2026-12-31T10:10:00').getTime()
  const days = buildPreorderDayOptions(4, now, 5)
  assert.equal(days.length, 5)
  assert.equal(days[0].key, '2026-12-31')
  assert.equal(days[0].label, 'اليوم')
  assert.equal(days[1].label, 'غداً')

  const todaySlots = buildPreorderTimeSlots(days[0].key, 4, now)
  assert.ok(todaySlots.length > 0)
  assert.equal(todaySlots[0].value, '2026-12-31T14:30')

  // Late at night (22:00 + 4h crosses midnight) -> earliest day moves to tomorrow
  const late = new Date('2026-12-31T22:00:00').getTime()
  const lateDays = buildPreorderDayOptions(4, late, 3)
  assert.equal(lateDays[0].key, '2027-01-01')
  assert.equal(lateDays[0].label, 'غداً')

  // Large lead time (> 7 days) landing at 23:45 still returns days whose first day has valid slots
  const lateNightStart = new Date('2026-12-31T15:45:00').getTime()
  const farDays = buildPreorderDayOptions(200, lateNightStart, 5)
  assert.equal(farDays.length, 5)
  assert.ok(buildPreorderTimeSlots(farDays[0].key, 200, lateNightStart).length > 0)
})
