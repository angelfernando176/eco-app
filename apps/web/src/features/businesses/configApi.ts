import { supabase } from '../../lib/supabase'

function requireClient() {
  if (!supabase) throw new Error('Supabase no está configurado.')
  return supabase
}

function mapSupabaseError(error: { message: string }): Error {
  return new Error(error.message)
}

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
  const client = requireClient()
  const { count, error } = await client
    .from('business_operators')
    .select('id', { count: 'exact', head: true })
    .eq('business_id', businessId)
  if (error) throw mapSupabaseError(error)
  return count ?? 0
}

export async function setOperatorCount(businessId: string, count: number): Promise<void> {
  const client = requireClient()
  const { error } = await client.rpc('set_business_operator_count', { p_business_id: businessId, p_count: count })
  if (error) throw mapSupabaseError(error)
}

export async function listBusinessHours(businessId: string): Promise<BusinessHoursEntry[]> {
  const client = requireClient()
  const { data, error } = await client
    .from('business_hours')
    .select('day_type, start_time, end_time')
    .eq('business_id', businessId)
  if (error) throw mapSupabaseError(error)
  return (data as BusinessHoursRow[]).map((row) => ({
    dayType: row.day_type,
    startTime: row.start_time,
    endTime: row.end_time,
  }))
}

export async function saveBusinessHours(businessId: string, hours: BusinessHoursEntry[]): Promise<void> {
  const client = requireClient()
  const rows = hours.map((h) => ({
    business_id: businessId,
    day_type: h.dayType,
    start_time: h.startTime,
    end_time: h.endTime,
  }))
  const { error } = await client.from('business_hours').upsert(rows, { onConflict: 'business_id,day_type' })
  if (error) throw mapSupabaseError(error)
}

export interface AppointmentDurationOption {
  minutes: number
  label: string
}

export async function listAppointmentDurationOptions(): Promise<AppointmentDurationOption[]> {
  const client = requireClient()
  const { data, error } = await client.from('appointment_duration_options').select('minutes, label').order('minutes', { ascending: true })
  if (error) throw mapSupabaseError(error)
  return data as AppointmentDurationOption[]
}

export async function getAppointmentDurationMinutes(businessId: string): Promise<number> {
  const client = requireClient()
  const { data, error } = await client.from('businesses').select('appointment_duration_minutes').eq('id', businessId).single()
  if (error) throw mapSupabaseError(error)
  return (data as { appointment_duration_minutes: number }).appointment_duration_minutes
}

export async function setAppointmentDurationMinutes(businessId: string, minutes: number): Promise<void> {
  const client = requireClient()
  const { error } = await client.from('businesses').update({ appointment_duration_minutes: minutes }).eq('id', businessId)
  if (error) throw mapSupabaseError(error)
}
