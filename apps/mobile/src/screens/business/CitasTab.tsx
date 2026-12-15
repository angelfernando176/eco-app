import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native'
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker'
import { AnalogTimePicker, type ClockMode, type HourAvailability } from '../../components/AnalogTimePicker'
import { Banner } from '../../components/Banner'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { Chip } from '../../components/Chip'
import { TextField } from '../../components/TextField'
import { scheduleAppointmentReminder } from '../../services/appointmentNotifications'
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

function buildHourAvailability(
  slots: ReadonlyArray<{ slotStart: string; operatorCount: number; takenCount: number }>,
  meridiem: Meridiem
): Partial<Record<number, HourAvailability>> {
  const result: Partial<Record<number, HourAvailability>> = {}
  for (const slot of slots) {
    const hour24 = Number(slot.slotStart.slice(0, 2))
    const isPm = hour24 >= 12
    if ((meridiem === 'PM') !== isPm) continue

    let hour12 = hour24 % 12
    if (hour12 === 0) hour12 = 12

    const free = slot.takenCount < slot.operatorCount
    const current = result[hour12]
    if (free) {
      result[hour12] = 'free'
    } else if (current !== 'free') {
      result[hour12] = 'taken'
    }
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
  const [hourAvailability, setHourAvailability] = useState<Partial<Record<number, HourAvailability>>>({})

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
      const found = await listMyAppointments(mobileUserId)
      setMyAppointments(found)
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'No se pudieron cargar tus citas.')
    } finally {
      setLoadingList(false)
    }
  }

  useEffect(() => {
    void loadMyAppointments()
  }, [mobileUserId])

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
      setHourAvailability({})
    }
  }

  async function handleBuscarDisponibilidad() {
    setSearching(true)
    setSearchError(null)
    try {
      const slots = await getAppointmentAvailability(businessId, toDateIso(date))
      setHourAvailability(buildHourAvailability(slots, meridiem))
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'No se pudo buscar la disponibilidad.')
    } finally {
      setSearching(false)
    }
  }

  function handleMeridiemChange(next: Meridiem) {
    setMeridiem(next)
    setHourAvailability({})
  }

  function resetForm() {
    setDescription('')
    setHourAvailability({})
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
      const appointment = await requestAppointment(businessId, mobileUserId, toDateIso(date), startTime, trimmed)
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
              await deleteAppointment(appointmentId, mobileUserId)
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
              await acceptAppointmentChange(appointmentId, mobileUserId)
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
              await deleteAppointment(appointmentId, mobileUserId)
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

        <Pressable style={styles.timeFieldWrap} onPress={() => setClockMode('hour')}>
          <TextField
            label="Hora"
            value={hourText}
            onChangeText={handleHourTextChange}
            onFocus={() => setClockMode('hour')}
            keyboardType="number-pad"
            maxLength={2}
          />
        </Pressable>
        <Pressable style={styles.timeFieldWrap} onPress={() => setClockMode('minute')}>
          <TextField
            label="Min"
            value={minuteText}
            onChangeText={handleMinuteTextChange}
            onFocus={() => setClockMode('minute')}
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
          hourAvailability={hourAvailability}
        />
        <Button
          title="Solicitar"
          onPress={() => void handleSolicitar()}
          loading={requesting}
          disabled={!canSubmit}
          style={styles.solicitarButton}
        />
      </View>

      {requestError ? <Banner variant="error" message={requestError} /> : null}

      <Button
        title="🔍 Buscar disponibilidad"
        variant="secondary"
        onPress={() => void handleBuscarDisponibilidad()}
        loading={searching}
      />
      {searchError ? <Banner variant="error" message={searchError} /> : null}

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
    alignItems: 'flex-end',
    gap: spacing[2],
  },
  dateFieldWrap: {
    flex: 2,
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
  timeFieldWrap: {
    flex: 1,
    minWidth: 56,
  },
  meridiemRow: {
    flexDirection: 'row',
    gap: spacing[1],
  },
  clockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
  },
  solicitarButton: {
    flex: 1,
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
