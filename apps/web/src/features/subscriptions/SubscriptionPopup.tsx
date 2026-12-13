import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Alert, Button, Field, FileInput, InfoTooltip, Modal } from '../../ui'
import { requestSubscription, type SubscriptionDurationMonths } from './api'

interface SubscriptionPopupProps {
  open: boolean
  onClose: () => void
}

const BENEFITS_TEXT =
  'Al activar una suscripción vas a poder administrar hasta 7 negocios, cargar el logo de tu negocio, ' +
  'cargar productos con imágenes, cargar hasta 2 videos por negocio, cargar hasta 10 skills, administrar y ' +
  'eliminar las calificaciones negativas que recibas (hasta 10 eliminaciones por día), y volver a subir o ' +
  'eliminarlos cuando lo requiera.'

const LIMITS_TOOLTIP_LINES = [
  '• Fotos por producto: Cada foto puede tener el siguiente tamaño: 0,30 MB y el formato puede ser: WebP, JPEG, PNG, AVIF',
  '• Videos por negocio: Cada video puede tener el siguiente tamaño: 20 MB y el formato debe ser: Mp4',
]

const DURATION_OPTIONS: { months: SubscriptionDurationMonths; label: string }[] = [
  { months: 1, label: '1 mes — $10' },
  { months: 6, label: '6 meses — $50' },
  { months: 12, label: '12 meses — $70' },
]

const SUCCESS_AUTOCLOSE_MS = 1500

/** Maps the Postgres error messages raised by ECO.request_subscription into readable Spanish text. */
function mapRequestSubscriptionError(message: string): string {
  if (message.includes('duración de suscripción inválida')) return 'Seleccioná una duración de suscripción válida.'
  if (message.includes('comprobante de pago es obligatorio')) return 'Subí el comprobante de pago.'
  if (message.includes('ya tiene una suscripción activa')) return 'Ya tenés una suscripción activa.'
  if (message.includes('ya existe una solicitud de suscripción pendiente')) return 'Ya tenés una solicitud de suscripción pendiente.'
  return message
}

/** Self-service subscription request popup (S8): benefits, pricing, duration + receipt upload. */
export default function SubscriptionPopup({ open, onClose }: SubscriptionPopupProps) {
  const [months, setMonths] = useState<'' | SubscriptionDurationMonths>('')
  const [file, setFile] = useState<File | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const autoCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (autoCloseTimer.current) clearTimeout(autoCloseTimer.current)
    }
  }, [])

  function reset() {
    setMonths('')
    setFile(null)
    setError(null)
    setSuccess(null)
  }

  function handleClose() {
    if (autoCloseTimer.current) clearTimeout(autoCloseTimer.current)
    reset()
    onClose()
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSuccess(null)

    if (!months) {
      setError('Seleccioná la duración de la suscripción.')
      return
    }
    if (!file) {
      setError('Subí el comprobante de pago.')
      return
    }

    setSubmitting(true)
    try {
      await requestSubscription(months, file)
      setMonths('')
      setFile(null)
      setSuccess('Tu solicitud de suscripción fue enviada correctamente.')
      autoCloseTimer.current = setTimeout(() => {
        setSuccess(null)
        onClose()
      }, SUCCESS_AUTOCLOSE_MS)
    } catch (err) {
      setError(err instanceof Error ? mapRequestSubscriptionError(err.message) : 'No se pudo enviar la solicitud.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal open={open} title="Suscripción" onClose={handleClose}>
      <div className="stack">
        <p>
          {BENEFITS_TEXT}
          <InfoTooltip label="Límites de tamaño y formato de fotos y videos" lines={LIMITS_TOOLTIP_LINES} />
        </p>

        <div>
          <h4>Precios</h4>
          <ul>
            {DURATION_OPTIONS.map((option) => (
              <li key={option.months}>{option.label}</li>
            ))}
          </ul>
        </div>

        <form className="stack" onSubmit={handleSubmit}>
          <Field
            as="select"
            label="Duración"
            value={months}
            disabled={submitting}
            onChange={(e) => setMonths(e.target.value ? (Number(e.target.value) as SubscriptionDurationMonths) : '')}
          >
            <option value="">Seleccioná una duración</option>
            {DURATION_OPTIONS.map((option) => (
              <option key={option.months} value={option.months}>
                {option.label}
              </option>
            ))}
          </Field>

          <FileInput
            label={file ? file.name : 'Subir comprobante de pago'}
            accept="image/*,application/pdf"
            disabled={submitting}
            onFileSelected={setFile}
          />

          {error && <Alert tone="error">{error}</Alert>}
          {success && <Alert tone="success">{success}</Alert>}

          <Button type="submit" loading={submitting}>
            Enviar solicitud
          </Button>
        </form>
      </div>
    </Modal>
  )
}
