import { useEffect, useState } from 'react'
import { Alert, Button, DataTable, Field, Modal, type DataTableColumn } from '../../ui'
import type { BusinessTabProps } from '../businesses/tabTypes'
import { listAppointments, rescheduleAppointment } from './api'
import type { Appointment } from './types'

const DATE_FORMATTER = new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium' })

function formatDate(dateIso: string): string {
  return DATE_FORMATTER.format(new Date(`${dateIso}T00:00:00`))
}

function statusLabel(status: Appointment['status']): string {
  return status === 'confirmed' ? 'Confirmada' : 'Pendiente de aceptación'
}

export default function AppointmentsTab({ business }: BusinessTabProps) {
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [editing, setEditing] = useState<Appointment | null>(null)
  const [newDate, setNewDate] = useState('')
  const [newTime, setNewTime] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  function reload() {
    setLoading(true)
    setLoadError(null)
    return listAppointments(business.id)
      .then(setAppointments)
      .catch((err) => setLoadError(err instanceof Error ? err.message : 'No se pudieron cargar las citas.'))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business.id])

  function openEdit(appointment: Appointment) {
    setEditing(appointment)
    setNewDate(appointment.appointmentDate)
    setNewTime(appointment.startTime.slice(0, 5))
    setSaveError(null)
  }

  async function handleSave() {
    if (!editing) return
    setSaving(true)
    setSaveError(null)
    try {
      await rescheduleAppointment(editing.id, newDate, newTime)
      setEditing(null)
      await reload()
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'No se pudo reprogramar la cita.')
    } finally {
      setSaving(false)
    }
  }

  const columns: DataTableColumn<Appointment>[] = [
    { key: 'date', header: 'Fecha', render: (row) => formatDate(row.appointmentDate) },
    { key: 'time', header: 'Hora', render: (row) => row.startTime.slice(0, 5) },
    { key: 'customer', header: 'Cliente', render: (row) => row.customerName },
    { key: 'description', header: 'Descripción', render: (row) => row.description },
    { key: 'status', header: 'Estado', render: (row) => statusLabel(row.status) },
  ]

  return (
    <div className="stack stack--md">
      {loadError && <Alert tone="error">{loadError}</Alert>}

      <DataTable
        columns={columns}
        rows={appointments}
        rowKey={(row) => row.id}
        loading={loading}
        emptyMessage="Este negocio aún no tiene citas."
        rowActions={(row) => (
          <Button type="button" variant="secondary" onClick={() => openEdit(row)}>
            Reprogramar
          </Button>
        )}
      />

      <Modal open={editing !== null} title="Reprogramar cita" onClose={() => setEditing(null)}>
        <div className="stack stack--md">
          {saveError && <Alert tone="error">{saveError}</Alert>}
          <Field label="Fecha" type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} />
          <Field label="Hora" type="time" value={newTime} onChange={(e) => setNewTime(e.target.value)} />
          <Button type="button" onClick={() => void handleSave()} disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar'}
          </Button>
        </div>
      </Modal>
    </div>
  )
}
