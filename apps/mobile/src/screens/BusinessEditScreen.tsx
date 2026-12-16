import { useEffect, useState } from 'react'
import { ActivityIndicator, Alert, FlatList, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import * as ImagePicker from 'expo-image-picker'
import DateTimePicker from '@react-native-community/datetimepicker'
import { AnalogTimePicker, type ClockMode } from '../components/AnalogTimePicker'
import { Banner } from '../components/Banner'
import { Button } from '../components/Button'
import { ListRow } from '../components/ListRow'
import { SectionState } from '../components/SectionState'
import { Chip } from '../components/Chip'
import { SubscriptionPopup } from '../components/SubscriptionPopup'
import { SubscriptionReviewPopup } from '../components/SubscriptionReviewPopup'
import { TabBar } from '../components/TabBar'
import { TextField } from '../components/TextField'
import { supabase } from '../lib/supabase'
import { getBusinessDetailAdmin, updateBusinessAdmin } from '../services/adminBusinessApi'
import { getBusinessAccessDetail } from '../services/businessAccess'
import {
  addProduct,
  addSkill,
  fetchProducts,
  fetchSkills,
  fetchVideosReadOnly,
  removeProduct,
  removeSkill,
  type CatalogProduct,
  type CatalogSkill,
  type CatalogVideo,
} from '../services/mobileCatalogAccess'
import { buildUpdatePayload, validateBusinessInput, type BusinessEditInput, type BusinessFieldError } from '../services/mobileBusinessLogic'
import {
  getAppointmentDurationMinutes,
  getOperatorCount,
  listAppointmentDurationOptions,
  listBusinessHours,
  saveBusinessHours,
  setAppointmentDurationMinutes,
  setOperatorCount,
  type AppointmentDurationOption,
  type BusinessHoursEntry,
  type DayType,
} from '../services/mobileConfigApi'
import {
  listBusinessAppointments,
  rescheduleAppointment,
  type BusinessAppointment,
} from '../services/mobileAppointmentsApi'
import {
  createPromotion,
  listPromotionsForBusiness,
  setPromotionStatus,
  uploadPromotionImage,
  type BusinessPromotion,
} from '../services/mobilePromotionsApi'
import { mapUploadErrorToSpanish, validateProductName, validateSkillName, PROMOTION_LIMIT_MESSAGE } from '../services/mobileContentLogic'
import { obtenerPlanLimitsLocal, syncPlanLimits } from '../services/planLimitsSync'
import { commonStyles } from '../styles/common'
import { colors, radius, spacing, typography } from '../theme'

export interface BusinessEditScreenProps {
  businessId: string
  role: 'none' | 'subscribed' | 'admin'
  ownerId: string
  onSaved: () => void
}

interface LoadedBusiness {
  id: string
  ownerId: string
  tradeName: string
  ruc: string
  phone: string
  latitude: number
  longitude: number
  productId: string | null
  productName: string
  productPrice: number
}

type TabKey = 'skills' | 'productos' | 'promociones' | 'videos' | 'config' | 'citas'

/** Maps the screen's access role to the plan_limits row key ('none' tiene los mismos límites que "free"). */
function planKeyFor(role: 'none' | 'subscribed' | 'admin'): 'free' | 'subscribed' | 'admin' {
  return role === 'none' ? 'free' : role
}

const TABS: ReadonlyArray<{ key: TabKey; label: string }> = [
  { key: 'skills', label: 'Skills' },
  { key: 'productos', label: 'Productos' },
  { key: 'promociones', label: 'Promociones' },
  { key: 'videos', label: 'Videos' },
  { key: 'config', label: 'Configuración' },
  { key: 'citas', label: 'Citas' },
]

function errorFor(errors: BusinessFieldError[], field: BusinessFieldError['field']): string | undefined {
  return errors.find((e) => e.field === field)?.message
}

export function BusinessEditScreen({ businessId, role, ownerId, onSaved }: BusinessEditScreenProps) {
  const [detail, setDetail] = useState<LoadedBusiness | null>(null)
  const [loadingDetail, setLoadingDetail] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [tradeName, setTradeName] = useState('')
  const [ruc, setRuc] = useState('')
  const [phone, setPhone] = useState('')
  const [latitude, setLatitude] = useState('')
  const [longitude, setLongitude] = useState('')
  const [productName, setProductName] = useState('')
  const [productPrice, setProductPrice] = useState('')

  const [errors, setErrors] = useState<BusinessFieldError[]>([])
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const [subscriptionPopupOpen, setSubscriptionPopupOpen] = useState(false)
  const [subscriptionReviewOpen, setSubscriptionReviewOpen] = useState(false)

  const [activeTab, setActiveTab] = useState<TabKey>('skills')
  const [visitedTabs, setVisitedTabs] = useState<ReadonlySet<TabKey>>(new Set(['skills']))

  useEffect(() => {
    void loadDetail()
  }, [businessId])

  useEffect(() => {
    void syncPlanLimits()
  }, [])

  async function loadDetail() {
    setLoadingDetail(true)
    setLoadError(null)
    try {
      let loaded: LoadedBusiness
      if (role === 'admin') {
        const data = await getBusinessDetailAdmin(businessId)
        loaded = {
          id: data.id,
          ownerId: data.ownerId,
          tradeName: data.tradeName,
          ruc: data.ruc,
          phone: data.phone,
          latitude: data.latitude,
          longitude: data.longitude,
          productId: data.productId,
          productName: data.productName,
          productPrice: data.productPrice,
        }
      } else {
        const data = await getBusinessAccessDetail(businessId)
        loaded = {
          id: data.id,
          ownerId,
          tradeName: data.tradeName,
          ruc: data.ruc,
          phone: data.phone,
          latitude: data.latitude,
          longitude: data.longitude,
          productId: data.productId,
          productName: data.productName,
          productPrice: data.productPrice,
        }
      }
      setDetail(loaded)
      setTradeName(loaded.tradeName)
      setRuc(loaded.ruc)
      setPhone(loaded.phone)
      setLatitude(String(loaded.latitude))
      setLongitude(String(loaded.longitude))
      setProductName(loaded.productName)
      setProductPrice(String(loaded.productPrice))
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'No se pudo cargar el negocio.')
    } finally {
      setLoadingDetail(false)
    }
  }

  async function handleGuardar() {
    if (!detail) return

    const parsedLatitude = Number(latitude.replace(',', '.'))
    const parsedLongitude = Number(longitude.replace(',', '.'))
    const parsedPrice = Number(productPrice.replace(',', '.'))

    const input: BusinessEditInput = {
      tradeName,
      ruc,
      phone,
      productName,
      productPrice: parsedPrice,
    }

    const validationErrors = validateBusinessInput(input)
    setErrors(validationErrors)
    if (validationErrors.length > 0) return

    setSaveError(null)
    setSaving(true)
    try {
      if (role === 'admin') {
        await updateBusinessAdmin(
          detail.id,
          {
            tradeName: tradeName.trim(),
            ruc: ruc.trim(),
            phone: phone.trim(),
            latitude: parsedLatitude,
            longitude: parsedLongitude,
            productName: productName.trim(),
            productPrice: parsedPrice,
          },
          detail.productId
        )
      } else {
        if (!supabase) throw new Error('La app no está configurada para conectarse a Supabase.')
        const payload = buildUpdatePayload(
          detail.id,
          detail.ownerId,
          { latitude: parsedLatitude, longitude: parsedLongitude },
          input
        )
        const { error } = await supabase.rpc('update_mobile_business', payload)
        if (error) throw error
      }

      Alert.alert('Negocio actualizado', 'Los cambios se guardaron correctamente.')
      onSaved()
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'No se pudo guardar el negocio.')
    } finally {
      setSaving(false)
    }
  }

  function handleSelectTab(tab: TabKey) {
    setActiveTab(tab)
    if (!visitedTabs.has(tab)) {
      setVisitedTabs(new Set([...visitedTabs, tab]))
    }
  }

  if (loadingDetail) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.brand[600]} />
      </View>
    )
  }

  if (loadError || !detail) {
    return (
      <View style={commonStyles.container}>
        <Banner variant="error" message={loadError ?? 'No se pudo cargar el negocio.'} />
      </View>
    )
  }

  return (
    <View style={commonStyles.container}>
      <ScrollView contentContainerStyle={commonStyles.content}>
        <View style={styles.headerRow}>
          <Text style={[commonStyles.title, styles.titleNoMargin]}>Editar negocio</Text>
          <Button title="Guardar" onPress={handleGuardar} loading={saving} style={styles.saveButton} />
        </View>

        {saveError ? <Banner variant="error" message={saveError} /> : null}

        <TextField
          label="Negocio"
          value={tradeName}
          onChangeText={setTradeName}
          placeholder="Nombre del negocio"
          error={errorFor(errors, 'tradeName')}
        />

        <TextField label="RUC" value={ruc} onChangeText={setRuc} placeholder="RUC" error={errorFor(errors, 'ruc')} />

        <TextField
          label="Teléfono"
          value={phone}
          onChangeText={setPhone}
          placeholder="Teléfono"
          keyboardType="phone-pad"
          error={errorFor(errors, 'phone')}
        />

        <TextField label="Latitud" value={latitude} onChangeText={setLatitude} keyboardType="numeric" />

        <TextField label="Longitud" value={longitude} onChangeText={setLongitude} keyboardType="numeric" />

        <TextField
          label="Producto/servicio principal"
          value={productName}
          onChangeText={setProductName}
          placeholder="Nombre del producto/servicio"
          error={errorFor(errors, 'productName')}
        />

        <TextField
          label="Precio"
          value={productPrice}
          onChangeText={setProductPrice}
          placeholder="0.00"
          keyboardType="numeric"
          error={errorFor(errors, 'productPrice')}
        />

        {role === 'none' ? (
          <View style={styles.activationArea}>
            <Banner
              variant="info"
              message="Con la suscripción del negocio puede actualizar la información además de agregar videos, imágenes"
            />
            <Button title="Activar la suscripción" onPress={() => setSubscriptionPopupOpen(true)} />
          </View>
        ) : null}

        {role === 'subscribed' ? (
          <View style={styles.activationArea}>
            <Button title="Revisar suscripción" onPress={() => setSubscriptionReviewOpen(true)} />
          </View>
        ) : null}

        <TabBar tabs={TABS} activeTab={activeTab} onSelect={handleSelectTab} />

        <View style={styles.tabArea}>
          {visitedTabs.has('skills') ? (
            <View style={hiddenStyle(activeTab !== 'skills')}>
              <SkillsTab businessId={detail.id} ownerId={detail.ownerId} planKey={planKeyFor(role)} />
            </View>
          ) : null}

          {visitedTabs.has('productos') ? (
            <View style={hiddenStyle(activeTab !== 'productos')}>
              <ProductsTab businessId={detail.id} ownerId={detail.ownerId} planKey={planKeyFor(role)} />
            </View>
          ) : null}

          {visitedTabs.has('promociones') ? (
            <View style={hiddenStyle(activeTab !== 'promociones')}>
              <PromotionsTab businessId={detail.id} ownerId={detail.ownerId} planKey={planKeyFor(role)} />
            </View>
          ) : null}

          {visitedTabs.has('videos') ? (
            <View style={hiddenStyle(activeTab !== 'videos')}>
              <VideosTab businessId={detail.id} />
            </View>
          ) : null}

          {visitedTabs.has('config') ? (
            <View style={hiddenStyle(activeTab !== 'config')}>
              <ConfigTab businessId={detail.id} ownerId={detail.ownerId} />
            </View>
          ) : null}

          {visitedTabs.has('citas') ? (
            <View style={hiddenStyle(activeTab !== 'citas')}>
              <CitasTab businessId={detail.id} ownerId={ownerId} />
            </View>
          ) : null}
        </View>
      </ScrollView>

      <SubscriptionPopup open={subscriptionPopupOpen} ownerId={ownerId} onClose={() => setSubscriptionPopupOpen(false)} />
      <SubscriptionReviewPopup
        open={subscriptionReviewOpen}
        ownerId={ownerId}
        onClose={() => setSubscriptionReviewOpen(false)}
      />
    </View>
  )
}

