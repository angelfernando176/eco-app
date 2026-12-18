import { useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native'
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker'
import { AnalogTimePicker, type ClockMode, type HoursAvailability, type SlotAvailability } from '../../components/AnalogTimePicker'
import { Banner } from '../../components/Banner'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { Chip } from '../../components/Chip'
import { TextField } from '../../components/TextField'
import { obtenerIngreso, marcarIngresoSincronizado } from '../../db/ingreso'
import { verifyAccount } from '../../services/accountAuth'
import { scheduleAppointmentReminder } from '../../services/appointmentNotifications'
import { listBusinessHours, type BusinessHoursEntry, type DayType } from '../../services/mobileConfigApi'
import {
  acceptAppointmentChange,
  deleteAppointment,
  getAppointmentAvailability,
  listMyAppointments,
  requestAppointment,
  type MyAppointment,
} from '../../services/mobileAppointmentsApi'
import { colors, radius, spacing, typography } from '../../theme'

export interface CitasTabProps {
  businessId: string
  businessName: string
  mobileUserId: string | null
}

const DESCRIPTION_MAX_LENGTH = 100

type Meridiem = 'AM' | 'PM'

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

function toDateIso(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

function formatDateDisplay(date: Date): string {
  return `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}/${date.getFullYear()}`
}

function to24Hour(hour12: number, meridiem: Meridiem): number {
  if (meridiem === 'AM') return hour12 === 12 ? 0 : hour12
  return hour12 === 12 ? 12 : hour12 + 12
}

function slotStartMinutes(slotStart: string): number {
  const hour = Number(slotStart.slice(0, 2))
  const minute = Number(slotStart.slice(3, 5))
  return hour * 60 + minute
}

/**
 * Maps minutes-since-midnight to this screen's 24-segment ring index (0-23: half-hour
 * steps within a single 12-hour half, matching AnalogTimePicker's ringAvailability/
 * hoursAvailability keys), or null when totalMinutes falls in the other meridiem.
 */
function segmentForMinutes(totalMinutes: number, meridiem: Meridiem): number | null {
  const hour24 = Math.floor(totalMinutes / 60) % 24
  const half = totalMinutes % 60 >= 30 ? 1 : 0
  const isPm = hour24 >= 12
  if ((meridiem === 'PM') !== isPm) return null

  let hour12 = hour24 % 12
  if (hour12 === 0) hour12 = 12
  return (hour12 % 12) * 2 + half
}

function dayTypeForDate(date: Date): DayType {
  const day = date.getDay() // 0 = Sunday ... 6 = Saturday
  if (day === 0) return 'sunday'
  if (day === 6) return 'saturday'
  return 'weekday'
}

/**
 * Builds a 24-segment (half-hour) ring availability map for the given meridiem.
 * A backend slot wider than 30 minutes (business appointment_duration_minutes
 * 60/90/120) marks every half-hour segment it spans, not just its start.
 */
function buildRingAvailability(
  slots: ReadonlyArray<{ slotStart: string; operatorCount: number; takenCount: number }>,
  meridiem: Meridiem
): Partial<Record<number, SlotAvailability>> {
  const result: Partial<Record<number, SlotAvailability>> = {}
  if (slots.length === 0) return result

  const sorted = [...slots].sort((a, b) => slotStartMinutes(a.slotStart) - slotStartMinutes(b.slotStart))
  const gaps = sorted.slice(1).map((slot, i) => slotStartMinutes(slot.slotStart) - slotStartMinutes(sorted[i].slotStart))
  const duration = gaps.length > 0 ? Math.min(...gaps) : 30

  for (const slot of sorted) {
    const free = slot.takenCount < slot.operatorCount
    const startMinutes = slotStartMinutes(slot.slotStart)
    for (let offset = 0; offset < duration; offset += 30) {
      const segment = segmentForMinutes(startMinutes + offset, meridiem)
      if (segment === null) continue

      const current = result[segment]
      if (free) {
        result[segment] = 'free'
      } else if (current !== 'free') {
        result[segment] = 'taken'
      }
    }
  }
  return result
}

/**
 * Builds the 24-segment ring's business-hours base tint for the given meridiem: 'within'
 * for every half-hour segment inside [startTime, endTime), 'outside' for the rest. With
 * no hours configured for this day, every segment of that meridiem is 'outside'.
 */
function buildHoursAvailability(
  hours: Pick<BusinessHoursEntry, 'startTime' | 'endTime'> | undefined,
  meridiem: Meridiem
): Partial<Record<number, HoursAvailability>> {
  const result: Partial<Record<number, HoursAvailability>> = {}
  const startMinutes = hours?.startTime ? slotStartMinutes(hours.startTime) : null
  const endMinutes = hours?.endTime ? slotStartMinutes(hours.endTime) : null

  for (let totalMinutes = 0; totalMinutes < 24 * 60; totalMinutes += 30) {
    const segment = segmentForMinutes(totalMinutes, meridiem)
    if (segment === null) continue
    const within = startMinutes !== null && endMinutes !== null && totalMinutes >= startMinutes && totalMinutes < endMinutes
    result[segment] = within ? 'within' : 'outside'
  }
  return result
}

function statusBackground(status: MyAppointment['status']): string {
  return status === 'confirmed' ? colors.success.bg : colors.danger[50]
}

function statusBorder(status: MyAppointment['status']): string {
  return status === 'confirmed' ? colors.success.border : colors.danger[200]
}

export function CitasTab({ businessId, businessName, mobileUserId }: CitasTabProps) {
  if (!mobileUserId) {
    return (
      <View style={styles.container}>
        <Banner
          variant="info"
          message="Para pedir o revisar citas primero necesitamos tus datos de ingreso (nombre y rango de edad)."
        />
      </View>
    )
  }

  return <CitasTabContent businessId={businessId} businessName={businessName} mobileUserId={mobileUserId} />
}

interface CitasTabContentProps {
  businessId: string
  businessName: string
  mobileUserId: string
}

function CitasTabContent({ businessId, businessName, mobileUserId }: CitasTabContentProps) {
  // Local working copy of the mobile user id: a session repaired mid-screen (see
  // tryRepairMobileUserId) updates this without needing the parent screen to re-render.
  const [userId, setUserId] = useState(mobileUserId)

  const [businessHours, setBusinessHours] = useState<BusinessHoursEntry[]>([])
  const [timeFieldFocused, setTimeFieldFocused] = useState(false)

  const [date, setDate] = useState(() => new Date())
  const [showDatePicker, setShowDatePicker] = useState(false)
  const [hour12, setHour12] = useState(9)
  const [minute, setMinute] = useState(0)
  const [meridiem, setMeridiem] = useState<Meridiem>('AM')
  const [clockMode, setClockMode] = useState<ClockMode>('hour')
  const [hourText, setHourText] = useState('9')
  const [minuteText, setMinuteText] = useState('00')

  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [noAvailability, setNoAvailability] = useState(false)
  const [ringAvailability, setRingAvailability] = useState<Partial<Record<number, SlotAvailability>>>({})

  const [description, setDescription] = useState('')
  const [requesting, setRequesting] = useState(false)
  const [requestError, setRequestError] = useState<string | null>(null)

  const [myAppointments, setMyAppointments] = useState<MyAppointment[]>([])
  const [loadingList, setLoadingList] = useState(true)
  const [listError, setListError] = useState<string | null>(null)

  const scrollRef = useRef<ScrollView>(null)
  const [descriptionY, setDescriptionY] = useState(0)

  function handleDescriptionLayout(event: LayoutChangeEvent) {
    setDescriptionY(event.nativeEvent.layout.y)
  }

  function handleDescriptionFocus() {
    scrollRef.current?.scrollTo({ y: Math.max(descriptionY - spacing[4], 0), animated: true })
  }

  async function loadMyAppointments() {
    setLoadingList(true)
    setListError(null)
    try {
      const found = await listMyAppointments(userId)
      setMyAppointments(found)
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'No se pudieron cargar tus citas.')
    } finally {
      setLoadingList(false)
    }
  }

  useEffect(() => {
    void loadMyAppointments()
  }, [userId])

  useEffect(() => {
    // Secondary visual aid (ring hours shading) only: if it fails to load, the ring
    // just falls back to its neutral default color for every segment, same as today.
    listBusinessHours(businessId)
      .then(setBusinessHours)
      .catch(() => undefined)
  }, [businessId])

  const hoursForSelectedDate = businessHours.find((h) => h.dayType === dayTypeForDate(date))
  const hoursAvailability = useMemo(
    () => buildHoursAvailability(hoursForSelectedDate, meridiem),
    [hoursForSelectedDate, meridiem]
  )

  /**
   * A stale `remote_user_id` cached locally (e.g. from before the
   * eco-mobile-verify-account id-resolution fix) makes the backend reject it as
   * "unknown or inactive user". Re-authenticates with the credentials already saved
   * on first access and repairs the local cache, so the user never needs to find a
   * manual "log out and back in" option. Returns the corrected id, or null when it
   * cannot repair (no saved credentials, or the account truly isn't valid anymore).
   */
  async function tryRepairMobileUserId(): Promise<string | null> {
    const ingreso = obtenerIngreso()
    if (!ingreso?.email || !ingreso.password) return null
    const result = await verifyAccount(ingreso.email, ingreso.password)
    if (!result.ok) return null
    marcarIngresoSincronizado(ingreso.id, result.userId)
    return result.userId
  }

  function handleHourTextChange(text: string) {
    const digits = text.replace(/[^0-9]/g, '').slice(0, 2)
    setHourText(digits)
    const parsed = Number(digits)
    if (digits !== '' && parsed >= 1 && parsed <= 12) {
      setHour12(parsed)
    }
  }

  function handleMinuteTextChange(text: string) {
    const digits = text.replace(/[^0-9]/g, '').slice(0, 2)
    setMinuteText(digits)
    const parsed = Number(digits)
    if (digits !== '' && parsed >= 0 && parsed <= 59) {
      setMinute(parsed)
    }
  }

  function handleHourChange(h: number) {
    setHour12(h)
    setHourText(String(h))
  }

  function handleMinuteChange(m: number) {
    setMinute(m)
    setMinuteText(pad2(m))
  }

  function handleDateChange(_event: DateTimePickerEvent, selected?: Date) {
    setShowDatePicker(false)
    if (selected) {
      setDate(selected)
      setRingAvailability({})
      setNoAvailability(false)
    }
  }

  async function handleBuscarDisponibilidad() {
    setSearching(true)
    setSearchError(null)
    setNoAvailability(false)
    try {
      const slots = await getAppointmentAvailability(businessId, toDateIso(date))
      setRingAvailability(buildRingAvailability(slots, meridiem))
      setNoAvailability(slots.length === 0)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo buscar la disponibilidad.'
      setSearchError(message)
    } finally {
      setSearching(false)
    }
  }

  function handleMeridiemChange(next: Meridiem) {
    setMeridiem(next)
    setRingAvailability({})
    setNoAvailability(false)
  }

  function handleSelectSlot(h: number, m: number) {
    setHour12(h)
    setHourText(String(h))
    setMinute(m)
    setMinuteText(pad2(m))
  }

  function resetForm() {
    setDescription('')
    setRingAvailability({})
  }

  async function handleSolicitar() {
    if (requesting) return
    const trimmed = description.trim()
    if (trimmed.length === 0) {
      setRequestError('Ingresá una descripción.')
      return
    }

    setRequestError(null)
    setRequesting(true)
    try {
      const hour24 = to24Hour(hour12, meridiem)
      const startTime = `${pad2(hour24)}:${pad2(minute)}`
      let effectiveUserId = userId
      let appointment
      try {
        appointment = await requestAppointment(businessId, effectiveUserId, toDateIso(date), startTime, trimmed)
      } catch (err) {
        const message = err instanceof Error ? err.message : ''
        if (!message.includes('unknown or inactive user')) throw err
        const repairedUserId = await tryRepairMobileUserId()
        if (!repairedUserId) {
          throw new Error(
            'Tu sesión está desactualizada y no se pudo renovar automáticamente. Cerrá sesión y volvé a ingresar con tu correo y clave.'
          )
        }
        effectiveUserId = repairedUserId
        setUserId(repairedUserId)
        appointment = await requestAppointment(businessId, effectiveUserId, toDateIso(date), startTime, trimmed)
      }
      Alert.alert('Cita confirmada', 'Cita confirmada. Te recordamos llegar 5 minutos antes.')
      await scheduleAppointmentReminder({
        appointmentId: appointment.id,
        businessName,
        appointmentDate: appointment.appointmentDate,
        startTime: appointment.startTime,
      })
      resetForm()
      await loadMyAppointments()
    } catch (err) {
      setRequestError(err instanceof Error ? err.message : 'No se pudo solicitar la cita.')
    } finally {
      setRequesting(false)
    }
  }

  function handleDelete(appointmentId: string) {
    Alert.alert('¿Eliminar esta cita?', undefined, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await deleteAppointment(appointmentId, userId)
              await loadMyAppointments()
            } catch (err) {
              setListError(err instanceof Error ? err.message : 'No se pudo eliminar la cita.')
            }
          })()
        },
      },
    ])
  }

  function handleAcceptChange(appointmentId: string) {
    Alert.alert('Cambio de cita', undefined, [
      {
        text: 'Aceptar',
        onPress: () => {
          void (async () => {
            try {
              await acceptAppointmentChange(appointmentId, userId)
              await loadMyAppointments()
            } catch (err) {
              setListError(err instanceof Error ? err.message : 'No se pudo aceptar el cambio.')
            }
          })()
        },
      },
      {
        text: 'Eliminar cita',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await deleteAppointment(appointmentId, userId)
              await loadMyAppointments()
            } catch (err) {
              setListError(err instanceof Error ? err.message : 'No se pudo eliminar la cita.')
            }
          })()
        },
      },
    ])
  }

  const canSubmit = !requesting && description.trim().length > 0

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.scroll}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.sectionTitle}>Pedir cita</Text>

      <View style={styles.dateTimeRow}>
        <Pressable style={styles.dateFieldWrap} onPress={() => setShowDatePicker(true)}>
          <Text style={styles.label}>Fecha</Text>
          <View style={styles.dateButton}>
            <Text style={styles.dateButtonText}>{formatDateDisplay(date)}</Text>
          </View>
        </Pressable>
        {showDatePicker ? (
          <DateTimePicker value={date} mode="date" minimumDate={new Date()} onChange={handleDateChange} />
        ) : null}

        <Pressable style={styles.hourFieldWrap} onPress={() => setClockMode('hour')}>
          <TextField
            label="Hora"
            value={hourText}
            onChangeText={handleHourTextChange}
            onFocus={() => {
              setClockMode('hour')
              setTimeFieldFocused(true)
            }}
            onBlur={() => setTimeFieldFocused(false)}
            keyboardType="number-pad"
            maxLength={2}
          />
        </Pressable>
        <Pressable style={styles.minuteFieldWrap} onPress={() => setClockMode('minute')}>
          <TextField
            label="Min"
            value={minuteText}
            onChangeText={handleMinuteTextChange}
            onFocus={() => {
              setClockMode('minute')
              setTimeFieldFocused(true)
            }}
            onBlur={() => setTimeFieldFocused(false)}
            keyboardType="number-pad"
            maxLength={2}
          />
        </Pressable>

        <View style={styles.meridiemRow}>
          <Chip label="AM" selected={meridiem === 'AM'} onPress={() => handleMeridiemChange('AM')} />
          <Chip label="PM" selected={meridiem === 'PM'} onPress={() => handleMeridiemChange('PM')} />
        </View>
      </View>

      <View style={styles.clockRow}>
        <AnalogTimePicker
          hour12={hour12}
          minute={minute}
          mode={clockMode}
          onHourChange={handleHourChange}
          onMinuteChange={handleMinuteChange}
          ringAvailability={ringAvailability}
          hoursAvailability={hoursAvailability}
          onSelectSlot={handleSelectSlot}
        />
        <Text style={[styles.clockHint, timeFieldFocused && styles.clockHintHighlighted]}>
          Elegí AM/PM y elegí una hora/minuto tocando el reloj
        </Text>
      </View>

      {requestError ? <Banner variant="error" message={requestError} /> : null}
      {searchError ? (
        <Banner variant="error" message={searchError} />
      ) : noAvailability ? (
        <Banner variant="info" message="El negocio no tiene horarios disponibles para esa fecha." />
      ) : null}

      <View style={styles.actionsRow}>
        <Button
          title="🔍 Buscar disponibilidad"
          variant="secondary"
          onPress={() => void handleBuscarDisponibilidad()}
          loading={searching}
          style={styles.actionButton}
        />
        <Button
          title="Solicitar"
          onPress={() => void handleSolicitar()}
          loading={requesting}
          disabled={!canSubmit}
          style={styles.actionButton}
        />
      </View>

      <View style={styles.fieldBlock} onLayout={handleDescriptionLayout}>
        <TextField
          label="Descripción"
          value={description}
          onChangeText={(text) => setDescription(text.slice(0, DESCRIPTION_MAX_LENGTH))}
          onFocus={handleDescriptionFocus}
          placeholder="Describí brevemente el motivo de la cita"
          multiline
          maxLength={DESCRIPTION_MAX_LENGTH}
        />
        <Text style={styles.counter}>
          {description.length}/{DESCRIPTION_MAX_LENGTH}
        </Text>
      </View>

      <Text style={styles.sectionTitle}>Mis citas</Text>

      {listError ? <Banner variant="error" message={listError} /> : null}

      {loadingList ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.brand[600]} />
        </View>
      ) : myAppointments.length === 0 ? (
        <Banner variant="info" message="Todavía no tenés citas." />
      ) : (
        myAppointments.map((appointment) => (
          <Card
            key={appointment.id}
            style={[
              styles.appointmentCard,
              { backgroundColor: statusBackground(appointment.status), borderColor: statusBorder(appointment.status) },
            ]}
          >
            <Text style={styles.appointmentBusiness}>{appointment.businessName}</Text>
            <Text style={styles.appointmentLine}>
              {appointment.appointmentDate} · {appointment.startTime.slice(0, 5)}
            </Text>
            <Text style={styles.appointmentLine}>{appointment.description}</Text>
            <View style={styles.appointmentActions}>
              {appointment.status === 'changed_pending_acceptance' ? (
                <Pressable
                  onPress={() => handleAcceptChange(appointment.id)}
                  style={styles.appointmentIconButton}
                  accessibilityRole="button"
                  accessibilityLabel="Revisar cambio de cita"
                >
                  <Text style={styles.appointmentIconText}>✓</Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => handleDelete(appointment.id)}
                style={styles.appointmentIconButton}
                accessibilityRole="button"
                accessibilityLabel="Eliminar cita"
              >
                <Text style={styles.appointmentIconTextDanger}>✕</Text>
              </Pressable>
            </View>
          </Card>
        ))
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  container: {
    padding: spacing[4],
    gap: spacing[3],
  },
  sectionTitle: {
    fontSize: typography.size.lg,
    fontWeight: typography.weight.semibold as '600',
    color: colors.gray[900],
    marginTop: spacing[2],
  },
  fieldBlock: {
    gap: spacing[1],
  },
  label: {
    fontSize: typography.size.sm,
    fontWeight: typography.weight.medium as '500',
    color: colors.gray[700],
  },
  dateTimeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    gap: spacing[2],
  },
  dateFieldWrap: {
    width: 115,
    gap: spacing[1],
  },
  dateButton: {
    borderWidth: 1,
    borderColor: colors.gray[300],
    borderRadius: radius.md,
    paddingHorizontal: spacing[2],
    paddingVertical: spacing[2],
    alignItems: 'center',
  },
  dateButtonText: {
    fontSize: typography.size.sm,
    color: colors.gray[900],
  },
  hourFieldWrap: {
    width: 50,
  },
  minuteFieldWrap: {
    width: 50,
  },
  meridiemRow: {
    flexDirection: 'row',
    gap: spacing[1],
  },
  clockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[3],
  },
  clockHint: {
    maxWidth: 100,
    fontSize: typography.size.xs,
    color: colors.gray[500],
  },
  clockHintHighlighted: {
    color: colors.brand[700],
    fontWeight: typography.weight.semibold as '600',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: spacing[2],
  },
  actionButton: {
    flex: 1,
    paddingVertical: spacing[2],
  },
  counter: {
    fontSize: typography.size.xs,
    color: colors.gray[500],
    alignSelf: 'flex-end',
  },
  centered: {
    paddingVertical: spacing[8],
    alignItems: 'center',
  },
  appointmentCard: {
    gap: spacing[1],
    borderWidth: 1,
  },
  appointmentBusiness: {
    fontSize: typography.size.base,
    fontWeight: typography.weight.semibold as '600',
    color: colors.gray[900],
  },
  appointmentLine: {
    fontSize: typography.size.sm,
    color: colors.gray[800],
  },
  appointmentActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing[2],
    marginTop: spacing[1],
  },
  appointmentIconButton: {
    paddingHorizontal: spacing[2],
    paddingVertical: spacing[1],
  },
  appointmentIconText: {
    fontSize: typography.size.lg,
    color: colors.brand[600],
    fontWeight: typography.weight.semibold as '600',
  },
  appointmentIconTextDanger: {
    fontSize: typography.size.lg,
    color: colors.danger[600],
    fontWeight: typography.weight.semibold as '600',
  },
})
