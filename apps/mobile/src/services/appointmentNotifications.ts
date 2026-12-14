import * as Notifications from 'expo-notifications'

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
})

const REMINDER_MINUTES_BEFORE = 30

/**
 * Schedules a local "appointment in 30 minutes" reminder (never throws: permission
 * denial or any scheduling failure just means no reminder, not a booking failure).
 */
export async function scheduleAppointmentReminder(params: {
  appointmentId: string
  businessName: string
  appointmentDate: string
  startTime: string
}): Promise<void> {
  try {
    const { status } = await Notifications.requestPermissionsAsync()
    if (status !== 'granted') return

    const [hours, minutes] = params.startTime.split(':').map(Number)
    const [year, month, day] = params.appointmentDate.split('-').map(Number)
    const appointmentAt = new Date(year, month - 1, day, hours, minutes)
    const triggerAt = new Date(appointmentAt.getTime() - REMINDER_MINUTES_BEFORE * 60 * 1000)

    if (triggerAt.getTime() <= Date.now()) return

    await Notifications.scheduleNotificationAsync({
      identifier: `appointment-${params.appointmentId}`,
      content: {
        title: 'Tenés una cita pronto',
        body: `Tu cita en ${params.businessName} es en ${REMINDER_MINUTES_BEFORE} minutos. Llegá con 5 minutos de anticipación.`,
        sound: true,
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: triggerAt },
    })
  } catch {
    // La notificación es un recordatorio, no una condición de la cita: una falla aquí no debe
    // impedir que la solicitud ya confirmada se muestre como exitosa al usuario.
  }
}

export async function cancelAppointmentReminder(appointmentId: string): Promise<void> {
  try {
    await Notifications.cancelScheduledNotificationAsync(`appointment-${appointmentId}`)
  } catch {
    // idem: best-effort.
  }
}
