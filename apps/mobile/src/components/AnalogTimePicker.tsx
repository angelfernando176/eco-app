import { useRef } from 'react'
import { Keyboard, PanResponder, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native'
import { hourFromAngle, minuteFromAngle } from './AnalogTimePickerLogic'
import { colors, radius, typography } from '../theme'

export type ClockMode = 'hour' | 'minute'
export type SlotAvailability = 'free' | 'taken'
export type HoursAvailability = 'within' | 'outside'

/** Faint (outside business hours) vs. stronger (within business hours) ring base tint. */
const HOURS_OUTSIDE_COLOR = '#F7F7F7'
const HOURS_WITHIN_COLOR = '#D6D6D6'

export interface AnalogTimePickerProps {
  /** 1-12 */
  hour12: number
  /** 0-59 */
  minute: number
  mode: ClockMode
  onHourChange: (hour12: number) => void
  onMinuteChange: (minute: number) => void
  /**
   * Keyed by half-hour segment index (0-23: 0 = 12:00-12:30, 1 = 12:30-1:00,
   * 2 = 1:00-1:30, ...). When provided, draws a 24-segment ring around the
   * clock face and lets the user tap a free (green) segment to pick that slot.
   */
  ringAvailability?: Partial<Record<number, SlotAvailability>>
  onSelectSlot?: (hour12: number, minute: number) => void
  /**
   * Keyed the same way as ringAvailability: a faint/stronger base tint showing which
   * segments fall within the business's opening hours. Only applied where
   * ringAvailability has no free/taken entry for that segment, so it never changes
   * the colors produced by "Buscar disponibilidad".
   */
  hoursAvailability?: Partial<Record<number, HoursAvailability>>
}

const FACE_SIZE = 220
const FACE_RADIUS = FACE_SIZE / 2 - 16
const HOUR_HAND_LENGTH = FACE_RADIUS * 0.55
const MINUTE_HAND_LENGTH = FACE_RADIUS * 0.8

const RING_GAP = 8
const RING_THICKNESS = 16
const RING_OUTER_RADIUS = FACE_RADIUS + RING_GAP + RING_THICKNESS
const RING_SEGMENTS = 24
const RING_SEGMENT_DEGREES = 360 / RING_SEGMENTS
const RING_SEGMENT_WIDTH =
  2 * (RING_OUTER_RADIUS - RING_THICKNESS / 2) * Math.sin((RING_SEGMENT_DEGREES * Math.PI) / 360) * 0.82

const CONTAINER_SIZE = Math.ceil(2 * RING_OUTER_RADIUS) + 4

function angleFromCenter(evt: GestureResponderEvent, center: number): number {
  const { locationX, locationY } = evt.nativeEvent
  const dx = locationX - center
  const dy = locationY - center
  let angle = (Math.atan2(dx, -dy) * 180) / Math.PI
  if (angle < 0) angle += 360
  return angle
}

function distanceFromCenter(evt: GestureResponderEvent, center: number): number {
  const { locationX, locationY } = evt.nativeEvent
  return Math.hypot(locationX - center, locationY - center)
}

function segmentColor(state: SlotAvailability | undefined): string | undefined {
  if (state === 'free') return colors.brand[500]
  if (state === 'taken') return colors.danger[500]
  return undefined
}

function hoursSegmentColor(state: HoursAvailability | undefined): string | undefined {
  if (state === 'within') return HOURS_WITHIN_COLOR
  if (state === 'outside') return HOURS_OUTSIDE_COLOR
  return undefined
}

export function AnalogTimePicker({
  hour12,
  minute,
  mode,
  onHourChange,
  onMinuteChange,
  ringAvailability,
  onSelectSlot,
  hoursAvailability,
}: AnalogTimePickerProps) {
  const hasRing = ringAvailability !== undefined
  const size = hasRing ? CONTAINER_SIZE : FACE_SIZE
  const center = size / 2

  // The PanResponder below is created once (useRef) and its handlers are reused for the
  // lifetime of the component, so they must never close over `mode`/`onHourChange`/
  // `onMinuteChange` directly: that would freeze them at whatever value they had on the
  // very first render (the stale-closure bug that made the minute hand unresponsive).
  const modeRef = useRef(mode)
  modeRef.current = mode
  const onHourChangeRef = useRef(onHourChange)
  onHourChangeRef.current = onHourChange
  const onMinuteChangeRef = useRef(onMinuteChange)
  onMinuteChangeRef.current = onMinuteChange
  const ringAvailabilityRef = useRef(ringAvailability)
  ringAvailabilityRef.current = ringAvailability
  const onSelectSlotRef = useRef(onSelectSlot)
  onSelectSlotRef.current = onSelectSlot
  const hour12Ref = useRef(hour12)
  hour12Ref.current = hour12

  // Pure angle→hour/minute math lives in AnalogTimePickerLogic.ts (node:test covered) so both
  // the face drag and any future caller share one tested implementation instead of duplicating it.
  function applyFaceAngle(angle: number) {
    if (modeRef.current === 'hour') {
      onHourChangeRef.current(hourFromAngle(angle))
    } else {
      onMinuteChangeRef.current(minuteFromAngle(angle))
    }
  }

  function applyRingTap(angle: number) {
    const segment = Math.floor(angle / RING_SEGMENT_DEGREES) % RING_SEGMENTS
    if (ringAvailabilityRef.current?.[segment] !== 'free') return
    let h = Math.floor(segment / 2) % 12
    if (h === 0) h = 12
    const m = (segment % 2) * 30
    onSelectSlotRef.current?.(h, m)
  }

  function handleGrant(evt: GestureResponderEvent) {
    Keyboard.dismiss()
    const distance = distanceFromCenter(evt, center)
    const angle = angleFromCenter(evt, center)
    if (distance <= FACE_RADIUS + RING_GAP / 2) {
      applyFaceAngle(angle)
    } else if (distance <= RING_OUTER_RADIUS) {
      applyRingTap(angle)
    }
  }

  function handleMove(evt: GestureResponderEvent) {
    const distance = distanceFromCenter(evt, center)
    if (distance <= FACE_RADIUS + RING_GAP / 2) {
      applyFaceAngle(angleFromCenter(evt, center))
    }
  }

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: handleGrant,
      onPanResponderMove: handleMove,
    })
  ).current

  const hourAngle = (hour12 % 12) * 30
  const minuteAngle = minute * 6

  const hourMarks = Array.from({ length: 12 }, (_, i) => i + 1)
  const ringSegments = hasRing ? Array.from({ length: RING_SEGMENTS }, (_, i) => i) : []

  return (
    <View style={{ width: size, height: size, alignSelf: 'center' }} {...panResponder.panHandlers}>
      <View
        style={[
          styles.face,
          { width: FACE_SIZE, height: FACE_SIZE, left: center - FACE_SIZE / 2, top: center - FACE_SIZE / 2 },
        ]}
      />

      {hourMarks.map((h) => {
        const angleRad = ((h % 12) * 30 * Math.PI) / 180
        const labelRadius = FACE_RADIUS - 18
        const x = center + labelRadius * Math.sin(angleRad) - 10
        const y = center - labelRadius * Math.cos(angleRad) - 10
        return (
          <View
            key={h}
            style={[styles.hourMark, { left: x, top: y }, mode === 'hour' && hour12 === h ? styles.hourMarkSelected : null]}
          >
            <Text style={[styles.hourMarkText, mode === 'hour' && hour12 === h ? styles.hourMarkTextSelected : null]}>{h}</Text>
          </View>
        )
      })}

      {ringSegments.map((segment) => {
        const bg = segmentColor(ringAvailability?.[segment]) ?? hoursSegmentColor(hoursAvailability?.[segment])
        const angleDeg = segment * RING_SEGMENT_DEGREES
        return (
          <View
            key={segment}
            style={[
              styles.ringPivot,
              {
                width: RING_OUTER_RADIUS * 2,
                height: RING_OUTER_RADIUS * 2,
                left: center - RING_OUTER_RADIUS,
                top: center - RING_OUTER_RADIUS,
                transform: [{ rotate: `${angleDeg}deg` }],
              },
            ]}
          >
            <View
              style={[
                styles.ringSegment,
                {
                  width: RING_SEGMENT_WIDTH,
                  height: RING_THICKNESS,
                  left: RING_OUTER_RADIUS - RING_SEGMENT_WIDTH / 2,
                  backgroundColor: bg ?? colors.gray[100],
                },
              ]}
            />
          </View>
        )
      })}

      <View
        style={[
          styles.handPivotContainer,
          {
            width: HOUR_HAND_LENGTH * 2,
            height: HOUR_HAND_LENGTH * 2,
            left: center - HOUR_HAND_LENGTH,
            top: center - HOUR_HAND_LENGTH,
            transform: [{ rotate: `${hourAngle}deg` }],
          },
        ]}
      >
        <View style={[styles.hand, styles.hourHand, { left: HOUR_HAND_LENGTH - 3, height: HOUR_HAND_LENGTH }]} />
      </View>

      <View
        style={[
          styles.handPivotContainer,
          {
            width: MINUTE_HAND_LENGTH * 2,
            height: MINUTE_HAND_LENGTH * 2,
            left: center - MINUTE_HAND_LENGTH,
            top: center - MINUTE_HAND_LENGTH,
            transform: [{ rotate: `${minuteAngle}deg` }],
          },
        ]}
      >
        <View style={[styles.hand, styles.minuteHand, { left: MINUTE_HAND_LENGTH - 2, height: MINUTE_HAND_LENGTH }]} />
      </View>

      <View style={[styles.centerDot, { left: center - 5, top: center - 5 }]} />
    </View>
  )
}

const styles = StyleSheet.create({
  face: {
    position: 'absolute',
    borderRadius: FACE_SIZE / 2,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.gray[300],
  },
  hourMark: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hourMarkSelected: {
    backgroundColor: colors.brand[600],
  },
  hourMarkText: {
    fontSize: typography.size.xs,
    color: colors.gray[800],
    fontWeight: typography.weight.medium as '500',
  },
  hourMarkTextSelected: {
    color: colors.white,
  },
  ringPivot: {
    position: 'absolute',
  },
  ringSegment: {
    position: 'absolute',
    top: 0,
    borderRadius: radius.full,
  },
  handPivotContainer: {
    position: 'absolute',
  },
  hand: {
    position: 'absolute',
    top: 0,
    borderRadius: radius.full,
  },
  hourHand: {
    width: 6,
    backgroundColor: colors.gray[900],
  },
  minuteHand: {
    width: 4,
    backgroundColor: colors.brand[700],
  },
  centerDot: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: radius.full,
    backgroundColor: colors.brand[700],
  },
})

export const ANALOG_TIME_PICKER_SIZE = FACE_SIZE
export const ANALOG_TIME_PICKER_SIZE_WITH_RING = CONTAINER_SIZE
