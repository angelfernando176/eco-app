import { useEffect, useState } from 'react'
import { Alert, Button, ConfirmDialog } from '../../ui'
import type { BusinessTabProps } from '../businesses/tabTypes'
import { deleteRating, listRatings } from '../ratings/api'
import type { Rating } from '../ratings/types'

const DATE_FORMATTER = new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', timeStyle: 'short' })

function isNegative(rating: number): boolean {
  return rating <= 3
}

export default function RatingsTab({ business, isAdmin }: BusinessTabProps) {
  const [ratings, setRatings] = useState<Rating[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [deletingRating, setDeletingRating] = useState<Rating | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  function reload() {
    setLoading(true)
    setLoadError(null)
    return listRatings(business.id)
      .then((list) => setRatings(list))
      .catch((err) => setLoadError(err instanceof Error ? err.message : 'No se pudieron cargar las calificaciones.'))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business.id])

  async function handleConfirmDelete() {
    if (!deletingRating) return
    setDeleteError(null)
    setDeleteBusy(true)
    try {
      await deleteRating(deletingRating.id)
      setDeletingRating(null)
      await reload()
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'No se pudo eliminar la calificación.')
    } finally {
      setDeleteBusy(false)
    }
  }

  return (
    <div className="stack">
      {loading && (
        <div className="stack stack--sm stack--center">
          <span className="spinner spinner--lg" aria-hidden="true" />
          <p>Cargando calificaciones…</p>
        </div>
      )}

      {!loading && loadError && <Alert tone="error">{loadError}</Alert>}

      {!loading && !loadError && (
        <>
          {ratings.length > 0 && (
            <div className="card">
              {/* S30 (odd/tasks/review-fixes-promotions-citas-ratings.md): explicit labels requested
                  by the user with a mockup, instead of the previous bare "{avg} / 5" + "{n}
                  calificaciones". */}
              <h3 className="product-card__name">
                La calificación del negocio es: {(ratings.reduce((sum, r) => sum + r.rating, 0) / ratings.length).toFixed(1)} / 5
              </h3>
              <span className="field__hint">
                Existen: {ratings.length} calificación{ratings.length === 1 ? '' : 'es'}
              </span>
            </div>
          )}

          {ratings.length === 0 && <p>Este negocio todavía no tiene calificaciones.</p>}

          {ratings.map((rating) => {
            const canDelete = isAdmin || isNegative(rating.rating)
            return (
              <div key={rating.id} className="card">
                <div className="product-card__header">
                  <h3 className="product-card__name">{rating.rating} / 5</h3>
                  <span className="field__hint">{DATE_FORMATTER.format(new Date(rating.createdAt))}</span>
                </div>

                {rating.comment && <p>{rating.comment}</p>}

                <div className="cluster">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={!canDelete}
                    title={!canDelete ? 'Solo se pueden eliminar calificaciones de 1 a 3 estrellas.' : undefined}
                    onClick={() => {
                      setDeleteError(null)
                      setDeletingRating(rating)
                    }}
                  >
                    Eliminar
                  </Button>
                </div>
              </div>
            )
          })}

          {deleteError && <Alert tone="error">{deleteError}</Alert>}
        </>
      )}

      <ConfirmDialog
        open={deletingRating !== null}
        title="Eliminar calificación"
        message="¿Seguro que querés eliminar esta calificación?"
        confirmLabel="Eliminar"
        danger
        busy={deleteBusy}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingRating(null)}
      />
    </div>
  )
}
