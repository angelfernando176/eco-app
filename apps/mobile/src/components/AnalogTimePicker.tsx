import { useRef } from 'react'
import { Keyboard, PanResponder, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native'
import { colors, radius, typography } from '../theme'

export type ClockMode = 'hour' | 'minute'
export type HourAvailability = 'free' | 'taken' | 'unknown'

export interface AnalogTimePickerProps {
  /** 1-12 */
  hour12: number
  /** 0-59 */
  minute: number
  mode: ClockMode
  onHourChange: (hour12: number) => void
  onMinuteChange: (minute: number) => void
  /** Keyed by hour12 (1-12); only rendered when mode === 'hour'. */
  hourAvailability?: Partial<Record<number, HourAvailability>>
}

const SIZE = 220
const CENTER = SIZE / 2
const FACE_RADIUS = SIZE / 2 - 16
const HOUR_HAND_LENGTH = FACE_RADIUS * 0.55
const MINUTE_HAND_LENGTH = FACE_RADIUS * 0.8

function angleFromTouch(evt: GestureResponderEvent): number {
  const { locationX, locationY } = evt.nativeEvent
  const dx = locationX - CENTER
  const dy = locationY - CENTER
  let angle = (Math.atan2(dx, -dy) * 180) / Math.PI
  if (angle < 0) angle += 360
  return angle
}

function availabilityColor(state: HourAvailability | undefined): string | undefined {
  if (state === 'free') return colors.brand[500]
  if (state === 'taken') return colors.danger[500]
  return undefined
}

export function AnalogTimePicker({ hour12, minute, mode, onHourChange, onMinuteChange, hourAvailability }: AnalogTimePickerProps) {
  function applyAngle(evt: GestureResponderEvent) {
    const angle = angleFromTouch(evt)
    if (mode === 'hour') {
      let h = Math.round(angle / 30) % 12
      if (h === 0) h = 12
      onHourChange(h)
    } else {
      const m = (Math.round(angle / 90) % 4) * 15
      onMinuteChange(m)
    }
  }

  function handleTouch(evt: GestureResponderEvent) {
    Keyboard.dismiss()
    applyAngle(evt)
  }

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: handleTouch,
      onPanResponderMove: applyAngle,
    })
  ).current

  const hourAngle = (hour12 % 12) * 30
  const minuteAngle = minute * 6

  const hourMarks = Array.from({ length: 12 }, (_, i) => i + 1)

  return (
    <View style={styles.face} {...panResponder.panHandlers}>
      {hourMarks.map((h) => {
        const angleRad = ((h % 12) * 30 * Math.PI) / 180
        const labelRadius = FACE_RADIUS - 18
        const x = CENTER + labelRadius * Math.sin(angleRad) - 10
        const y = CENTER - labelRadius * Math.cos(angleRad) - 10
        const availability = mode === 'hour' ? hourAvailability?.[h] : undefined
        const bg = availabilityColor(availability)
        return (
          <View
            key={h}
            style={[
              styles.hourMark,
              { left: x, top: y },
              bg ? { backgroundColor: bg } : null,
              mode === 'hour' && hour12 === h ? styles.hourMarkSelected : null,
            ]}
          >
            <Text style={[styles.hourMarkText, bg ? styles.hourMarkTextOnColor : null]}>{h}</Text>
          </View>
        )
      })}

      <View
        style={[
          styles.handPivotContainer,
          {
            width: HOUR_HAND_LENGTH * 2,
            height: HOUR_HAND_LENGTH * 2,
            left: CENTER - HOUR_HAND_LENGTH,
            top: CENTER - HOUR_HAND_LENGTH,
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
            left: CENTER - MINUTE_HAND_LENGTH,
            top: CENTER - MINUTE_HAND_LENGTH,
            transform: [{ rotate: `${minuteAngle}deg` }],
          },
        ]}
      >
        <View style={[styles.hand, styles.minuteHand, { left: MINUTE_HAND_LENGTH - 2, height: MINUTE_HAND_LENGTH }]} />
      </View>

      <View style={styles.centerDot} />
    </View>
  )
}

const styles = StyleSheet.create({
  face: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.gray[300],
    alignSelf: 'center',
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
  hourMarkTextOnColor: {
    color: colors.white,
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
    left: CENTER - 5,
    top: CENTER - 5,
    width: 10,
    height: 10,
    borderRadius: radius.full,
    backgroundColor: colors.brand[700],
  },
})

export const ANALOG_TIME_PICKER_SIZE = SIZE
