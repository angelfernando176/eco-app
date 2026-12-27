import { useEffect, useState } from 'react'
import { Alert, Button, Card, Field, PageHeader, Tabs, type TabItem } from '../../ui'
import { fetchPlanLimitsByPlan, updatePlanLimits } from './api'
import type { PlanLimits } from './limits'

type Plan = 'free' | 'subscribed' | 'admin'

const PLAN_LABELS: Record<Plan, string> = {
  free: 'Free',
  subscribed: 'Suscripto',
  admin: 'Administrador',
}

const PLAN_ORDER: Plan[] = ['free', 'subscribed', 'admin']

interface RowFormState {
  businesses: string
  products: string
  imagesPerProduct: string
  videosPerBusiness: string
  skills: string
  canUploadLogo: boolean
  canManageImages: boolean
  canManageVideos: boolean
  canMarkPrimarySecondary: boolean
  busy: boolean
  error: string | null
  success: boolean
}

type FormState = Partial<Record<Plan, RowFormState>>

function numberToText(value: number | null): string {
  return value === null ? '' : String(value)
}

function toRowForm(limits: PlanLimits): RowFormState {
  return {
    businesses: numberToText(limits.businesses),
    products: numberToText(limits.products),
    imagesPerProduct: numberToText(limits.imagesPerProduct),
    videosPerBusiness: numberToText(limits.videosPerBusiness),
    skills: numberToText(limits.skills),
    canUploadLogo: limits.canUploadLogo,
    canManageImages: limits.canManageImages,
    canManageVideos: limits.canManageVideos,
    canMarkPrimarySecondary: limits.canMarkPrimarySecondary,
    busy: false,
    error: null,
    success: false,
  }
}

const NUMERIC_FIELDS = ['businesses', 'products', 'imagesPerProduct', 'videosPerBusiness', 'skills'] as const
type NumericField = (typeof NUMERIC_FIELDS)[number]

const NUMERIC_FIELD_LABELS: Record<NumericField, string> = {
  businesses: 'Negocios',
  products: 'Productos',
  imagesPerProduct: 'Imágenes por producto',
  videosPerBusiness: 'Videos por negocio',
  skills: 'Skills',
}

const BOOLEAN_FIELDS = ['canUploadLogo', 'canManageImages', 'canManageVideos', 'canMarkPrimarySecondary'] as const
type BooleanField = (typeof BOOLEAN_FIELDS)[number]

const BOOLEAN_FIELD_LABELS: Record<BooleanField, string> = {
  canUploadLogo: 'Puede subir logo',
  canManageImages: 'Puede gestionar imágenes',
  canManageVideos: 'Puede gestionar videos',
  canMarkPrimarySecondary: 'Puede marcar principal/secundario',
}

/** Parses an optional non-negative integer field; blank means unlimited (null). Returns `undefined` on invalid input. */
function parseOptionalNonNegativeInt(value: string): number | null | undefined {
  const trimmed = value.trim()
  if (trimmed === '') return null
  if (!/^\d+$/.test(trimmed)) return undefined
  return Number(trimmed)
}

