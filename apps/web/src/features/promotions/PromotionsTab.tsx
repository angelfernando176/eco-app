import { useEffect, useState } from 'react'
import { Alert, Button, Card, ConfirmDialog, Modal } from '../../ui'
import type { BusinessTabProps } from '../businesses/tabTypes'
import { listProducts } from '../catalog/api'
import type { Product } from '../catalog/types'
import SubscriptionCallToAction from '../subscriptions/SubscriptionCallToAction'
import { createPromotion, listPromotions, setPromotionStatus } from './api'
import PromotionForm from './PromotionForm'
import type { Promotion, PromotionInput } from './types'

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', timeStyle: 'short' })

/**
 * `status==='active'` always means currently within its date window: the
 * server (list_business_promotions_web, 0028_promotions_expiry.sql)
 * auto-expires any lapsed `active` row before returning it. This label stays
 * defensive anyway, so a stale client never shows "Activa" for a promotion
 * whose `end_at` already passed, and distinguishes "never activated"
 * (Inactiva) from "its window ended" (Vencida) for the owner.
 */
function promotionStatusLabel(promotion: Pick<Promotion, 'status' | 'endAt'>): string {
  if (promotion.status === 'active') return 'Activa'
  return new Date(promotion.endAt) <= new Date() ? 'Vencida' : 'Inactiva'
}

const NO_SUBSCRIPTION_ACTIVATE_MESSAGE = (
  <div className="stack stack--sm">
    <p>
      Esta promoción no se va a poder desactivar ni editar manualmente una vez activa: se desactiva
      sola cuando termine el período que indicaste.
    </p>
    <p>Con una suscripción activa podés:</p>
    <ul>
      <li>Poner promociones a todos tus productos a la vez.</li>
      <li>Actualizar promociones ya creadas.</li>
      <li>Desactivarlas cuando quieras.</li>
    </ul>
  </div>
)

export default function PromotionsTab({ business, isAdmin, hasActiveSubscription, plan }: BusinessTabProps) {
  const [enlargedImage, setEnlargedImage] = useState<string | null>(null)
  const [products, setProducts] = useState<Product[]>([])
  const [promotions, setPromotions] = useState<Promotion[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [formBusy, setFormBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const [statusBusyId, setStatusBusyId] = useState<string | null>(null)
  const [statusError, setStatusError] = useState<string | null>(null)
  const [confirmActivating, setConfirmActivating] = useState<Promotion | null>(null)

  const canDeactivate = isAdmin || plan.canDeactivatePromotions

  function reload() {
    setLoading(true)
    setLoadError(null)
    return Promise.all([listProducts(business.id), listPromotions(business.id)])
      .then(([loadedProducts, loadedPromotions]) => {
        setProducts(loadedProducts)
        setPromotions(loadedPromotions)
      })
      .catch((err) => setLoadError(err instanceof Error ? err.message : 'No se pudieron cargar las promociones.'))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business.id])

  const productNameById = new Map(products.map((product) => [product.id, product.name]))

  async function handleCreate(input: PromotionInput, imageFile: File | null) {
    setFormError(null)
    setFormBusy(true)
    try {
      const created = await createPromotion(business.id, input, imageFile)
      setPromotions((prev) => [created, ...prev])
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo crear la promoción.')
    } finally {
      setFormBusy(false)
    }
  }

  async function applyStatusChange(promotion: Promotion, active: boolean) {
    setStatusError(null)
    setStatusBusyId(promotion.id)
    try {
      const updated = await setPromotionStatus(promotion.id, active)
      setPromotions((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'No se pudo actualizar la promoción.')
    } finally {
      setStatusBusyId(null)
    }
  }

  function handleActivateClick(promotion: Promotion) {
    if (isAdmin || hasActiveSubscription) {
      void applyStatusChange(promotion, true)
      return
    }
    setConfirmActivating(promotion)
  }

  function handleConfirmActivate() {
    if (!confirmActivating) return
    const promotion = confirmActivating
    setConfirmActivating(null)
    void applyStatusChange(promotion, true)
  }

  if (loading) {
    return (
      <div className="stack stack--sm stack--center">
        <span className="spinner spinner--lg" aria-hidden="true" />
        <p>Cargando…</p>
      </div>
    )
  }

  if (loadError) {
    return <Alert tone="error">{loadError}</Alert>
  }

  return (
    <div className="stack">
      {products.length === 0 ? (
        <Alert tone="info">Creá un producto en la pestaña "Producto" antes de armar una promoción.</Alert>
      ) : (
        <Card>
          <h3 className="form-section__title">Nueva promoción</h3>
          <PromotionForm products={products} busy={formBusy} error={formError} onSubmit={handleCreate} />
        </Card>
      )}

      {statusError && <Alert tone="error">{statusError}</Alert>}

      {promotions.length === 0 ? (
        <Alert tone="info">Todavía no creaste ninguna promoción.</Alert>
      ) : (
        <div className="stack">
          {promotions.map((promotion) => {
            const busy = statusBusyId === promotion.id
            return (
              <Card key={promotion.id}>
                <div className="promotion-card">
                  <div className="stack stack--sm promotion-card__info">
                    <div className="cluster" style={{ justifyContent: 'space-between' }}>
                      <strong>{productNameById.get(promotion.productId) ?? 'Producto eliminado'}</strong>
                      <span className="tag">{promotionStatusLabel(promotion)}</span>
                    </div>
                    <span className="field__hint">Código: {promotion.externalCode}</span>
                    <span className="field__hint">
                      {DATE_TIME_FORMATTER.format(new Date(promotion.startAt))} —{' '}
                      {DATE_TIME_FORMATTER.format(new Date(promotion.endAt))}
                    </span>
                    <p>{promotion.description}</p>
                    <div className="cluster">
                      {promotion.status === 'inactive' ? (
                        <Button type="button" disabled={busy} onClick={() => handleActivateClick(promotion)}>
                          Activar promoción
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={busy || !canDeactivate}
                          onClick={() => applyStatusChange(promotion, false)}
                        >
                          Desactivar promoción
                        </Button>
                      )}
                      {promotion.status === 'active' && !canDeactivate && (
                        <span className="field__hint">
                          Se desactiva sola al terminar el período.{' '}
                          <SubscriptionCallToAction hasActiveSubscription={hasActiveSubscription} />
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="promotion-card__media">
                    {promotion.imagePath ? (
                      <button
                        type="button"
                        className="media-preview__thumb-button"
                        onClick={() => setEnlargedImage(promotion.imagePath)}
                      >
                        <img className="media-preview__image" src={promotion.imagePath} alt={promotion.description} />
                      </button>
                    ) : (
                      <span className="media-preview__placeholder">Vista previa</span>
                    )}
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      <ConfirmDialog
        open={confirmActivating !== null}
        title="Activar promoción"
        message={NO_SUBSCRIPTION_ACTIVATE_MESSAGE}
        confirmLabel="Activar de todos modos"
        onConfirm={handleConfirmActivate}
        onCancel={() => setConfirmActivating(null)}
      />

      <Modal open={enlargedImage !== null} title="Imagen de la promoción" onClose={() => setEnlargedImage(null)}>
        {enlargedImage && <img className="media-preview__enlarged" src={enlargedImage} alt="Imagen de la promoción ampliada" />}
      </Modal>
    </div>
  )
}