function hiddenStyle(hidden: boolean) {
  return [styles.tabContent, hidden && styles.tabContentHidden]
}

type SectionStatus = 'loading' | 'loaded' | 'empty' | 'error'

interface SkillsTabProps {
  businessId: string
  ownerId: string
  planKey: 'free' | 'subscribed' | 'admin'
}

function SkillsTab({ businessId, ownerId, planKey }: SkillsTabProps) {
  const [status, setStatus] = useState<SectionStatus>('loading')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [skills, setSkills] = useState<CatalogSkill[]>([])
  const [name, setName] = useState('')
  const [nameError, setNameError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [skillsLimit, setSkillsLimit] = useState<number | null>(() => obtenerPlanLimitsLocal(planKey)?.skills ?? null)

  async function load() {
    setStatus('loading')
    setErrorMessage(null)
    try {
      const found = await fetchSkills(businessId)
      setSkills(found)
      setStatus(found.length > 0 ? 'loaded' : 'empty')
    } catch (err) {
      setStatus('error')
      setErrorMessage(err instanceof Error ? err.message : 'No se pudieron cargar los skills.')
    }
  }

  useEffect(() => {
    void load()
  }, [businessId])

  useEffect(() => {
    void syncPlanLimits().then(() => setSkillsLimit(obtenerPlanLimitsLocal(planKey)?.skills ?? null))
  }, [planKey])

  const atLimit = skillsLimit !== null && skills.length >= skillsLimit

  async function handleAgregar() {
    const validationError = validateSkillName(name)
    setNameError(validationError)
    if (validationError) return

    setAdding(true)
    setActionError(null)
    try {
      await addSkill({ businessId, ownerId, name })
      setName('')
      await load()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : mapUploadErrorToSpanish(err))
    } finally {
      setAdding(false)
    }
  }

  async function handleDelete(id: string) {
    setDeletingId(id)
    setActionError(null)
    try {
      await removeSkill({ skillId: id, ownerId })
      await load()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : mapUploadErrorToSpanish(err))
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <View style={styles.tabContentInner}>
      {actionError ? <Banner variant="error" message={actionError} /> : null}

      {status !== 'loaded' ? (
        <SectionState
          loading={status === 'loading'}
          errorMessage={status === 'error' ? errorMessage : null}
          onRetry={load}
          emptyMessage={status === 'empty' ? 'Este negocio aún no tiene skills.' : null}
        />
      ) : (
        <FlatList
          data={skills}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          renderItem={({ item, index }) => (
            <ListRow
              index={index}
              label={item.name}
              deleting={deletingId === item.id}
              onDelete={() => handleDelete(item.id)}
            />
          )}
        />
      )}

      {skillsLimit !== null ? (
        <Text style={styles.limitHint}>{skills.length} de {skillsLimit} skills</Text>
      ) : null}

      <TextField
        value={name}
        onChangeText={setName}
        placeholder="Ej: delivery, panadería artesanal"
        error={nameError ?? undefined}
        editable={!atLimit}
      />
      <Button title="Agregar" onPress={() => void handleAgregar()} loading={adding} disabled={atLimit} />
      {atLimit ? (
        <Text style={styles.limitHint}>Alcanzaste el límite de skills de tu plan. Eliminá una para agregar otra.</Text>
      ) : null}
    </View>
  )
}

