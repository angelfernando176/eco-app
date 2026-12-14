import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Alert, Button, Field, FileInput, Modal } from '../../ui'
import {
  effectiveSubscriptionPrice,
  getMySubscriptionSummary,
  listSubscriptionPrices,
  requestSubscription,
  type MySubscriptionSummary,
  type SubscriptionDurationMonths,
  type SubscriptionPrice,
} from './api'

interface SubscriptionReviewPopupProps {
  open: boolean
  onClose: () => void
}

const SUCCESS_AUTOCLOSE_MS = 1500

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat('es-EC', {
  dateStyle: 'short',
  timeStyle: 'short',
})

function formatDateTime(value: string | null): string {
  if (!value) return '—'
  return DATE_TIME_FORMATTER.format(new Date(value))
}

function periodLabel(months: SubscriptionDurationMonths): string {
  return months === 1 ? '1 mes' : months === 6 ? '6 meses' : '12 meses'
}

function mapRequestSubscriptionError(message: string): string {
  if (message.includes('duración de suscripción inválida')) return 'Seleccioná una duración de suscripción válida.'
  if (message.includes('comprobante de pago es obligatorio')) return 'Subí el comprobante de pago.'
  if (message.includes('ya existe una solicitud de suscripción pendiente')) return 'Ya tenés una solicitud de renovación pendiente.'
  return message
}

/** "Revisar suscripción" popup (Image#1): activation/validity dates + renewal request. */
export default function SubscriptionReviewPopup({ open, onClose }: SubscriptionReviewPopupProps) {
  const [summary, setSummary] = useState<MySubscriptionSummary | null>(null)
  const [prices, setPrices] = useState<SubscriptionPrice[]>([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [months, setMonths] = useState<'' | SubscriptionDurationMonths>('')
  const [file, setFile] = useState<File | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const autoCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!open) return
    setLoading(true)
    setLoadError(null)
    Promise.all([getMySubscriptionSummary(), listSubscriptionPrices()])
      .then(([loadedSummary, loadedPrices]) => {
        setSummary(loadedSummary)
        setPrices(loadedPrices)
      })
      .catch((err) => setLoadError(err instanceof Error ? err.message : 'No se pudo cargar la suscripción.'))
      .finally(() => setLoading(false))
  }, [open])

  useEffect(() => {
    return () => {
      if (autoCloseTimer.current) clearTimeout(autoCloseTimer.current)
    }
  }, [])

  function handleClose() {
    if (autoCloseTimer.current) clearTimeout(autoCloseTimer.current)
    setMonths('')
    setFile(null)
    setError(null)
    setSuccess(null)
    onClose()
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSuccess(null)

    if (!months) {
      setError('Seleccioná la duración de la renovación.')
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
      setSuccess('Tu solicitud de renovación fue enviada correctamente.')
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
        {loading && <p>Cargando…</p>}
        {loadError && <Alert tone="error">{loadError}</Alert>}

        {!loading && !loadError && summary && (
          <>
            <p>Fecha de activación: {formatDateTime(summary.activatedAt)}</p>
            <p>Vigencia: {formatDateTime(summary.expiresAt)}</p>

            <p>¿Desea renovar su suscripción?</p>
            <div>
              <p>Puede solicitar la renovación de la suscripción por 1 mes, 6 meses o un año, por tan solo:</p>
              <ul>
                {prices.map((price) => (
                  <li key={price.periodoMeses}>
                    {periodLabel(price.periodoMeses)}: ${effectiveSubscriptionPrice(price)}
                  </li>
                ))}
              </ul>
            </div>

            <form className="stack" onSubmit={handleSubmit}>
              <p>Cargue el comprobante de depósito o comprobante de transferencia y de clic en el botón "Enviar solicitud"</p>

              <Field
                as="select"
                label="Indique el tiempo de suscripción"
                value={months}
                disabled={submitting}
                onChange={(e) => setMonths(e.target.value ? (Number(e.target.value) as SubscriptionDurationMonths) : '')}
              >
                <option value="">Seleccioná una duración</option>
                {prices.map((price) => (
                  <option key={price.periodoMeses} value={price.periodoMeses}>
                    {periodLabel(price.periodoMeses)} — ${effectiveSubscriptionPrice(price)}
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
          </>
        )}
      </div>
    </Modal>
  )
}
