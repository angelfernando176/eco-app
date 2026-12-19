import { useEffect, useState } from 'react'
import { Alert, FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { Banner } from '../../components/Banner'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { SectionState } from '../../components/SectionState'
import { StarRating } from '../../components/StarRating'
import { TextField } from '../../components/TextField'
import { guardarCalificacionPendiente, type Calificacion } from '../../db/calificaciones'
import { obtenerIngreso } from '../../db/ingreso'
import { syncPending } from '../../services/sync'
import { RATING_COMMENT_INFO_ALERT, describeSyncOutcome, validateRatingInput } from '../../services/syncLogic'
import { fetchRatingSummary, fetchRatings, RATINGS_PAGE_SIZE } from '../../services/businessDetail'
import { formatDate, starsLabel, type Rating, type RatingSummary } from '../../services/businessDetailLogic'
import { colors, radius, spacing, typography } from '../../theme'

export interface RateTabProps {
  businessId: string
  onSubmitted: () => void
}

const COMMENT_MAX_LENGTH = 500
const RATING_WINDOW_HOURS = 24

type Outcome = { kind: 'synced' | 'offline' | 'error'; message: string } | null

// TEMPORAL (pedido explícito del usuario): el bloqueo de "ya calificaste en
// las últimas 24h" se desactiva mientras se hace seguimiento de T16 (la
// calificación sigue sin sincronizar de forma confiable,
// odd/tasks/review-fixes-promotions-citas-ratings.md) — bloquear reintentos
// locales de prueba haría imposible seguir probando. Revertir junto con
// 0031_temp_disable_rating_daily_limit.sql: restaurar el cuerpo original
// (`hasRecentLocalRating([item], ...)`) de esta función.
function findRecentLocalRating(_businessId: string, _now: Date): Calificacion | null {
  return null
}

function formatHour(iso: string): string {
  const date = new Date(iso)
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

function formatRemaining(ms: number): string {
  const totalMinutes = Math.max(0, Math.ceil(ms / 60000))
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours > 0) return `${hours} h ${minutes} min`
  return `${minutes} min`
}

function buildRecentRatingMessage(recent: Calificacion, now: Date): string {
  const ratedAt = new Date(recent.createdAt)
  const remainingMs = RATING_WINDOW_HOURS * 60 * 60 * 1000 - (now.getTime() - ratedAt.getTime())
  return `Calificaste este negocio a las ${formatHour(recent.createdAt)}. Podrás volver a calificar en ${formatRemaining(remainingMs)}.`
}

type SummaryStatus = 'loading' | 'loaded' | 'error'

export function RateTab({ businessId, onSubmitted }: RateTabProps) {
  const [rating, setRating] = useState(0)
  const [comentario, setComentario] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [outcome, setOutcome] = useState<Outcome>(null)
  const [recentRating, setRecentRating] = useState<Calificacion | null>(() => findRecentLocalRating(businessId, new Date()))

  const [summaryStatus, setSummaryStatus] = useState<SummaryStatus>('loading')
  const [summary, setSummary] = useState<RatingSummary | null>(null)

  const [detailsVisible, setDetailsVisible] = useState(false)
  const [detailsStatus, setDetailsStatus] = useState<SummaryStatus>('loading')
  const [detailsError, setDetailsError] = useState<string | null>(null)
  const [ratings, setRatings] = useState<Rating[]>([])
  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)

  useEffect(() => {
    setRecentRating(findRecentLocalRating(businessId, new Date()))
    // Catch-up retry: a previous submission may have stayed pending locally (e.g. the one-time
    // registration RPC failed transiently) and never actually reached the server. Without this,
    // it stays stuck until the user happens to submit another rating or revisit a screen that
    // calls syncPending() — reopening this tab is the moment the user actually checks whether
    // their rating "took", so it must retry here too, then refresh the summary if it just synced.
    void syncPending().finally(() => {
      setRecentRating(findRecentLocalRating(businessId, new Date()))
      void loadSummary()
    })
  }, [businessId])

  async function loadSummary() {
    setSummaryStatus('loading')
    try {
      const fetched = await fetchRatingSummary(businessId)
      setSummary(fetched)
      setSummaryStatus('loaded')
    } catch {
      setSummaryStatus('error')
    }
  }

  useEffect(() => {
    void loadSummary()
  }, [businessId])

  async function loadDetails() {
    setDetailsStatus('loading')
    setDetailsError(null)
    try {
      const fetched = await fetchRatings({ businessId, page: 0 })
      setRatings(fetched)
      setPage(0)
      setHasMore(fetched.length === RATINGS_PAGE_SIZE)
      setDetailsStatus('loaded')
    } catch (err) {
      setDetailsStatus('error')
      setDetailsError(err instanceof Error ? err.message : 'No se pudieron cargar las calificaciones.')
    }
  }

  function handleOpenDetails() {
    setDetailsVisible(true)
    // Same catch-up retry as the mount effect above: give a stuck pending rating one more chance
    // to sync before showing "this business has no ratings yet".
    void syncPending().finally(() => void loadDetails())
  }

  async function handleLoadMore() {
    if (loadingMore || !hasMore) return
    setLoadingMore(true)
    try {
      const nextPage = page + 1
      const more = await fetchRatings({ businessId, page: nextPage })
      setRatings((prev) => [...prev, ...more])
      setPage(nextPage)
      setHasMore(more.length === RATINGS_PAGE_SIZE)
    } catch {
      setHasMore(false)
    } finally {
      setLoadingMore(false)
    }
  }

  const ingreso = obtenerIngreso()

  if (!ingreso) {
    return (
      <View style={styles.container}>
        <Banner
          variant="info"
          message="Para calificar un negocio primero necesitamos tus datos de ingreso (nombre y rango de edad)."
        />
      </View>
    )
  }

  async function handleSubmit() {
    if (submitting) return

    const validationError = validateRatingInput({ businessId, rating, comentario })
    if (validationError) {
      setFieldError(validationError.message)
      return
    }

    setFieldError(null)
    setOutcome(null)
    setSubmitting(true)

    try {
      guardarCalificacionPendiente({ businessId, rating, comentario: comentario.trim() })
      const result = await syncPending()
      setOutcome(describeSyncOutcome(result))
      setRating(0)
      setComentario('')
      setRecentRating(findRecentLocalRating(businessId, new Date()))
      void loadSummary()
      onSubmitted()
    } finally {
      setSubmitting(false)
    }
  }

  function handleShowCommentInfo() {
    Alert.alert(RATING_COMMENT_INFO_ALERT.title, RATING_COMMENT_INFO_ALERT.message)
  }

  const trimmedComentario = comentario.trim()
  const canSubmit = !submitting && rating > 0 && trimmedComentario.length > 0

  return (
    <View style={styles.container}>
      <View style={styles.summaryRow}>
        {summaryStatus === 'loaded' && summary ? (
          <>
            <StarRating value={summary.average} />
            <Text style={styles.summaryText}>
              {starsLabel(summary.average)} · {summary.total} {summary.total === 1 ? 'calificación' : 'calificaciones'}
            </Text>
          </>
        ) : null}
        {summaryStatus === 'error' ? (
          <Banner variant="error" message="No se pudo cargar el promedio de calificaciones." />
        ) : null}
      </View>

      <Button title="Detalles de calificación" variant="ghost" onPress={handleOpenDetails} />

      {recentRating ? (
        <Banner variant="info" message={buildRecentRatingMessage(recentRating, new Date())} />
      ) : (
        <>
          <Text style={styles.label}>Tu calificación</Text>
          <StarRating value={rating} onChange={setRating} size={32} />

          <View style={styles.labelRow}>
            <Text style={styles.label}>Comentario</Text>
            <Pressable
              onPress={handleShowCommentInfo}
              accessibilityRole="button"
              accessibilityLabel="Información sobre el comentario"
              style={styles.infoIcon}
            >
              <Text style={styles.infoIconText}>ⓘ</Text>
            </Pressable>
          </View>
          <TextField
            value={comentario}
            onChangeText={(text) => setComentario(text.slice(0, COMMENT_MAX_LENGTH))}
            placeholder="Cuéntanos tu experiencia"
            multiline
            maxLength={COMMENT_MAX_LENGTH}
          />
          <Text style={styles.counter}>
            {comentario.length}/{COMMENT_MAX_LENGTH}
          </Text>

          {fieldError ? <Banner variant="error" message={fieldError} /> : null}
          {outcome ? <Banner variant={outcome.kind === 'error' ? 'error' : 'info'} message={outcome.message} /> : null}

          <Button title="Enviar calificación" onPress={handleSubmit} loading={submitting} disabled={!canSubmit} />
        </>
      )}

      <Modal visible={detailsVisible} animationType="slide" onRequestClose={() => setDetailsVisible(false)} transparent>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>Detalles de calificación</Text>
            {detailsStatus === 'loading' || detailsStatus === 'error' ? (
              <SectionState
                loading={detailsStatus === 'loading'}
                errorMessage={detailsStatus === 'error' ? detailsError : null}
                onRetry={loadDetails}
              />
            ) : (
              <FlatList
                data={ratings}
                keyExtractor={(_, index) => String(index)}
                contentContainerStyle={styles.list}
                ListEmptyComponent={<SectionState emptyMessage="Este negocio aún no tiene calificaciones." />}
                renderItem={({ item }) => (
                  <Card style={styles.card}>
                    <StarRating value={item.rating} />
                    {item.comment ? <Text style={styles.comment}>{item.comment}</Text> : null}
                    <Text style={styles.meta}>
                      {item.reviewerName} · {formatDate(item.createdAt)}
                    </Text>
                  </Card>
                )}
                ListFooterComponent={
                  hasMore ? (
                    <Button title="Cargar más" variant="ghost" onPress={handleLoadMore} loading={loadingMore} style={styles.loadMore} />
                  ) : null
                }
              />
            )}
            <Button title="Cerrar" variant="ghost" onPress={() => setDetailsVisible(false)} />
          </View>
        </View>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    padding: spacing[4],
    gap: spacing[3],
  },
  summaryRow: {
    gap: spacing[1],
  },
  summaryText: {
    fontSize: typography.size.sm,
    color: colors.gray[600],
  },
  label: {
    fontSize: typography.size.base,
    fontWeight: typography.weight.medium as '500',
    color: colors.gray[700],
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[1],
  },
  infoIcon: {
    paddingHorizontal: spacing[1],
  },
  infoIconText: {
    fontSize: typography.size.base,
    color: colors.brand[600],
    fontWeight: typography.weight.semibold as '600',
  },
  counter: {
    fontSize: typography.size.xs,
    color: colors.gray[500],
    alignSelf: 'flex-end',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    maxHeight: '85%',
    padding: spacing[4],
    gap: spacing[3],
  },
  sheetTitle: {
    fontSize: typography.size.lg,
    fontWeight: typography.weight.bold as '700',
    color: colors.gray[900],
  },
  list: {
    gap: spacing[3],
  },
  card: {
    gap: spacing[1],
    marginBottom: spacing[2],
    borderRadius: radius.md,
  },
  comment: {
    fontSize: typography.size.base,
    color: colors.gray[800],
  },
  meta: {
    fontSize: typography.size.xs,
    color: colors.gray[500],
  },
  loadMore: {
    marginTop: spacing[2],
  },
})
