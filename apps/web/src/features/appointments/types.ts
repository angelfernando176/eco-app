import type { ID } from '@eco/shared'

export type AppointmentStatus = 'confirmed' | 'changed_pending_acceptance'

export interface Appointment {
  id: ID
  businessId: ID
  appointmentDate: string
  startTime: string
  endTime: string
  description: string
  status: AppointmentStatus
  customerName: string
  customerEmail: string
}
