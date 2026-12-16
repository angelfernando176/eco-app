import { supabase } from '../../lib/supabase'
import type { Appointment, AppointmentStatus } from './types'

interface AppointmentRow {
  id: string
  business_id: string
  appointment_date: string
  start_time: string
  end_time: string
  description: string
  status: AppointmentStatus
  users: { first_name: string; last_name: string; email: string | null } | null
}

function requireClient() {
  if (!supabase) throw new Error('Supabase no está configurado.')
  return supabase
}

/** All raised messages (DB triggers, exceptions) already come back in Spanish. */
function mapAppointmentError(error: { message: string }): Error {
  return new Error(error.message)
}

function mapAppointmentRow(row: AppointmentRow): Appointment {
  return {
    id: row.id,
    businessId: row.business_id,
    appointmentDate: row.appointment_date,
    startTime: row.start_time,
    endTime: row.end_time,
    description: row.description,
    status: row.status,
    customerName: row.users ? `${row.users.first_name} ${row.users.last_name}`.trim() : 'Cliente',
    customerEmail: row.users?.email ?? '',
  }
}

/** Lists a business's own appointments (RLS: appointments_select_owner_or_admin, 0023_appointments.sql). */
export async function listAppointments(businessId: string): Promise<Appointment[]> {
  const client = requireClient()
  const { data, error } = await client
    .from('appointments')
    .select(
      'id, business_id, appointment_date, start_time, end_time, description, status, users:mobile_user_id(first_name, last_name, email)'
    )
    .eq('business_id', businessId)
    .order('appointment_date', { ascending: true })
    .order('start_time', { ascending: true })
  if (error) throw mapAppointmentError(error)
  return (data ?? []).map((row) => mapAppointmentRow(row as unknown as AppointmentRow))
}

/**
 * Reschedules one of the caller's own appointments (ECO.reschedule_appointment_web,
 * 0027_appointments_web.sql resolves the owning business from auth.uid(), never from a
 * client-supplied id) and re-assigns an available operator for the new date/time, same rules
 * as the mobile owner flow. The RPC returns the raw row without the customer join, so the
 * caller reloads the list afterwards instead of trying to patch it in place.
 */
export async function rescheduleAppointment(appointmentId: string, newDate: string, newStartTime: string): Promise<void> {
  const client = requireClient()
  const { error } = await client.rpc('reschedule_appointment_web', {
    p_appointment_id: appointmentId,
    p_new_date: newDate,
    p_new_start_time: newStartTime,
  })
  if (error) throw mapAppointmentError(error)
}