interface ProductsTabProps {
  businessId: string
  ownerId: string
  planKey: 'free' | 'subscribed' | 'admin'
}

function ProductsTab({ businessId, ownerId, planKey }: ProductsTabProps) {
  const [status, setStatus] = useState<SectionStatus>('loading')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [products, setProducts] = useState<CatalogProduct[]>([])
  const [name, setName] = useState('')
  const [nameError, setNameError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [productsLimit, setProductsLimit] = useState<number | null>(() => obtenerPlanLimitsLocal(planKey)?.products ?? null)

  async function load() {
    setStatus('loading')
    setErrorMessage(null)
    try {
      const found = await fetchProducts(businessId)
      setProducts(found)
      setStatus(found.length > 0 ? 'loaded' : 'empty')
    } catch (err) {
      setStatus('error')
      setErrorMessage(err instanceof Error ? err.message : 'No se pudieron cargar los productos.')
    }
  }

  useEffect(() => {
    void load()
  }, [businessId])

  useEffect(() => {
    void syncPlanLimits().then(() => setProductsLimit(obtenerPlanLimitsLocal(planKey)?.products ?? null))
  }, [planKey])

  const atLimit = productsLimit !== null && products.length >= productsLimit

  async function handleAgregar() {
    const validationError = validateProductName(name)
    setNameError(validationError)
    if (validationError) return

    setAdding(true)
    setActionError(null)
    try {
      await addProduct({ businessId, ownerId, name })
      setName('')
      await load()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : mapUploadErrorToSpanish(err))
    } finally {
      setAdding(false)
    }
  }

  async function handleDelete(id: string) {
    setDeletingId(id)
    setActionError(null)
    try {
      await removeProduct({ productId: id, ownerId })
      await load()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : mapUploadErrorToSpanish(err))
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <View style={styles.tabContentInner}>
      {actionError ? <Banner variant="error" message={actionError} /> : null}

      {status !== 'loaded' ? (
        <SectionState
          loading={status === 'loading'}
          errorMessage={status === 'error' ? errorMessage : null}
          onRetry={load}
          emptyMessage={status === 'empty' ? 'Este negocio aún no tiene productos/servicios.' : null}
        />
      ) : (
        <FlatList
          data={products}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          renderItem={({ item, index }) => (
            <ListRow
              index={index}
              label={item.name}
              deleting={deletingId === item.id}
              onDelete={() => handleDelete(item.id)}
            />
          )}
        />
      )}

      {productsLimit !== null ? (
        <Text style={styles.limitHint}>{products.length} de {productsLimit} productos/servicios</Text>
      ) : null}

      <TextField
        value={name}
        onChangeText={setName}
        placeholder="Nombre del producto/servicio"
        error={nameError ?? undefined}
        editable={!atLimit}
      />
      <Button title="Agregar" onPress={() => void handleAgregar()} loading={adding} disabled={atLimit} />
      {atLimit ? (
        <Text style={styles.limitHint}>Alcanzaste el límite de productos/servicios de tu plan. Eliminá uno para agregar otro.</Text>
      ) : null}
    </View>
  )
}

