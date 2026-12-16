import { test } from 'node:test'
import assert from 'node:assert/strict'
// @ts-ignore TS5097: node's ESM loader needs the .ts extension to resolve this file directly; tsc forbids it otherwise.
import { hourFromAngle, minuteFromAngle } from './AnalogTimePickerLogic.ts'

test('hourFromAngle: 0 degrees (12 o\'clock) is hour 12', () => {
  assert.equal(hourFromAngle(0), 12)
})

test('hourFromAngle: 90 degrees (3 o\'clock) is hour 3', () => {
  assert.equal(hourFromAngle(90), 3)
})

test('hourFromAngle: 270 degrees (9 o\'clock) is hour 9', () => {
  assert.equal(hourFromAngle(270), 9)
})

test('hourFromAngle: snaps to the nearest hour mark', () => {
  assert.equal(hourFromAngle(40), 1)
  assert.equal(hourFromAngle(80), 3)
})

test('minuteFromAngle: 0 degrees is minute 0', () => {
  assert.equal(minuteFromAngle(0), 0)
})

test('minuteFromAngle: 90 degrees is minute 15', () => {
  assert.equal(minuteFromAngle(90), 15)
})

test('minuteFromAngle: 180 degrees is minute 30', () => {
  assert.equal(minuteFromAngle(180), 30)
})

test('minuteFromAngle: 270 degrees is minute 45', () => {
  assert.equal(minuteFromAngle(270), 45)
})

test('minuteFromAngle: wraps back to 0 near 360 degrees', () => {
  assert.equal(minuteFromAngle(350), 0)
})
