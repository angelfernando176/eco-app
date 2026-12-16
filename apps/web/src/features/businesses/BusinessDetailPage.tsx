import { useEffect, useMemo, useState } from 'react'
import type { Business, User } from '@eco/shared'
import { Alert, Button, PageHeader, Tabs, type TabItem } from '../../ui'
import AppointmentsTab from '../appointments/AppointmentsTab'
import MenuTab from '../catalog/MenuTab'
import RatingsTab from '../catalog/RatingsTab'
import SkillsTab from '../catalog/SkillsTab'
import VideosTab from '../catalog/VideosTab'
import type { PlanLimits } from '../plan/limits'
import { getPlanLimits } from '../plan/rules'
import PromotionsTab from '../promotions/PromotionsTab'
import { getBusiness } from './api'
import BusinessForm from './BusinessForm'
import ConfigTab from './ConfigTab'

const CREATE_FIRST_HINT = 'Guardá el negocio para habilitar esta pestaña.'

interface BusinessDetailPageProps {
  profile: User
  isAdmin: boolean
  hasActiveSubscription: boolean
  planLimitsByPlan: Record<string, PlanLimits>
  businessId: string | null
  onBack: () => void
}

export default function BusinessDetailPage({
  profile,
  isAdmin,
  hasActiveSubscription,
  planLimitsByPlan,
  businessId,
  onBack,
}: BusinessDetailPageProps) {
  const [currentId, setCurrentId] = useState<string | null>(businessId)
  const [activeTab, setActiveTab] = useState('info')
  const [business, setBusiness] = useState<Business | null>(null)
  const [loading, setLoading] = useState(currentId !== null)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (!currentId) {
      setBusiness(null)
      setLoading(false)
      setLoadError(null)
      return
    }
    let cancelled = false
    setLoading(true)
    setLoadError(null)
    getBusiness(currentId)
      .then((loaded) => {
        if (!cancelled) setBusiness(loaded)
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : 'No se pudo cargar el negocio.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [currentId])

  const isCreate = currentId === null
  const plan = useMemo(
    () => getPlanLimits({ isAdmin, hasActiveSubscription }, planLimitsByPlan),
    [isAdmin, hasActiveSubscription, planLimitsByPlan],
  )

  const tabs: TabItem[] = [
    { id: 'info', label: 'Información' },
    {
      id: 'menu',
      label: 'Producto',
      disabled: isCreate,
      disabledHint: isCreate ? CREATE_FIRST_HINT : undefined,
    },
    {
      id: 'videos',
      label: 'Videos',
      disabled: isCreate,
      disabledHint: isCreate ? CREATE_FIRST_HINT : undefined,
    },
    {
      id: 'promotions',
      label: 'Promociones',
      disabled: isCreate,
      disabledHint: isCreate ? CREATE_FIRST_HINT : undefined,
    },
    {
      id: 'appointments',
      label: 'Citas',
      disabled: isCreate,
      disabledHint: isCreate ? CREATE_FIRST_HINT : undefined,
    },
    {
      id: 'skills',
      label: 'Skills',
      disabled: isCreate,
      disabledHint: isCreate ? CREATE_FIRST_HINT : undefined,
    },
    {
      id: 'ratings',
      label: 'Calificaciones',
      disabled: isCreate,
      disabledHint: isCreate ? CREATE_FIRST_HINT : undefined,
    },
    {
      id: 'config',
      label: 'Configuración',
      disabled: isCreate,
      disabledHint: isCreate ? CREATE_FIRST_HINT : undefined,
    },
  ]

  return (
    <div className="page__content page__content--wide">
      <PageHeader
        title={isCreate ? 'Crear negocio' : 'Editar negocio'}
        actions={
          <Button type="button" variant="secondary" onClick={onBack}>
            Volver al listado
          </Button>
        }
      />

      {loading && (
        <div className="stack stack--sm stack--center">
          <span className="spinner spinner--lg" aria-hidden="true" />
          <p>Cargando…</p>
        </div>
      )}

      {!loading && loadError && <Alert tone="error">{loadError}</Alert>}

      {!loading && !loadError && (
        <Tabs tabs={tabs} activeId={activeTab} onChange={setActiveTab}>
          {activeTab === 'info' && (
            <BusinessForm
              profile={profile}
              isAdmin={isAdmin}
              plan={plan}
              business={business}
              hasActiveSubscription={hasActiveSubscription}
              onCreated={(created) => {
                setCurrentId(created.id)
                setBusiness(created)
              }}
              onUpdated={(updated) => setBusiness(updated)}
            />
          )}
          {activeTab === 'menu' && business && (
            <MenuTab business={business} plan={plan} isAdmin={isAdmin} hasActiveSubscription={hasActiveSubscription} />
          )}
          {activeTab === 'videos' && business && (
            <VideosTab business={business} plan={plan} isAdmin={isAdmin} hasActiveSubscription={hasActiveSubscription} />
          )}
          {activeTab === 'promotions' && business && (
            <PromotionsTab business={business} plan={plan} isAdmin={isAdmin} hasActiveSubscription={hasActiveSubscription} />
          )}
          {activeTab === 'appointments' && business && (
            <AppointmentsTab business={business} plan={plan} isAdmin={isAdmin} hasActiveSubscription={hasActiveSubscription} />
          )}
          {activeTab === 'skills' && business && (
            <SkillsTab business={business} plan={plan} isAdmin={isAdmin} hasActiveSubscription={hasActiveSubscription} />
          )}
          {activeTab === 'ratings' && business && (
            <RatingsTab business={business} plan={plan} isAdmin={isAdmin} hasActiveSubscription={hasActiveSubscription} />
          )}
          {activeTab === 'config' && business && <ConfigTab business={business} />}
        </Tabs>
      )}
    </div>
  )
}
