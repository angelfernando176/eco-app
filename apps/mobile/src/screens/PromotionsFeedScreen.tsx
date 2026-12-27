import { useEffect, useState } from 'react'
import { ActivityIndicator, FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native'
import { Banner } from '../components/Banner'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { TextField } from '../components/TextField'
import { fetchBusinessById } from '../services/businessSearch'
import type { BusinessResult } from '../services/businessSearchLogic'
import { getCurrentPosition } from '../services/location'
import { searchPromotionsFeed } from '../services/mobilePromotionsApi'
import { groupPromotionsForFeed, promotionDescriptionLabel, type PromotionFeedGroup } from '../services/promotionsFeedLogic'
import { colors, radius, spacing, typography } from '../theme'

export interface PromotionsFeedScreenProps {
  onSelectBusiness: (business: BusinessResult) => void
}

type Status = 'idle' | 'loading' | 'loaded' | 'empty' | 'error'

export function PromotionsFeedScreen({ onSelectBusiness }: PromotionsFeedScreenProps) {
  const [term, setTerm] = useState('')
  // S35: entering this tab must show promotions right away, not only after the user explicitly
  // presses "Buscar" — start in 'loading' (not 'idle') since the mount effect below fires
  // immediately, so the "escribí algo" banner never has a chance to flash.
  const [status, setStatus] = useState<Status>('loading')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [groups, setGroups] = useState<PromotionFeedGroup[]>([])
  const [goingToBusinessId, setGoingToBusinessId] = useState<string | null>(null)

  useEffect(() => {
    void handleBuscar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function handleBuscar() {
    setStatus('loading')
    setErrorMessage(null)
    try {
      const location = await getCurrentPosition()
      if (!location.ok) {
        setStatus('error')
        setErrorMessage(location.message)
        return
      }
      const rows = await searchPromotionsFeed(term)
      const grouped = groupPromotionsForFeed(rows, location.coords)
      setGroups(grouped)
      setStatus(grouped.length > 0 ? 'loaded' : 'empty')
    } catch (err) {
      setStatus('error')
      setErrorMessage(err instanceof Error ? err.message : 'No se pudieron cargar las promociones.')
    }
  }

  async function handleIrAlNegocio(businessId: string) {
    setGoingToBusinessId(businessId)
    try {
      const location = await getCurrentPosition()
      const center = location.ok ? location.coords : { latitude: 0, longitude: 0 }
      const business = await fetchBusinessById(businessId, center)
      if (business) onSelectBusiness(business)
    } catch {
      // Best-effort navigation: a failure here just means the tap does nothing, no need
      // to interrupt the feed with an error banner over a secondary action.
    } finally {
      setGoingToBusinessId(null)
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Promociones</Text>

      <View style={styles.searchRow}>
        <View style={styles.searchField}>
          <TextField value={term} onChangeText={setTerm} placeholder="¿Qué estás buscando?" />
        </View>
        <Button title="Buscar" onPress={() => void handleBuscar()} loading={status === 'loading'} />
      </View>

      {status === 'error' && errorMessage ? <Banner variant="error" message={errorMessage} /> : null}
      {status === 'empty' ? <Banner variant="info" message="No encontramos promociones activas con esa búsqueda." /> : null}
      {status === 'idle' ? (
        <Banner variant="info" message="Buscá por producto, negocio o palabra clave para ver promociones activas." />
      ) : null}

      {status === 'loading' ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.brand[600]} />
        </View>
      ) : (
        <FlatList
          data={groups}
          keyExtractor={(group) => group.businessId}
          contentContainerStyle={styles.list}
          renderItem={({ item: group }) => (
            <View style={styles.businessBlock}>
              <View style={styles.businessHeader}>
                <Text style={styles.businessName}>{group.businessName}</Text>
                <Pressable onPress={() => void handleIrAlNegocio(group.businessId)} disabled={goingToBusinessId === group.businessId}>
                  <Text style={styles.link}>{goingToBusinessId === group.businessId ? 'Abriendo…' : 'Ir al negocio'}</Text>
                </Pressable>
              </View>
              <FlatList
                data={group.promotions}
                keyExtractor={(promotion) => promotion.promotionId}
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.promotionsRow}
                renderItem={({ item: promotion }) => (
                  <Card style={styles.promotionCard}>
                    <Text style={styles.productName}>{promotion.productName}</Text>
                    {promotion.imagePath ? (
                      <Image source={{ uri: promotion.imagePath }} style={styles.promotionImage} resizeMode="cover" />
                    ) : null}
                    <Text style={styles.promotionDescription}>{promotionDescriptionLabel(promotion)}</Text>
                  </Card>
                )}
              />
            </View>
          )}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: spacing[4],
    gap: spacing[3],
  },
  title: {
    fontSize: typography.size.xl,
    fontWeight: typography.weight.semibold as '600',
    color: colors.gray[900],
  },
  searchRow: {
    flexDirection: 'row',
    gap: spacing[2],
    alignItems: 'center',
  },
  searchField: {
    flex: 1,
  },
  centered: {
    paddingVertical: spacing[8],
    alignItems: 'center',
  },
  list: {
    gap: spacing[4],
  },
  businessBlock: {
    gap: spacing[2],
  },
  businessHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  businessName: {
    fontSize: typography.size.base,
    fontWeight: typography.weight.semibold as '600',
    color: colors.gray[900],
  },
  link: {
    color: colors.brand[600],
    fontWeight: typography.weight.medium as '500',
  },
  promotionsRow: {
    gap: spacing[3],
  },
  promotionCard: {
    width: 180,
    gap: spacing[1],
  },
  productName: {
    fontSize: typography.size.sm,
    fontWeight: typography.weight.semibold as '600',
    color: colors.gray[900],
  },
  promotionImage: {
    width: '100%',
    height: 100,
    borderRadius: radius.md,
    backgroundColor: colors.gray[100],
  },
  promotionDescription: {
    fontSize: typography.size.xs,
    color: colors.gray[700],
  },
})