interface PromotionsTabProps {
  businessId: string
  ownerId: string
  planKey: 'free' | 'subscribed' | 'admin'
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

function toDateIso(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

function toTimeIso(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

function formatDateTimeDisplay(iso: string): string {
  const date = new Date(iso)
  return `${toDateIso(date)} ${toTimeIso(date)}`
}

function imagePromotionMimeType(asset: ImagePicker.ImagePickerAsset): string {
  if (asset.mimeType) return asset.mimeType
  const extension = asset.uri.split('.').pop()?.toLowerCase()
  if (extension === 'png') return 'image/png'
  if (extension === 'webp') return 'image/webp'
  return 'image/jpeg'
}

function PromotionsTab({ businessId, ownerId, planKey }: PromotionsTabProps) {
  const canDeactivate = planKey !== 'free'

  const [status, setStatus] = useState<SectionStatus>('loading')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [promotions, setPromotions] = useState<BusinessPromotion[]>([])
  const [products, setProducts] = useState<CatalogProduct[]>([])

  const [productId, setProductId] = useState<string | null>(null)
  const [startDate, setStartDate] = useState(() => new Date())
  const [endDate, setEndDate] = useState(() => new Date())
  const [startTime, setStartTime] = useState(() => new Date())
  const [endTime, setEndTime] = useState(() => new Date())
  const [datePickerOpen, setDatePickerOpen] = useState<'start' | 'end' | null>(null)
  const [timePickerOpen, setTimePickerOpen] = useState<'start' | 'end' | null>(null)
  const [description, setDescription] = useState('')
  const [pickedImage, setPickedImage] = useState<{ uri: string; base64: string; mimeType: string } | null>(null)
  const [creating, setCreating] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [statusBusyId, setStatusBusyId] = useState<string | null>(null)

  async function handlePickImage() {
    const result = await ImagePicker.launchImageLibraryAsync({ base64: true, quality: 0.8 })
    if (result.canceled || result.assets.length === 0) return

    const picked = result.assets[0]
    if (!picked.base64) {
      setActionError('No se pudo leer la imagen seleccionada.')
      return
    }
    setActionError(null)
    setPickedImage({ uri: picked.uri, base64: picked.base64, mimeType: imagePromotionMimeType(picked) })
  }

  async function load() {
    setStatus('loading')
    setErrorMessage(null)
    try {
      const [foundPromotions, foundProducts] = await Promise.all([
        listPromotionsForBusiness(businessId, ownerId),
        fetchProducts(businessId),
      ])
      setPromotions(foundPromotions)
      setProducts(foundProducts)
      setProductId((current) => current ?? foundProducts[0]?.id ?? null)
      setStatus(foundPromotions.length > 0 ? 'loaded' : 'empty')
    } catch (err) {
      setStatus('error')
      setErrorMessage(err instanceof Error ? err.message : 'No se pudieron cargar las promociones.')
    }
  }

  useEffect(() => {
    void load()
  }, [businessId])

  async function handleCreate() {
    if (!productId) {
      setActionError('Creá un producto/servicio antes de armar una promoción.')
      return
    }
    const trimmedDescription = description.trim()
    if (trimmedDescription.length === 0 || trimmedDescription.length > 100) {
      setActionError('Ingresá una descripción de hasta 100 caracteres.')
      return
    }

    setCreating(true)
    setActionError(null)
    try {
      let imagePath: string | null = null
      if (pickedImage) {
        imagePath = await uploadPromotionImage({
          ownerId,
          businessId,
          productId,
          fileBase64: pickedImage.base64,
          mimeType: pickedImage.mimeType,
        })
      }
      await createPromotion({
        businessId,
        ownerId,
        productId,
        startDate: toDateIso(startDate),
        endDate: toDateIso(endDate),
        startTime: toTimeIso(startTime),
        endTime: toTimeIso(endTime),
        description: trimmedDescription,
        imagePath,
      })
      setDescription('')
      setPickedImage(null)
      await load()
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo crear la promoción.'
      if (message === PROMOTION_LIMIT_MESSAGE) {
        Alert.alert('Promociones', message)
      } else {
        setActionError(message)
      }
    } finally {
      setCreating(false)
    }
  }

  async function applyStatusChange(promotion: BusinessPromotion, active: boolean) {
    setActionError(null)
    setStatusBusyId(promotion.id)
    try {
      await setPromotionStatus(promotion.id, ownerId, active)
      await load()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No se pudo actualizar la promoción.')
    } finally {
      setStatusBusyId(null)
    }
  }

  function handleActivatePress(promotion: BusinessPromotion) {
    if (canDeactivate) {
      void applyStatusChange(promotion, true)
      return
    }
    Alert.alert(
      'Activar promoción',
      'No se va a poder desactivar ni editar manualmente: se desactiva sola cuando termine el período indicado.\n\n' +
        'Con una suscripción activa podés poner promociones a todos tus productos, actualizarlas y desactivarlas cuando quieras.',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Activar de todos modos', onPress: () => void applyStatusChange(promotion, true) },
      ]
    )
  }

  if (status === 'loading' || status === 'error') {
    return (
      <View style={styles.tabContentInner}>
        <SectionState loading={status === 'loading'} errorMessage={status === 'error' ? errorMessage : null} onRetry={load} emptyMessage={null} />
      </View>
    )
  }

  return (
    <View style={styles.tabContentInner}>
      {actionError ? <Banner variant="error" message={actionError} /> : null}

      {products.length === 0 ? (
        <Banner variant="info" message="Creá un producto/servicio en la pestaña Productos antes de armar una promoción." />
      ) : (
        <>
          <Text style={styles.configSectionTitle}>Nueva promoción</Text>
          <View style={styles.configDayTimes}>
            {products.map((product) => (
              <Chip key={product.id} label={product.name} selected={productId === product.id} onPress={() => setProductId(product.id)} />
            ))}
          </View>

          <View style={styles.configDayTimes}>
            <View style={styles.configDayTimeField}>
              <Text style={styles.configDayLabel}>Fecha de inicio</Text>
              <Button title={toDateIso(startDate)} variant="secondary" onPress={() => setDatePickerOpen('start')} />
            </View>
            <View style={styles.configDayTimeField}>
              <Text style={styles.configDayLabel}>Hora de inicio</Text>
              <Button title={toTimeIso(startTime)} variant="secondary" onPress={() => setTimePickerOpen('start')} />
            </View>
          </View>
          <View style={styles.configDayTimes}>
            <View style={styles.configDayTimeField}>
              <Text style={styles.configDayLabel}>Fecha de fin</Text>
              <Button title={toDateIso(endDate)} variant="secondary" onPress={() => setDatePickerOpen('end')} />
            </View>
            <View style={styles.configDayTimeField}>
              <Text style={styles.configDayLabel}>Hora de fin</Text>
              <Button title={toTimeIso(endTime)} variant="secondary" onPress={() => setTimePickerOpen('end')} />
            </View>
          </View>

          {datePickerOpen ? (
            <DateTimePicker
              value={datePickerOpen === 'start' ? startDate : endDate}
              mode="date"
              onChange={(_event, selected) => {
                setDatePickerOpen(null)
                if (!selected) return
                if (datePickerOpen === 'start') setStartDate(selected)
                else setEndDate(selected)
              }}
            />
          ) : null}
          {timePickerOpen ? (
            <DateTimePicker
              value={timePickerOpen === 'start' ? startTime : endTime}
              mode="time"
              onChange={(_event, selected) => {
                setTimePickerOpen(null)
                if (!selected) return
                if (timePickerOpen === 'start') setStartTime(selected)
                else setEndTime(selected)
              }}
            />
          ) : null}

          <TextField
            label="Descripción (palabras clave, máx. 100 caracteres)"
            value={description}
            onChangeText={(text) => setDescription(text.slice(0, 100))}
            placeholder="Ej: 2x1 zapatillas running talla 38-42"
            multiline
          />

          <Text style={styles.configDayLabel}>Imagen de la promoción (opcional)</Text>
          {pickedImage ? (
            <View style={styles.configDayRow}>
              <Image source={{ uri: pickedImage.uri }} style={styles.promotionImagePreview} resizeMode="cover" />
              <Button title="Quitar imagen" variant="secondary" onPress={() => setPickedImage(null)} />
            </View>
          ) : (
            <Button title="Agregar imagen" variant="secondary" onPress={() => void handlePickImage()} />
          )}

          <Button title="Crear promoción" onPress={() => void handleCreate()} loading={creating} />
        </>
      )}

      <Text style={styles.configSectionTitle}>Mis promociones</Text>
      {promotions.length === 0 ? (
        <Text style={styles.limitHint}>Todavía no creaste ninguna promoción.</Text>
      ) : (
        promotions.map((promotion) => {
          const busy = statusBusyId === promotion.id
          return (
            <View key={promotion.id} style={styles.configDayRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.configDayLabel}>
                  {promotion.productName} — {promotion.status === 'active' ? 'Activa' : 'Inactiva'}
                </Text>
                <Text style={styles.limitHint}>Código {promotion.externalCode}</Text>
                <Text style={styles.limitHint}>
                  {formatDateTimeDisplay(promotion.startAt)} a {formatDateTimeDisplay(promotion.endAt)}
                </Text>
              </View>
              {promotion.status === 'inactive' ? (
                <Button title="Activar" onPress={() => handleActivatePress(promotion)} loading={busy} />
              ) : (
                <Button
                  title="Desactivar"
                  variant="secondary"
                  onPress={() => void applyStatusChange(promotion, false)}
                  loading={busy}
                  disabled={!canDeactivate}
                />
              )}
            </View>
          )
        })
      )}
    </View>
  )
}

interface VideosTabProps {
  businessId: string
}

function VideosTab({ businessId }: VideosTabProps) {
  const [status, setStatus] = useState<SectionStatus>('loading')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [videos, setVideos] = useState<CatalogVideo[]>([])

  async function load() {
    setStatus('loading')
    setErrorMessage(null)
    try {
      const found = await fetchVideosReadOnly(businessId)
      setVideos(found)
      setStatus(found.length > 0 ? 'loaded' : 'empty')
    } catch (err) {
      setStatus('error')
      setErrorMessage(err instanceof Error ? err.message : 'No se pudieron cargar los videos.')
    }
  }

  useEffect(() => {
    void load()
  }, [businessId])

  return (
    <View style={styles.tabContentInner}>
      {status !== 'loaded' ? (
        <SectionState
          loading={status === 'loading'}
          errorMessage={status === 'error' ? errorMessage : null}
          onRetry={load}
          emptyMessage={status === 'empty' ? 'Este negocio aún no tiene videos.' : null}
        />
      ) : (
        <FlatList
          data={videos}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          renderItem={({ item, index }) => <ListRow index={index} label={item.url} />}
        />
      )}
    </View>
  )
}

const DAY_TYPES: DayType[] = ['weekday', 'saturday', 'sunday', 'holiday']
const DAY_LABELS: Record<DayType, string> = {
  weekday: 'Lunes a viernes',
  saturday: 'Sábados',
  sunday: 'Domingos',
  holiday: 'Feriados',
}
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/

interface DayHoursState {
  closed: boolean
  startTime: string
  endTime: string
}

function defaultDayState(): DayHoursState {
  return { closed: true, startTime: '', endTime: '' }
}

function toHtmlTime(value: string | null): string {
  return value ? value.slice(0, 5) : ''
}

interface ConfigTabProps {
  businessId: string
  ownerId: string
}

function ConfigTab({ businessId, ownerId }: ConfigTabProps) {
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [durationOptions, setDurationOptions] = useState<AppointmentDurationOption[]>([])
  const [durationMinutes, setDurationMinutes] = useState(30)

  const [operatorCountInput, setOperatorCountInput] = useState('1')

  const [hours, setHours] = useState<Record<DayType, DayHoursState>>({
    weekday: defaultDayState(),
    saturday: defaultDayState(),
    sunday: defaultDayState(),
    holiday: defaultDayState(),
  })

  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setLoadError(null)
    Promise.all([
      getOperatorCount(businessId),
      listBusinessHours(businessId),
      listAppointmentDurationOptions(),
      getAppointmentDurationMinutes(businessId),
    ])
      .then(([count, entries, durations, currentDuration]) => {
        if (cancelled) return
        setDurationOptions(durations)
        setDurationMinutes(currentDuration)
        setOperatorCountInput(String(count > 0 ? count : 1))
        const next: Record<DayType, DayHoursState> = {
          weekday: defaultDayState(),
          saturday: defaultDayState(),
          sunday: defaultDayState(),
          holiday: defaultDayState(),
        }
        for (const entry of entries) {
          next[entry.dayType] = {
            closed: entry.startTime === null,
            startTime: toHtmlTime(entry.startTime),
            endTime: toHtmlTime(entry.endTime),
          }
        }
        setHours(next)
      })
      .catch((err) => setLoadError(err instanceof Error ? err.message : 'No se pudo cargar la configuración.'))
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [businessId])

  function updateDay(dayType: DayType, patch: Partial<DayHoursState>) {
    setHours((prev) => ({ ...prev, [dayType]: { ...prev[dayType], ...patch } }))
  }

  async function handleSaveDuration() {
    await setAppointmentDurationMinutes(businessId, ownerId, durationMinutes)
  }

  async function handleSaveOperators() {
    const count = Number(operatorCountInput)
    if (!Number.isInteger(count) || count < 1 || count > 50) {
      throw new Error('Ingresá un número entero entre 1 y 50.')
    }
    await setOperatorCount(businessId, ownerId, count)
  }

  async function handleSaveHours() {
    const payload: BusinessHoursEntry[] = []
    for (const dayType of DAY_TYPES) {
      const day = hours[dayType]
      if (day.closed) {
        payload.push({ dayType, startTime: null, endTime: null })
        continue
      }
      if (!TIME_PATTERN.test(day.startTime) || !TIME_PATTERN.test(day.endTime)) {
        throw new Error(`Ingresá la hora de ${DAY_LABELS[dayType]} en formato HH:MM, o marcalo como cerrado.`)
      }
      if (day.startTime >= day.endTime) {
        throw new Error(`En ${DAY_LABELS[dayType]}, la hora de inicio debe ser anterior a la de fin.`)
      }
      payload.push({ dayType, startTime: day.startTime, endTime: day.endTime })
    }
    await saveBusinessHours(businessId, ownerId, payload)
  }

  async function handleSaveAll() {
    setSaveError(null)
    setSaveSuccess(null)
    setSaving(true)

    const errors: string[] = []
    for (const save of [handleSaveDuration, handleSaveOperators, handleSaveHours]) {
      try {
        await save()
      } catch (err) {
        errors.push(err instanceof Error ? err.message : 'No se pudo guardar la configuración.')
      }
    }

    setSaving(false)
    if (errors.length > 0) {
      setSaveError(errors.join(' '))
    } else {
      setSaveSuccess('Configuración guardada.')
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
      <View style={styles.tabContentInner}>
        <Banner variant="error" message={loadError} />
      </View>
    )
  }

  return (
    <View style={styles.tabContentInner}>
      <Text style={styles.configSectionTitle}>Duración de la cita</Text>
      <View style={styles.configDayTimes}>
        {durationOptions.map((option) => (
          <Chip
            key={option.minutes}
            label={option.label}
            selected={durationMinutes === option.minutes}
            onPress={() => setDurationMinutes(option.minutes)}
          />
        ))}
      </View>

      <Text style={styles.configSectionTitle}>Operarios</Text>
      <TextField
        label="Cantidad de operarios"
        value={operatorCountInput}
        onChangeText={setOperatorCountInput}
        keyboardType="numeric"
      />

      <Text style={styles.configSectionTitle}>Horario de atención</Text>
      {DAY_TYPES.map((dayType) => (
        <View key={dayType} style={styles.configDayRow}>
          <Text style={styles.configDayLabel}>{DAY_LABELS[dayType]}</Text>
          <Chip
            label={hours[dayType].closed ? 'Cerrado' : 'Abierto'}
            selected={hours[dayType].closed}
            onPress={() => updateDay(dayType, { closed: !hours[dayType].closed })}
          />
          {!hours[dayType].closed ? (
            <View style={styles.configDayTimes}>
              <TextField
                value={hours[dayType].startTime}
                onChangeText={(text) => updateDay(dayType, { startTime: text })}
                placeholder="Desde (HH:MM)"
              />
              <TextField
                value={hours[dayType].endTime}
                onChangeText={(text) => updateDay(dayType, { endTime: text })}
                placeholder="Hasta (HH:MM)"
              />
            </View>
          ) : null}
        </View>
      ))}
      <Button title="Guardar" onPress={() => void handleSaveAll()} loading={saving} />
      {saveError ? <Banner variant="error" message={saveError} /> : null}
      {saveSuccess ? <Banner variant="info" message={saveSuccess} /> : null}
    </View>
  )
}

function parseStartTime(startTime: string): { hour12: number; minute: number; isAM: boolean } {
  const [hours24, minutes] = startTime.split(':').map(Number)
  const isAM = hours24 < 12
  let hour12 = hours24 % 12
  if (hour12 === 0) hour12 = 12
  return { hour12, minute: minutes, isAM }
}

function buildStartTime24(hour12: number, minute: number, isAM: boolean): string {
  let hours24: number
  if (isAM) hours24 = hour12 === 12 ? 0 : hour12
  else hours24 = hour12 === 12 ? 12 : hour12 + 12
  return `${String(hours24).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

function formatDateIso(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function parseAppointmentDate(appointmentDate: string): Date {
  const [y, m, d] = appointmentDate.split('-').map(Number)
  return new Date(y, m - 1, d)
}

interface CitasTabProps {
  businessId: string
  ownerId: string
}

function CitasTab({ businessId, ownerId }: CitasTabProps) {
  const [status, setStatus] = useState<SectionStatus>('loading')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [appointments, setAppointments] = useState<BusinessAppointment[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const [newDate, setNewDate] = useState<Date>(new Date())
  const [showDatePicker, setShowDatePicker] = useState(false)
  const [hour12, setHour12] = useState(12)
  const [minute, setMinute] = useState(0)
  const [isAM, setIsAM] = useState(true)
  const [pickerMode, setPickerMode] = useState<ClockMode>('hour')
  const [hourText, setHourText] = useState('12')
  const [minuteText, setMinuteText] = useState('00')

  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  async function load() {
    setStatus('loading')
    setErrorMessage(null)
    try {
      const found = await listBusinessAppointments(businessId, ownerId)
      setAppointments(found)
      setStatus(found.length > 0 ? 'loaded' : 'empty')
    } catch (err) {
      setStatus('error')
      setErrorMessage(err instanceof Error ? err.message : 'No se pudieron cargar las citas.')
    }
  }

  useEffect(() => {
    void load()
  }, [businessId, ownerId])

  const selected = appointments.find((a) => a.id === selectedId) ?? null

  function handleSelect(appointment: BusinessAppointment) {
    setSelectedId(appointment.id)
    setSaveError(null)
    setNewDate(parseAppointmentDate(appointment.appointmentDate))
    const parsed = parseStartTime(appointment.startTime)
    setHour12(parsed.hour12)
    setMinute(parsed.minute)
    setIsAM(parsed.isAM)
    setHourText(String(parsed.hour12))
    setMinuteText(String(parsed.minute).padStart(2, '0'))
    setPickerMode('hour')
  }

  function handleHourTextChange(text: string) {
    setHourText(text)
    const n = Number(text)
    if (Number.isInteger(n) && n >= 1 && n <= 12) setHour12(n)
  }

  function handleMinuteTextChange(text: string) {
    setMinuteText(text)
    const n = Number(text)
    if (Number.isInteger(n) && n >= 0 && n <= 59) setMinute(n)
  }

  function handleHourHandChange(h: number) {
    setHour12(h)
    setHourText(String(h))
  }

  function handleMinuteHandChange(m: number) {
    setMinute(m)
    setMinuteText(String(m).padStart(2, '0'))
  }

  async function handleGuardarCita() {
    if (!selected) return
    setSaveError(null)
    setSaving(true)
    try {
      await rescheduleAppointment(selected.id, ownerId, formatDateIso(newDate), buildStartTime24(hour12, minute, isAM))
      setSelectedId(null)
      await load()
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'No se pudo reprogramar la cita.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <View style={styles.tabContentInner}>
      {status !== 'loaded' ? (
        <SectionState
          loading={status === 'loading'}
          errorMessage={status === 'error' ? errorMessage : null}
          onRetry={load}
          emptyMessage={status === 'empty' ? 'Este negocio aún no tiene citas.' : null}
        />
      ) : (
        <FlatList
          data={appointments}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          renderItem={({ item, index }) => (
            <Pressable onPress={() => handleSelect(item)}>
              <ListRow
                index={index}
                label={`${item.appointmentDate} ${item.startTime.slice(0, 5)} - ${item.customerName} - ${item.description} (${
                  item.status === 'confirmed' ? 'Confirmada' : 'Pendiente de aceptación'
                })`}
              />
            </Pressable>
          )}
        />
      )}

      {!selected ? (
        <Text style={styles.limitHint}>Elegí una cita para reprogramarla.</Text>
      ) : (
        <View style={styles.tabContentInner}>
          <Text style={styles.configSectionTitle}>Fecha de la cita</Text>
          <Button title={formatDateIso(newDate)} variant="secondary" onPress={() => setShowDatePicker(true)} />
          {showDatePicker ? (
            <DateTimePicker
              value={newDate}
              mode="date"
              minimumDate={new Date()}
              onChange={(_event, pickedDate) => {
                setShowDatePicker(false)
                if (pickedDate) setNewDate(pickedDate)
              }}
            />
          ) : null}

          <Text style={styles.configSectionTitle}>Hora</Text>
          <AnalogTimePicker
            hour12={hour12}
            minute={minute}
            mode={pickerMode}
            onHourChange={handleHourHandChange}
            onMinuteChange={handleMinuteHandChange}
          />
          <View style={styles.configDayTimes}>
            <TextField
              label="Hora"
              value={hourText}
              onChangeText={handleHourTextChange}
              onFocus={() => setPickerMode('hour')}
              keyboardType="numeric"
            />
            <TextField
              label="Minutos"
              value={minuteText}
              onChangeText={handleMinuteTextChange}
              onFocus={() => setPickerMode('minute')}
              keyboardType="numeric"
            />
            <Chip label="AM" selected={isAM} onPress={() => setIsAM(true)} />
            <Chip label="PM" selected={!isAM} onPress={() => setIsAM(false)} />
          </View>

          <Text style={styles.configSectionTitle}>Descripción de la solicitud</Text>
          <Text style={styles.descriptionText}>{selected.description}</Text>

          {saveError ? <Banner variant="error" message={saveError} /> : null}
          <Button title="Guardar" onPress={() => void handleGuardarCita()} loading={saving} />
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  descriptionText: {
    fontSize: typography.size.sm,
    color: colors.gray[800],
  },
  limitHint: {
    color: colors.gray[600],
    fontSize: typography.size.sm,
    marginBottom: spacing[2],
  },
  configSectionTitle: {
    fontSize: typography.size.base,
    fontWeight: typography.weight.semibold as '600',
    color: colors.gray[900],
    marginTop: spacing[3],
    marginBottom: spacing[2],
  },
  configDayRow: {
    marginBottom: spacing[3],
    gap: spacing[2],
  },
  configDayLabel: {
    fontSize: typography.size.sm,
    fontWeight: typography.weight.medium as '500',
    color: colors.gray[700],
  },
  configDayTimes: {
    flexDirection: 'row',
    gap: spacing[2],
  },
  configDayTimeField: {
    flex: 1,
    gap: spacing[1],
  },
  promotionImagePreview: {
    width: 72,
    height: 72,
    borderRadius: radius.md,
    backgroundColor: colors.gray[100],
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing[2],
  },
  titleNoMargin: {
    marginBottom: 0,
  },
  saveButton: {
    alignSelf: 'auto',
    paddingHorizontal: spacing[4],
  },
  activationArea: {
    gap: spacing[3],
  },
  tabArea: {
    minHeight: 200,
  },
  tabContent: {
    flex: 1,
  },
  tabContentHidden: {
    display: 'none',
  },
  tabContentInner: {
    gap: spacing[3],
  },
  list: {
    gap: spacing[2],
  },
})
