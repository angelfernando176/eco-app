import { useEffect, useState } from 'react'
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { Banner } from '../../components/Banner'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import {
  isPromotionMuted,
  listBusinessPromotions,
  reactToPromotion,
  setPromotionMute,
  type CustomerPromotion,
  type PromotionReaction,
} from '../../services/mobilePromotionsApi'
import { colors, radius, spacing, typography } from '../../theme'

export interface PromotionsTabProps {
  businessId: string
  mobileUserId: string | null
}

const REACTIONS: ReadonlyArray<{ value: PromotionReaction; emoji: string; label: string }> = [
  { value: 'like', emoji: '👍', label: 'Me gusta' },
  { value: 'love', emoji: '❤️', label: 'Me encanta' },
  { value: 'dislike', emoji: '👎', label: 'No me gusta' },
]

export function PromotionsTab({ businessId, mobileUserId }: PromotionsTabProps) {
  if (!mobileUserId) {
    return (
      <View style={styles.container}>
        <Banner
          variant="info"
          message="Para ver y reaccionar a las promociones primero necesitamos tus datos de ingreso (nombre y rango de edad)."
        />
      </View>
    )
  }

  return <PromotionsTabContent businessId={businessId} mobileUserId={mobileUserId} />
}

function PromotionsTabContent({ businessId, mobileUserId }: { businessId: string; mobileUserId: string }) {
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [promotions, setPromotions] = useState<CustomerPromotion[]>([])
  const [muted, setMuted] = useState(false)
  const [muteBusy, setMuteBusy] = useState(false)
  const [reactingTo, setReactingTo] = useState<string | null>(null)
  const [reactionSentFor, setReactionSentFor] = useState<Record<string, PromotionReaction>>({})
  const [actionError, setActionError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setLoadError(null)
    Promise.all([listBusinessPromotions(businessId), isPromotionMuted(businessId, mobileUserId)])
      .then(([foundPromotions, foundMuted]) => {
        if (cancelled) return
        setPromotions(foundPromotions)
        setMuted(foundMuted)
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : 'No se pudieron cargar las promociones.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [businessId, mobileUserId])

  async function handleToggleMute() {
    const next = !muted
    setMuteBusy(true)
    setActionError(null)
    try {
      await setPromotionMute(businessId, mobileUserId, next)
      setMuted(next)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No se pudo actualizar tu preferencia.')
    } finally {
      setMuteBusy(false)
    }
  }

  async function handleReact(promotionId: string, reaction: PromotionReaction) {
    setReactingTo(promotionId)
    setActionError(null)
    try {
      await reactToPromotion(promotionId, mobileUserId, reaction)
      setReactionSentFor((prev) => ({ ...prev, [promotionId]: reaction }))
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No se pudo registrar tu reacción.')
    } finally {
      setReactingTo(null)
    }
  }

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.brand[600]} />
      </View>
    )
  }

  if (loadError) {
    return (
      <View style={styles.container}>
        <Banner variant="error" message={loadError} />
      </View>
    )
  }

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
      <Button
        title={muted ? '🔕 Promociones desactivadas para este negocio' : '🔔 Promociones activadas para este negocio'}
        variant="secondary"
        onPress={() => void handleToggleMute()}
        loading={muteBusy}
      />

      {actionError ? <Banner variant="error" message={actionError} /> : null}

      {promotions.length === 0 ? (
        <Banner variant="info" message="Este negocio no tiene promociones activas por ahora." />
      ) : (
        promotions.map((promotion) => {
          const sentReaction = reactionSentFor[promotion.id]
          return (
            <Card key={promotion.id} style={styles.promotionCard}>
              <Text style={styles.productName}>{promotion.productName}</Text>
              {promotion.imagePath ? (
                <Image source={{ uri: promotion.imagePath }} style={styles.promotionImage} resizeMode="cover" />
              ) : null}
              <Text style={styles.description}>{promotion.description}</Text>
              <View style={styles.reactionsRow}>
                {REACTIONS.map((reactionOption) => (
                  <Pressable
                    key={reactionOption.value}
                    onPress={() => void handleReact(promotion.id, reactionOption.value)}
                    disabled={reactingTo === promotion.id}
                    style={[styles.reactionButton, sentReaction === reactionOption.value && styles.reactionButtonSelected]}
                    accessibilityRole="button"
                    accessibilityLabel={reactionOption.label}
                  >
                    <Text style={styles.reactionEmoji}>{reactionOption.emoji}</Text>
                  </Pressable>
                ))}
              </View>
            </Card>
          )
        })
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  container: {
    padding: spacing[4],
    gap: spacing[3],
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing[8],
  },
  promotionCard: {
    gap: spacing[2],
  },
  productName: {
    fontSize: typography.size.base,
    fontWeight: typography.weight.semibold as '600',
    color: colors.gray[900],
  },
  promotionImage: {
    width: '100%',
    height: 160,
    borderRadius: radius.md,
    backgroundColor: colors.gray[100],
  },
  description: {
    fontSize: typography.size.sm,
    color: colors.gray[700],
  },
  reactionsRow: {
    flexDirection: 'row',
    gap: spacing[3],
  },
  reactionButton: {
    paddingVertical: spacing[1],
    paddingHorizontal: spacing[2],
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.gray[200],
  },
  reactionButtonSelected: {
    borderColor: colors.brand[500],
    backgroundColor: colors.brand[50],
  },
  reactionEmoji: {
    fontSize: typography.size.lg,
  },
})
