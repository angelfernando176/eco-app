import { useEffect, useState } from 'react'
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native'
import { Banner } from '../../components/Banner'
import { Button } from '../../components/Button'
import { StarRating } from '../../components/StarRating'
import { TextField } from '../../components/TextField'
import { guardarCalificacionPendiente, listarCalificacionesPorNegocioLocal } from '../../db/calificaciones'
import { obtenerIngreso } from '../../db/ingreso'
import { syncPending } from '../../services/sync'
import {
  RATING_COMMENT_INFO_ALERT,
  RATING_DAILY_LIMIT_MESSAGE,
  describeSyncOutcome,
  hasRecentLocalRating,
  validateRatingInput,
} from '../../services/syncLogic'
import { colors, spacing, typography } from '../../theme'

export interface RateTabProps {
  businessId: string
  onSubmitted: () => void
}

const COMMENT_MAX_LENGTH = 500

type Outcome = { kind: 'synced' | 'offline' | 'error'; message: string } | null

function checkRatedRecently(businessId: string): boolean {
  const locales = listarCalificacionesPorNegocioLocal(businessId)
  return hasRecentLocalRating(locales, businessId, new Date())
}

export function RateTab({ businessId, onSubmitted }: RateTabProps) {
  const [rating, setRating] = useState(0)
  const [comentario, setComentario] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [outcome, setOutcome] = useState<Outcome>(null)
  const [ratedRecently, setRatedRecently] = useState(() => checkRatedRecently(businessId))

  useEffect(() => {
    setRatedRecently(checkRatedRecently(businessId))
  }, [businessId])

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
      setRatedRecently(checkRatedRecently(businessId))
      onSubmitted()
    } finally {
      setSubmitting(false)
    }
  }

  function handleShowCommentInfo() {
    Alert.alert(RATING_COMMENT_INFO_ALERT.title, RATING_COMMENT_INFO_ALERT.message)
  }

  if (ratedRecently) {
    return (
      <View style={styles.container}>
        <Banner variant="info" message={RATING_DAILY_LIMIT_MESSAGE} />
      </View>
    )
  }

  const trimmedComentario = comentario.trim()
  const canSubmit = !submitting && rating > 0 && trimmedComentario.length > 0

  return (
    <View style={styles.container}>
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
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    padding: spacing[4],
    gap: spacing[3],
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
})
