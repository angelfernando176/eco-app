import { supabase } from '../lib/supabase'

const NOT_CONFIGURED_MESSAGE = 'La app no está configurada para conectarse a Supabase.'

export interface AvailabilitySlot {
  slotStart: string
  operatorCount: number
  takenCount: number
}

interface AvailabilitySlotRow {
  slot_start: string
  operator_count: number
  taken_count: number
}

export async function getAppointmentAvailability(businessId: string, date: string): Promise<AvailabilitySlot[]> {
  if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE)

  const { data, error } = await supabase.rpc('get_appointment_availability_mobile', {
    p_business_id: businessId,
    p_date: date,
  })
  if (error) throw new Error(error.message)
  return (data as AvailabilitySlotRow[]).map((row) => ({
    slotStart: row.slot_start,
    operatorCount: row.operator_count,
    takenCount: row.taken_count,
  }))
}

export interface Appointment {
  id: string
  businessId: string
  appointmentDate: string
  startTime: string
  endTime: string
  description: string
  status: 'confirmed' | 'changed_pending_acceptance'
}

interface AppointmentRow {
  id: string
  business_id: string
  appointment_date: string
  start_time: string
  end_time: string
  description: string
  status: 'confirmed' | 'changed_pending_acceptance'
}

/** Maps the Postgres errors raised by request_appointment_mobile into readable Spanish text. */
function mapRequestAppointmentError(message: string): string {
  if (message.includes('la descripción de la solicitud es obligatoria')) return 'Ingresá una descripción de hasta 100 caracteres.'
  if (message.includes('no se puede pedir una cita en el pasado')) return 'Elegí una fecha y hora futuras.'
  if (message.includes('el negocio no atiende en ese horario')) return 'El negocio no atiende en ese horario.'
  if (message.includes('no hay operarios disponibles en ese horario')) return 'Ese horario ya no tiene cupo. Probá otro.'
  // 'unknown or inactive user' is intentionally left unmapped here: CitasTab checks
  // this exact raw message to trigger an automatic session repair before giving up
  // (see tryRepairMobileUserId). Mapping it here would hide it from that check.
  return message
}

export async function requestAppointment(
  businessId: string,
  mobileUserId: string,
  date: string,
  startTime: string,
  description: string
): Promise<Appointment> {
  if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE)

  const { data, error } = await supabase.rpc('request_appointment_mobile', {
    p_business_id: businessId,
    p_mobile_user_id: mobileUserId,
    p_date: date,
    p_start_time: startTime,
    p_description: description,
  })
  if (error) throw new Error(mapRequestAppointmentError(error.message))
  const row = data as AppointmentRow
  return {
    id: row.id,
    businessId: row.business_id,
    appointmentDate: row.appointment_date,
    startTime: row.start_time,
    endTime: row.end_time,
    description: row.description,
    status: row.status,
  }
}

export interface MyAppointment {
  id: string
  businessId: string
  businessName: string
  appointmentDate: string
  startTime: string
  endTime: string
  description: string
  status: 'confirmed' | 'changed_pending_acceptance'
}

interface MyAppointmentRow {
  id: string
  business_id: string
  business_name: string
  appointment_date: string
  start_time: string
  end_time: string
  description: string
  status: 'confirmed' | 'changed_pending_acceptance'
}

export async function listMyAppointments(mobileUserId: string): Promise<MyAppointment[]> {
  if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE)

  const { data, error } = await supabase.rpc('list_my_appointments_mobile', { p_mobile_user_id: mobileUserId })
  if (error) throw new Error(error.message)
  return (data as MyAppointmentRow[]).map((row) => ({
    id: row.id,
    businessId: row.business_id,
    businessName: row.business_name,
    appointmentDate: row.appointment_date,
    startTime: row.start_time,
    endTime: row.end_time,
    description: row.description,
    status: row.status,
  }))
}

export async function deleteAppointment(appointmentId: string, mobileUserId: string): Promise<void> {
  if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE)

  const { error } = await supabase.rpc('delete_appointment_mobile', {
    p_appointment_id: appointmentId,
    p_mobile_user_id: mobileUserId,
  })
  if (error) throw new Error(error.message)
}

export async function acceptAppointmentChange(appointmentId: string, mobileUserId: string): Promise<void> {
  if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE)

  const { error } = await supabase.rpc('accept_appointment_change_mobile', {
    p_appointment_id: appointmentId,
    p_mobile_user_id: mobileUserId,
  })
  if (error) throw new Error(error.message)
}

export interface BusinessAppointment {
  id: string
  appointmentDate: string
  startTime: string
  endTime: string
  description: string
  status: 'confirmed' | 'changed_pending_acceptance'
  customerName: string
  customerEmail: string
}

interface BusinessAppointmentRow {
  id: string
  appointment_date: string
  start_time: string
  end_time: string
  description: string
  status: 'confirmed' | 'changed_pending_acceptance'
  customer_name: string
  customer_email: string
}

export async function listBusinessAppointments(businessId: string, ownerId: string): Promise<BusinessAppointment[]> {
  if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE)

  const { data, error } = await supabase.rpc('list_business_appointments_mobile', {
    p_business_id: businessId,
    p_owner_id: ownerId,
  })
  if (error) throw new Error(error.message)
  return (data as BusinessAppointmentRow[]).map((row) => ({
    id: row.id,
    appointmentDate: row.appointment_date,
    startTime: row.start_time,
    endTime: row.end_time,
    description: row.description,
    status: row.status,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
  }))
}

/** Maps the Postgres errors raised by reschedule_appointment_mobile into readable Spanish text. */
function mapRescheduleError(message: string): string {
  if (message.includes('el negocio no atiende en ese horario')) return 'El negocio no atiende en ese horario.'
  if (message.includes('no hay operarios disponibles en ese horario')) return 'Ese horario ya no tiene cupo. Probá otro.'
  return message
}

export async function rescheduleAppointment(
  appointmentId: string,
  ownerId: string,
  newDate: string,
  newStartTime: string
): Promise<Appointment> {
  if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE)

  const { data, error } = await supabase.rpc('reschedule_appointment_mobile', {
    p_appointment_id: appointmentId,
    p_owner_id: ownerId,
    p_new_date: newDate,
    p_new_start_time: newStartTime,
  })
  if (error) throw new Error(mapRescheduleError(error.message))
  const row = data as AppointmentRow
  return {
    id: row.id,
    businessId: row.business_id,
    appointmentDate: row.appointment_date,
    startTime: row.start_time,
    endTime: row.end_time,
    description: row.description,
    status: row.status,
  }
}