export default function PlanLimitsPage() {
  const [plans, setPlans] = useState<Plan[]>([])
  const [forms, setForms] = useState<FormState | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  // Each plan used to render as its own full card, stacked one under the other — three long
  // cards forced a lot of scrolling. One tab per plan shows a single card at a time instead.
  const [activeTab, setActiveTab] = useState<Plan>('free')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setLoadError(null)
    fetchPlanLimitsByPlan()
      .then((byPlan) => {
        if (cancelled) return
        const orderedPlans = PLAN_ORDER.filter((plan) => byPlan[plan])
        setPlans(orderedPlans)
        setForms(
          Object.fromEntries(orderedPlans.map((plan) => [plan, toRowForm(byPlan[plan]!)])) as FormState,
        )
      })
      .catch((err) => {
        if (cancelled) return
        setLoadError(err instanceof Error ? err.message : 'No se pudieron cargar los límites de plan.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  function updateNumericField(plan: Plan, field: NumericField, value: string) {
    setForms((prev) => {
      if (!prev?.[plan]) return prev
      return { ...prev, [plan]: { ...prev[plan], [field]: value, error: null, success: false } }
    })
  }

  function updateBooleanField(plan: Plan, field: BooleanField, value: boolean) {
    setForms((prev) => {
      if (!prev?.[plan]) return prev
      return { ...prev, [plan]: { ...prev[plan], [field]: value, error: null, success: false } }
    })
  }

  async function handleSave(plan: Plan) {
    if (!forms?.[plan]) return
    const row = forms[plan]

    const parsedNumbers: Partial<Record<NumericField, number | null>> = {}
    for (const field of NUMERIC_FIELDS) {
      const parsed = parseOptionalNonNegativeInt(row[field])
      if (parsed === undefined) {
        setForms((prev) =>
          prev?.[plan]
            ? { ...prev, [plan]: { ...prev[plan], error: `${NUMERIC_FIELD_LABELS[field]} debe ser un número entero mayor o igual a 0, o vacío (sin límite).` } }
            : prev,
        )
        return
      }
      parsedNumbers[field] = parsed
    }

    setForms((prev) => (prev?.[plan] ? { ...prev, [plan]: { ...prev[plan], busy: true, error: null, success: false } } : prev))
    try {
      await updatePlanLimits(plan, {
        businesses: parsedNumbers.businesses,
        products: parsedNumbers.products,
        imagesPerProduct: parsedNumbers.imagesPerProduct,
        videosPerBusiness: parsedNumbers.videosPerBusiness,
        skills: parsedNumbers.skills,
        canUploadLogo: row.canUploadLogo,
        canManageImages: row.canManageImages,
        canManageVideos: row.canManageVideos,
        canMarkPrimarySecondary: row.canMarkPrimarySecondary,
      })
      setForms((prev) => (prev?.[plan] ? { ...prev, [plan]: { ...prev[plan], busy: false, success: true } } : prev))
    } catch (err) {
      setForms((prev) =>
        prev?.[plan]
          ? {
              ...prev,
              [plan]: {
                ...prev[plan],
                busy: false,
                error: err instanceof Error ? err.message : 'No se pudieron guardar los límites.',
              },
            }
          : prev,
      )
    }
  }

  const effectiveTab: Plan | null = plans.includes(activeTab) ? activeTab : (plans[0] ?? null)
  const activeRow = effectiveTab && forms ? forms[effectiveTab] : undefined
  const tabs: TabItem[] = plans.map((plan) => ({ id: plan, label: PLAN_LABELS[plan] ?? plan }))

  return (
    <div className="page__content">
      <PageHeader title="Límites de plan" subtitle="Administrá los límites de catálogo y permisos de cada plan. Dejar un campo numérico vacío significa sin límite." />

      {loading && (
        <div className="stack stack--sm stack--center">
          <span className="spinner spinner--lg" aria-hidden="true" />
          <p>Cargando límites de plan…</p>
        </div>
      )}

      {!loading && loadError && <Alert tone="error">{loadError}</Alert>}

      {!loading && !loadError && forms && effectiveTab && activeRow && (
        <Tabs tabs={tabs} activeId={effectiveTab} onChange={(id) => setActiveTab(id as Plan)}>
          <Card className="stack">
            {activeRow.error && <Alert tone="error">{activeRow.error}</Alert>}
            {activeRow.success && <Alert tone="success">Límites guardados.</Alert>}

            {NUMERIC_FIELDS.map((field) => (
              <Field
                key={field}
                label={`${NUMERIC_FIELD_LABELS[field]} (vacío = sin límite)`}
                type="number"
                min={0}
                step={1}
                value={activeRow[field]}
                onChange={(e) => updateNumericField(effectiveTab, field, e.target.value)}
              />
            ))}

            <div className="cluster">
              {BOOLEAN_FIELDS.map((field) => (
                <label key={field} className="checkbox-field">
                  <input
                    type="checkbox"
                    checked={activeRow[field]}
                    onChange={(e) => updateBooleanField(effectiveTab, field, e.target.checked)}
                  />
                  {BOOLEAN_FIELD_LABELS[field]}
                </label>
              ))}
            </div>

            <Button type="button" onClick={() => handleSave(effectiveTab)} loading={activeRow.busy}>
              Guardar
            </Button>
          </Card>
        </Tabs>
      )}
    </div>
  )
}
