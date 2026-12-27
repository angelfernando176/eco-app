import { useEffect, useState } from 'react'
import { Alert, Button, Card, Field, PageHeader, Tabs, type TabItem } from '../../ui'
import {
  listSubscriptionPrices,
  updateSubscriptionPrice,
  type SubscriptionDurationMonths,
  type SubscriptionPrice,
} from './api'

const PERIOD_LABELS: Record<SubscriptionDurationMonths, string> = {
  1: '1 mes',
  6: '6 meses',
  12: '12 meses',
}

interface RowFormState {
  precioNormal: string
  precioPromocional: string
  fechaExpiracionPromo: string
  busy: boolean
  error: string | null
  success: boolean
}

type FormState = Record<SubscriptionDurationMonths, RowFormState>

/** Converts a timestamptz ISO string to the value a `datetime-local` input expects (no timezone, minute precision). */
function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function fromDatetimeLocalValue(value: string): string | null {
  if (!value) return null
  return new Date(value).toISOString()
}

function toRowForm(price: SubscriptionPrice): RowFormState {
  return {
    precioNormal: String(price.precioNormal),
    precioPromocional: price.precioPromocional === null ? '' : String(price.precioPromocional),
    fechaExpiracionPromo: toDatetimeLocalValue(price.fechaExpiracionPromo),
    busy: false,
    error: null,
    success: false,
  }
}

export default function SubscriptionPricesPage() {
  const [prices, setPrices] = useState<SubscriptionPrice[]>([])
  const [forms, setForms] = useState<FormState | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  // Each period used to render as its own full card, stacked one under the other — three long
  // cards forced a lot of scrolling. One tab per period shows a single card at a time instead.
  const [activeTab, setActiveTab] = useState<SubscriptionDurationMonths>(1)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setLoadError(null)
    listSubscriptionPrices()
      .then((result) => {
        if (cancelled) return
        setPrices(result)
        setForms(
          Object.fromEntries(result.map((price) => [price.periodoMeses, toRowForm(price)])) as FormState,
        )
      })
      .catch((err) => {
        if (cancelled) return
        setLoadError(err instanceof Error ? err.message : 'No se pudieron cargar los precios.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  function updateRowField(periodoMeses: SubscriptionDurationMonths, field: keyof RowFormState, value: string) {
    setForms((prev) => {
      if (!prev) return prev
      return {
        ...prev,
        [periodoMeses]: { ...prev[periodoMeses], [field]: value, error: null, success: false },
      }
    })
  }

  async function handleSave(periodoMeses: SubscriptionDurationMonths) {
    if (!forms) return
    const row = forms[periodoMeses]

    const precioNormal = Number(row.precioNormal)
    if (!Number.isFinite(precioNormal) || precioNormal < 0) {
      setForms((prev) => (prev ? { ...prev, [periodoMeses]: { ...prev[periodoMeses], error: 'El precio normal debe ser un número mayor o igual a 0.' } } : prev))
      return
    }

    let precioPromocional: number | null = null
    if (row.precioPromocional.trim() !== '') {
      precioPromocional = Number(row.precioPromocional)
      if (!Number.isFinite(precioPromocional) || precioPromocional < 0) {
        setForms((prev) => (prev ? { ...prev, [periodoMeses]: { ...prev[periodoMeses], error: 'El precio promocional debe ser un número mayor o igual a 0.' } } : prev))
        return
      }
    }

    setForms((prev) => (prev ? { ...prev, [periodoMeses]: { ...prev[periodoMeses], busy: true, error: null, success: false } } : prev))
    try {
      await updateSubscriptionPrice(periodoMeses, {
        precioNormal,
        precioPromocional,
        fechaExpiracionPromo: fromDatetimeLocalValue(row.fechaExpiracionPromo),
      })
      setForms((prev) => (prev ? { ...prev, [periodoMeses]: { ...prev[periodoMeses], busy: false, success: true } } : prev))
    } catch (err) {
      setForms((prev) =>
        prev
          ? {
              ...prev,
              [periodoMeses]: {
                ...prev[periodoMeses],
                busy: false,
                error: err instanceof Error ? err.message : 'No se pudo guardar el precio.',
              },
            }
          : prev,
      )
    }
  }

  return (
    <div className="page__content">
      <PageHeader title="Precios de suscripción" subtitle="Administrá el precio normal, el precio promocional y su vigencia para cada período." />

      {loading && (
        <div className="stack stack--sm stack--center">
          <span className="spinner spinner--lg" aria-hidden="true" />
          <p>Cargando precios…</p>
        </div>
      )}

      {!loading && loadError && <Alert tone="error">{loadError}</Alert>}

      {!loading && !loadError && forms && prices.length > 0 && (() => {
        const firstPeriod = prices[0]?.periodoMeses
        if (firstPeriod === undefined) return null
        const effectiveTab = prices.some((p) => p.periodoMeses === activeTab) ? activeTab : firstPeriod
        const activeRow = forms[effectiveTab]
        if (!activeRow) return null
        const tabs: TabItem[] = prices.map((price) => ({ id: String(price.periodoMeses), label: PERIOD_LABELS[price.periodoMeses] }))
        return (
          <Tabs tabs={tabs} activeId={String(effectiveTab)} onChange={(id) => setActiveTab(Number(id) as SubscriptionDurationMonths)}>
            <Card className="stack">
              {activeRow.error && <Alert tone="error">{activeRow.error}</Alert>}
              {activeRow.success && <Alert tone="success">Precio guardado.</Alert>}

              <Field
                label="Precio normal"
                type="number"
                min={0}
                step="0.01"
                value={activeRow.precioNormal}
                onChange={(e) => updateRowField(effectiveTab, 'precioNormal', e.target.value)}
              />

              <Field
                label="Precio promocional (opcional)"
                type="number"
                min={0}
                step="0.01"
                value={activeRow.precioPromocional}
                onChange={(e) => updateRowField(effectiveTab, 'precioPromocional', e.target.value)}
              />

              <Field
                label="Fecha de expiración de la promoción (opcional)"
                type="datetime-local"
                value={activeRow.fechaExpiracionPromo}
                onChange={(e) => updateRowField(effectiveTab, 'fechaExpiracionPromo', e.target.value)}
              />

              <Button type="button" onClick={() => handleSave(effectiveTab)} loading={activeRow.busy}>
                Guardar
              </Button>
            </Card>
          </Tabs>
        )
      })()}
    </div>
  )
}
