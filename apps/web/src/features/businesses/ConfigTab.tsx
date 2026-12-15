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

  const [durationOptions, setDurationOptions] = useState<AppointmentDurationOption[]>([])
  const [durationMinutes, setDurationMinutes] = useState<number>(30)

  const [hours, setHours] = useState<Record<DayType, DayHoursState>>({
    weekday: defaultDayState(),
    saturday: defaultDayState(),
    sunday: defaultDayState(),
    holiday: defaultDayState(),
  })

  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null)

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

  async function handleSaveDuration() {
    await setAppointmentDurationMinutes(business.id, durationMinutes)
  }

  async function handleSaveOperators() {
    const count = Number(operatorCountInput)
    if (!Number.isInteger(count) || count < 1 || count > 50) {
      throw new Error('Ingresá un número entero entre 1 y 50.')
    }
    await setOperatorCount(business.id, count)
  }

  async function handleSaveHours() {
    const payload: BusinessHoursEntry[] = []
    for (const dayType of DAY_TYPES) {
      const day = hours[dayType]
      if (day.closed) {
        payload.push({ dayType, startTime: null, endTime: null })
        continue
      }
      if (!day.startTime || !day.endTime) {
        throw new Error(`Completá la hora de inicio y fin de ${DAY_LABELS[dayType]}, o marcalo como cerrado.`)
      }
      if (day.startTime >= day.endTime) {
        throw new Error(`En ${DAY_LABELS[dayType]}, la hora de inicio debe ser anterior a la de fin.`)
      }
      payload.push({ dayType, startTime: day.startTime, endTime: day.endTime })
    }
    await saveBusinessHours(business.id, payload)
  }

  async function handleSaveAll(event: FormEvent) {
    event.preventDefault()
    setSaveError(null)
    setSaveSuccess(null)
    setSaving(true)

    const errors: string[] = []
    for (const save of [handleSaveDuration, handleSaveOperators, handleSaveHours]) {
      try {
        await save()
      } catch (err) {
        errors.push(err instanceof Error ? err.message : 'No se pudo guardar la configuración.')
      }
    }

    setSaving(false)
    if (errors.length > 0) {
      setSaveError(errors.join(' '))
    } else {
      setSaveSuccess('Configuración guardada.')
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
    <form className="stack" onSubmit={handleSaveAll}>
      <section className="form-section">
        <h3 className="form-section__title">Duración de la cita</h3>
        <div className="cluster">
          <Field
            as="select"
            label="Tiempo que dura en atender la cita"
            value={durationMinutes}
            onChange={(e) => setDurationMinutes(Number(e.target.value))}
            disabled={saving}
          >
            {durationOptions.map((option) => (
              <option key={option.minutes} value={option.minutes}>
                {option.label}
              </option>
            ))}
          </Field>
        </div>
      </section>

      <section className="form-section">
        <h3 className="form-section__title">Operarios</h3>
        <div className="cluster">
          <Field
            label="Cantidad de operarios"
            type="number"
            min={1}
            max={50}
            value={operatorCountInput}
            onChange={(e) => setOperatorCountInput(e.target.value)}
            disabled={saving}
          />
        </div>
      </section>

      <section className="form-section">
        <h3 className="form-section__title">Horario de atención</h3>
        <div className="stack">
          {DAY_TYPES.map((dayType) => (
            <div key={dayType} className="cluster">
              <span className="form-section__title">{DAY_LABELS[dayType]}</span>
              <label className="cluster">
                <input
                  type="checkbox"
                  checked={hours[dayType].closed}
                  onChange={(e) => updateDay(dayType, { closed: e.target.checked })}
                  disabled={saving}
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
                    disabled={saving}
                  />
                  <Field
                    label="Hasta"
                    type="time"
                    value={hours[dayType].endTime}
                    onChange={(e) => updateDay(dayType, { endTime: e.target.value })}
                    disabled={saving}
                  />
                </>
              )}
            </div>
          ))}
        </div>
      </section>

      <div className="cluster">
        <Button type="submit" loading={saving}>
          Guardar
        </Button>
      </div>
      {saveError && <Alert tone="error">{saveError}</Alert>}
      {saveSuccess && <Alert tone="success">{saveSuccess}</Alert>}
    </form>
  )
}
