import { useEffect, useState, type FormEvent } from 'react'
import type { Business } from '@eco/shared'
import { Alert, Button, Field } from '../../ui'
import {
  getAppointmentDurationMinutes,
  getOperatorCount,
  listAppointmentDurationOptions,
  listBusinessHours,
  saveBusinessHours,
  setAppointmentDurationMinutes,
  setOperatorCount,
  type AppointmentDurationOption,
  type BusinessHoursEntry,
  type DayType,
} from './configApi'

interface ConfigTabProps {
  business: Business
}

const DAY_TYPES: DayType[] = ['weekday', 'saturday', 'sunday', 'holiday']
const DAY_LABELS: Record<DayType, string> = {
  weekday: 'Lunes a viernes',
  saturday: 'Sábados',
  sunday: 'Domingos',
  holiday: 'Feriados',
}

interface DayHoursState {
  closed: boolean
  startTime: string
  endTime: string
}

function toHtmlTime(value: string | null): string {
  return value ? value.slice(0, 5) : ''
}

function defaultDayState(): DayHoursState {
  return { closed: true, startTime: '', endTime: '' }
}

export default function ConfigTab({ business }: ConfigTabProps) {
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [operatorCountInput, setOperatorCountInput] = useState('1')
  const [operatorSaving, setOperatorSaving] = useState(false)
  const [operatorError, setOperatorError] = useState<string | null>(null)
  const [operatorSuccess, setOperatorSuccess] = useState<string | null>(null)

  const [durationOptions, setDurationOptions] = useState<AppointmentDurationOption[]>([])
  const [durationMinutes, setDurationMinutes] = useState<number>(30)
  const [durationSaving, setDurationSaving] = useState(false)
  const [durationError, setDurationError] = useState<string | null>(null)
  const [durationSuccess, setDurationSuccess] = useState<string | null>(null)

  const [hours, setHours] = useState<Record<DayType, DayHoursState>>({
    weekday: defaultDayState(),
    saturday: defaultDayState(),
    sunday: defaultDayState(),
    holiday: defaultDayState(),
  })
  const [hoursSaving, setHoursSaving] = useState(false)
  const [hoursError, setHoursError] = useState<string | null>(null)
  const [hoursSuccess, setHoursSuccess] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setLoadError(null)
    Promise.all([
      getOperatorCount(business.id),
      listBusinessHours(business.id),
      listAppointmentDurationOptions(),
      getAppointmentDurationMinutes(business.id),
    ])
      .then(([count, entries, durations, currentDuration]) => {
        if (cancelled) return
        setOperatorCountInput(String(count > 0 ? count : 1))
        setDurationOptions(durations)
        setDurationMinutes(currentDuration)
        const next: Record<DayType, DayHoursState> = {
          weekday: defaultDayState(),
          saturday: defaultDayState(),
          sunday: defaultDayState(),
          holiday: defaultDayState(),
        }
        for (const entry of entries) {
          next[entry.dayType] = {
            closed: entry.startTime === null,
            startTime: toHtmlTime(entry.startTime),
            endTime: toHtmlTime(entry.endTime),
          }
        }
        setHours(next)
      })
      .catch((err) => setLoadError(err instanceof Error ? err.message : 'No se pudo cargar la configuración.'))
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [business.id])

  function updateDay(dayType: DayType, patch: Partial<DayHoursState>) {
    setHours((prev) => ({ ...prev, [dayType]: { ...prev[dayType], ...patch } }))
  }

  async function handleSaveDuration(event: FormEvent) {
    event.preventDefault()
    setDurationError(null)
    setDurationSuccess(null)
    setDurationSaving(true)
    try {
      await setAppointmentDurationMinutes(business.id, durationMinutes)
      setDurationSuccess('Duración de la cita actualizada.')
    } catch (err) {
      setDurationError(err instanceof Error ? err.message : 'No se pudo guardar la duración de la cita.')
    } finally {
      setDurationSaving(false)
    }
  }

  async function handleSaveOperators(event: FormEvent) {
    event.preventDefault()
    setOperatorError(null)
    setOperatorSuccess(null)

    const count = Number(operatorCountInput)
    if (!Number.isInteger(count) || count < 1 || count > 50) {
      setOperatorError('Ingresá un número entero entre 1 y 50.')
      return
    }

    setOperatorSaving(true)
    try {
      await setOperatorCount(business.id, count)
      setOperatorSuccess('Cantidad de operarios actualizada.')
    } catch (err) {
      setOperatorError(err instanceof Error ? err.message : 'No se pudo guardar la cantidad de operarios.')
    } finally {
      setOperatorSaving(false)
    }
  }

  async function handleSaveHours(event: FormEvent) {
    event.preventDefault()
    setHoursError(null)
    setHoursSuccess(null)

    const payload: BusinessHoursEntry[] = []
    for (const dayType of DAY_TYPES) {
      const day = hours[dayType]
      if (day.closed) {
        payload.push({ dayType, startTime: null, endTime: null })
        continue
      }
      if (!day.startTime || !day.endTime) {
        setHoursError(`Completá la hora de inicio y fin de ${DAY_LABELS[dayType]}, o marcalo como cerrado.`)
        return
      }
      if (day.startTime >= day.endTime) {
        setHoursError(`En ${DAY_LABELS[dayType]}, la hora de inicio debe ser anterior a la de fin.`)
        return
      }
      payload.push({ dayType, startTime: day.startTime, endTime: day.endTime })
    }

    setHoursSaving(true)
    try {
      await saveBusinessHours(business.id, payload)
      setHoursSuccess('Horario de atención actualizado.')
    } catch (err) {
      setHoursError(err instanceof Error ? err.message : 'No se pudo guardar el horario.')
    } finally {
      setHoursSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="stack stack--sm stack--center">
        <span className="spinner spinner--lg" aria-hidden="true" />
        <p>Cargando configuración…</p>
      </div>
    )
  }

  if (loadError) {
    return <Alert tone="error">{loadError}</Alert>
  }

  return (
    <div className="stack">
      <section className="form-section">
        <h3 className="form-section__title">Duración de la cita</h3>
        <form className="cluster" onSubmit={handleSaveDuration}>
          <Field
            as="select"
            label="Tiempo que dura en atender la cita"
            value={durationMinutes}
            onChange={(e) => setDurationMinutes(Number(e.target.value))}
            disabled={durationSaving}
          >
            {durationOptions.map((option) => (
              <option key={option.minutes} value={option.minutes}>
                {option.label}
              </option>
            ))}
          </Field>
          <Button type="submit" loading={durationSaving}>
            Guardar
          </Button>
        </form>
        {durationError && <Alert tone="error">{durationError}</Alert>}
        {durationSuccess && <Alert tone="success">{durationSuccess}</Alert>}
      </section>

      <section className="form-section">
        <h3 className="form-section__title">Operarios</h3>
        <form className="cluster" onSubmit={handleSaveOperators}>
          <Field
            label="Cantidad de operarios"
            type="number"
            min={1}
            max={50}
            value={operatorCountInput}
            onChange={(e) => setOperatorCountInput(e.target.value)}
            disabled={operatorSaving}
          />
          <Button type="submit" loading={operatorSaving}>
            Guardar
          </Button>
        </form>
        {operatorError && <Alert tone="error">{operatorError}</Alert>}
        {operatorSuccess && <Alert tone="success">{operatorSuccess}</Alert>}
      </section>

      <section className="form-section">
        <h3 className="form-section__title">Horario de atención</h3>
        <form className="stack" onSubmit={handleSaveHours}>
          {DAY_TYPES.map((dayType) => (
            <div key={dayType} className="cluster">
              <span className="form-section__title">{DAY_LABELS[dayType]}</span>
              <label className="cluster">
                <input
                  type="checkbox"
                  checked={hours[dayType].closed}
                  onChange={(e) => updateDay(dayType, { closed: e.target.checked })}
                  disabled={hoursSaving}
                />
                Cerrado
              </label>
              {!hours[dayType].closed && (
                <>
                  <Field
                    label="Desde"
                    type="time"
                    value={hours[dayType].startTime}
                    onChange={(e) => updateDay(dayType, { startTime: e.target.value })}
                    disabled={hoursSaving}
                  />
                  <Field
                    label="Hasta"
                    type="time"
                    value={hours[dayType].endTime}
                    onChange={(e) => updateDay(dayType, { endTime: e.target.value })}
                    disabled={hoursSaving}
                  />
                </>
              )}
            </div>
          ))}
          <Button type="submit" loading={hoursSaving}>
            Guardar horarios
          </Button>
        </form>
        {hoursError && <Alert tone="error">{hoursError}</Alert>}
        {hoursSuccess && <Alert tone="success">{hoursSuccess}</Alert>}
      </section>
    </div>
  )
}
