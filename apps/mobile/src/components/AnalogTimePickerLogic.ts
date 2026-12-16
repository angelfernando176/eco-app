/**
 * Dependency-free angle→time conversion for AnalogTimePicker, so it can be
 * sanity-checked outside of Expo/React Native. Mirrors mobileContentLogic.ts.
 */

/** Touch angle (0-360, clockwise from 12 o'clock) → hour hand position (1-12). */
export function hourFromAngle(angleDegrees: number): number {
  let h = Math.round(angleDegrees / 30) % 12
  if (h === 0) h = 12
  return h
}

/** Touch angle (0-360, clockwise from 12 o'clock) → minute hand position, snapped to 15-minute steps (0/15/30/45). */
export function minuteFromAngle(angleDegrees: number): number {
  return (Math.round(angleDegrees / 90) % 4) * 15
}
