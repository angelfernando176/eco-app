import * as DocumentPicker from 'expo-document-picker'
import * as FileSystem from 'expo-file-system'
import * as ImagePicker from 'expo-image-picker'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Modal, ScrollView, StyleSheet, Text, View } from 'react-native'
import {
  effectiveSubscriptionPrice,
  listSubscriptionPrices,
  requestSubscription,
  type SubscriptionDurationMonths,
  type SubscriptionPrice,
} from '../services/mobileSubscriptionApi'
import { colors, spacing, typography } from '../theme'
import { Banner } from './Banner'
import { Button } from './Button'
import { Chip } from './Chip'

export interface SubscriptionPopupProps {
  open: boolean
  ownerId: string
  onClose: () => void
  onRequested?: () => void
}

const BENEFITS_TEXT =
  'Al activar una suscripción vas a poder administrar hasta 7 negocios, cargar el logo de tu negocio, ' +
  'cargar productos con imágenes, cargar hasta 2 videos por negocio, cargar hasta 10 skills, administrar y ' +
  'eliminar las calificaciones negativas que recibas (hasta 10 eliminaciones por día), y volver a subir o ' +
  'eliminarlos cuando lo requiera.'

const MAX_FILE_SIZE = 153600
const SUCCESS_AUTOCLOSE_MS = 1500

interface PickedReceipt {
  uri: string
  base64: string
  mimeType: string
  fileSize?: number
}

function periodLabel(months: SubscriptionDurationMonths): string {
  return months === 1 ? '1 mes' : months === 6 ? '6 meses' : '12 meses'
}

function imageMimeTypeFromAsset(asset: ImagePicker.ImagePickerAsset): string {
  if (asset.mimeType) return asset.mimeType
  const extension = asset.uri.split('.').pop()?.toLowerCase()
  if (extension === 'png') return 'image/png'
  if (extension === 'webp') return 'image/webp'
  return 'image/jpeg'
}

export function SubscriptionPopup({ open, ownerId, onClose, onRequested }: SubscriptionPopupProps) {
  const [prices, setPrices] = useState<SubscriptionPrice[]>([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [months, setMonths] = useState<SubscriptionDurationMonths | null>(null)
  const [receipt, setReceipt] = useState<PickedReceipt | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const autoCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!open) return
    setLoading(true)
    setLoadError(null)
    listSubscriptionPrices()
      .then(setPrices)
      .catch((err) => setLoadError(err instanceof Error ? err.message : 'No se pudieron cargar los precios.'))
      .finally(() => setLoading(false))
  }, [open])

  useEffect(() => {
    return () => {
      if (autoCloseTimer.current) clearTimeout(autoCloseTimer.current)
    }
  }, [])

  function reset() {
    setMonths(null)
    setReceipt(null)
    setError(null)
    setSuccess(null)
  }

  function handleClose() {
    if (autoCloseTimer.current) clearTimeout(autoCloseTimer.current)
    reset()
    onClose()
  }

  function applyPickedReceipt(picked: PickedReceipt | null) {
    if (!picked) return
    if (picked.fileSize !== undefined && picked.fileSize > MAX_FILE_SIZE) {
      setError('El comprobante supera el tamaño máximo permitido (150 KB).')
      return
    }
    setError(null)
    setReceipt(picked)
  }

  async function handlePickImage() {
    const result = await ImagePicker.launchImageLibraryAsync({ base64: true, quality: 0.8 })
    if (result.canceled || result.assets.length === 0) return

    const picked = result.assets[0]
    if (!picked.base64) {
      setError('No se pudo leer la imagen seleccionada.')
      return
    }
    applyPickedReceipt({
      uri: picked.uri,
      base64: picked.base64,
      mimeType: imageMimeTypeFromAsset(picked),
      fileSize: picked.fileSize,
    })
  }

  async function handlePickPdf() {
    const result = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true })
    if (result.canceled || result.assets.length === 0) return

    const picked = result.assets[0]
    try {
      const base64 = await FileSystem.readAsStringAsync(picked.uri, { encoding: FileSystem.EncodingType.Base64 })
      applyPickedReceipt({
        uri: picked.uri,
        base64,
        mimeType: picked.mimeType ?? 'application/pdf',
        fileSize: picked.size,
      })
    } catch {
      setError('No se pudo leer el archivo PDF seleccionado.')
    }
  }

  function handlePickReceipt() {
    Alert.alert('Comprobante de pago', 'Elegí el tipo de archivo', [
      { text: 'Foto', onPress: () => void handlePickImage() },
      { text: 'PDF', onPress: () => void handlePickPdf() },
      { text: 'Cancelar', style: 'cancel' },
    ])
  }

  async function handleSubmit() {
    setError(null)
    setSuccess(null)

    if (!months) {
      setError('Seleccioná la duración de la suscripción.')
      return
    }
    if (!receipt) {
      setError('Subí el comprobante de pago.')
      return
    }

    setSubmitting(true)
    try {
      await requestSubscription(ownerId, months, receipt.uri, receipt.mimeType, receipt.base64)
      setMonths(null)
      setReceipt(null)
      setSuccess('Tu solicitud de suscripción fue enviada correctamente.')
      onRequested?.()
      autoCloseTimer.current = setTimeout(() => {
        setSuccess(null)
        onClose()
      }, SUCCESS_AUTOCLOSE_MS)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar la solicitud.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal visible={open} animationType="slide" onRequestClose={handleClose} transparent>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <ScrollView contentContainerStyle={styles.content}>
            <Text style={styles.title}>Suscripción</Text>

            <Text style={styles.paragraph}>{BENEFITS_TEXT}</Text>

            {loading ? <ActivityIndicator color={colors.brand[600]} /> : null}
            {loadError ? <Banner variant="error" message={loadError} /> : null}

            {!loading && !loadError ? (
              <View>
                <Text style={styles.sectionTitle}>Precios</Text>
                {prices.map((price) => (
                  <Text key={price.periodoMeses} style={styles.priceLine}>
                    {periodLabel(price.periodoMeses)}: ${effectiveSubscriptionPrice(price)}
                  </Text>
                ))}
              </View>
            ) : null}

            <Text style={styles.sectionTitle}>Duración</Text>
            <View style={styles.chipRow}>
              {prices.map((price) => (
                <Chip
                  key={price.periodoMeses}
                  label={`${periodLabel(price.periodoMeses)} — $${effectiveSubscriptionPrice(price)}`}
                  selected={months === price.periodoMeses}
                  onPress={() => setMonths(price.periodoMeses)}
                />
              ))}
            </View>

            <Button
              title={receipt ? 'Comprobante seleccionado' : 'Subir comprobante de pago'}
              variant="secondary"
              onPress={handlePickReceipt}
              disabled={submitting}
            />

            {error ? <Banner variant="error" message={error} /> : null}
            {success ? <Banner variant="info" message={success} /> : null}

            <Button title="Enviar solicitud" onPress={() => void handleSubmit()} loading={submitting} />
            <Button title="Cerrar" variant="ghost" onPress={handleClose} disabled={submitting} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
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
  },
  content: {
    padding: spacing[4],
    gap: spacing[3],
  },
  title: {
    fontSize: typography.size.xl,
    fontWeight: typography.weight.bold as '700',
    color: colors.gray[900],
  },
  paragraph: {
    fontSize: typography.size.sm,
    color: colors.gray[700],
  },
  sectionTitle: {
    fontSize: typography.size.base,
    fontWeight: typography.weight.semibold as '600',
    color: colors.gray[900],
  },
  priceLine: {
    fontSize: typography.size.sm,
    color: colors.gray[700],
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing[2],
  },
})
