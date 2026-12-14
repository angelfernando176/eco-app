import { supabase } from '../lib/supabase'

const NOT_CONFIGURED_MESSAGE = 'La app no está configurada para conectarse a Supabase.'

export type DayType = 'weekday' | 'saturday' | 'sunday' | 'holiday'

export interface BusinessHoursEntry {
  dayType: DayType
  startTime: string | null
  endTime: string | null
}

interface BusinessHoursRow {
  day_type: DayType
  start_time: string | null
  end_time: string | null
}

export async function getOperatorCount(businessId: string): Promise<number> {
  if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE)

  const { count, error } = await supabase
    .from('business_operators')
    .select('id', { count: 'exact', head: true })
    .eq('business_id', businessId)
  if (error) throw new Error(error.message)
  return count ?? 0
}

export async function setOperatorCount(businessId: string, ownerId: string, count: number): Promise<void> {
  if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE)

  const { error } = await supabase.rpc('set_business_operator_count_mobile', {
    p_business_id: businessId,
    p_owner_id: ownerId,
    p_count: count,
  })
  if (error) throw new Error(error.message)
}

export async function listBusinessHours(businessId: string): Promise<BusinessHoursEntry[]> {
  if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE)

  const { data, error } = await supabase
    .from('business_hours')
    .select('day_type, start_time, end_time')
    .eq('business_id', businessId)
  if (error) throw new Error(error.message)
  return (data as BusinessHoursRow[]).map((row) => ({
    dayType: row.day_type,
    startTime: row.start_time,
    endTime: row.end_time,
  }))
}

export async function saveBusinessHours(businessId: string, ownerId: string, hours: BusinessHoursEntry[]): Promise<void> {
  if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE)

  const { error } = await supabase.rpc('set_business_hours_mobile', {
    p_business_id: businessId,
    p_owner_id: ownerId,
    p_hours: hours.map((h) => ({ day_type: h.dayType, start_time: h.startTime, end_time: h.endTime })),
  })
  if (error) throw new Error(error.message)
}

export interface AppointmentDurationOption {
  minutes: number
  label: string
}

export async function listAppointmentDurationOptions(): Promise<AppointmentDurationOption[]> {
  if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE)

  const { data, error } = await supabase
    .from('appointment_duration_options')
    .select('minutes, label')
    .order('minutes', { ascending: true })
  if (error) throw new Error(error.message)
  return data as AppointmentDurationOption[]
}

export async function getAppointmentDurationMinutes(businessId: string): Promise<number> {
  if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE)

  const { data, error } = await supabase.from('businesses').select('appointment_duration_minutes').eq('id', businessId).single()
  if (error) throw new Error(error.message)
  return (data as { appointment_duration_minutes: number }).appointment_duration_minutes
}

export async function setAppointmentDurationMinutes(businessId: string, ownerId: string, minutes: number): Promise<void> {
  if (!supabase) throw new Error(NOT_CONFIGURED_MESSAGE)

  const { error } = await supabase.rpc('set_appointment_duration_minutes_mobile', {
    p_business_id: businessId,
    p_owner_id: ownerId,
    p_minutes: minutes,
  })
  if (error) throw new Error(error.message)
}
