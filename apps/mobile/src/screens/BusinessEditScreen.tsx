import { useEffect, useState } from 'react'
import { ActivityIndicator, Alert, FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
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
import { mapUploadErrorToSpanish, validateProductName, validateSkillName } from '../services/mobileContentLogic'
import { obtenerPlanLimitsLocal, syncPlanLimits } from '../services/planLimitsSync'
import { commonStyles } from '../styles/common'
import { colors, spacing, typography } from '../theme'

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

type TabKey = 'skills' | 'productos' | 'videos' | 'config' | 'citas'

/** Maps the screen's access role to the plan_limits row key ('none' tiene los mismos límites que "free"). */
function planKeyFor(role: 'none' | 'subscribed' | 'admin'): 'free' | 'subscribed' | 'admin' {
  return role === 'none' ? 'free' : role
}

const TABS: ReadonlyArray<{ key: TabKey; label: string }> = [
  { key: 'skills', label: 'Skills' },
  { key: 'productos', label: 'Productos' },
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
  const [durationSaving, setDurationSaving] = useState(false)
  const [durationError, setDurationError] = useState<string | null>(null)
  const [durationSuccess, setDurationSuccess] = useState<string | null>(null)

  const [operatorCountInput, setOperatorCountInput] = useState('1')
  const [operatorSaving, setOperatorSaving] = useState(false)
  const [operatorError, setOperatorError] = useState<string | null>(null)
  const [operatorSuccess, setOperatorSuccess] = useState<string | null>(null)

  const [hours, setHours] = useState<Record<DayType, DayHoursState>>({
    weekday: defaultDayState(),
    saturday: defaultDayState(),
    sunday: defaultDayState(),
    holiday: defaultDayState(),
  })
  const [hoursSaving, setHoursSaving] = useState(false)
  const [hoursError, setHoursError] = useState<string | null>(null)
  const [hoursSuccess, setHoursSuccess] = useState<string | null>(null)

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
    setDurationError(null)
    setDurationSuccess(null)
    setDurationSaving(true)
    try {
      await setAppointmentDurationMinutes(businessId, ownerId, durationMinutes)
      setDurationSuccess('Duración de la cita actualizada.')
    } catch (err) {
      setDurationError(err instanceof Error ? err.message : 'No se pudo guardar la duración de la cita.')
    } finally {
      setDurationSaving(false)
    }
  }

  async function handleSaveOperators() {
    setOperatorError(null)
    setOperatorSuccess(null)

    const count = Number(operatorCountInput)
    if (!Number.isInteger(count) || count < 1 || count > 50) {
      setOperatorError('Ingresá un número entero entre 1 y 50.')
      return
    }

    setOperatorSaving(true)
    try {
      await setOperatorCount(businessId, ownerId, count)
      setOperatorSuccess('Cantidad de operarios actualizada.')
    } catch (err) {
      setOperatorError(err instanceof Error ? err.message : 'No se pudo guardar la cantidad de operarios.')
    } finally {
      setOperatorSaving(false)
    }
  }

  async function handleSaveHours() {
    setHoursError(null)
    setHoursSuccess(null)

    const payload: BusinessHoursEntry[] = []
    for (const dayType of DAY_TYPES) {
      const day = hours[dayType]
      if (day.closed) {
        payload.push({ dayType, startTime: null, endTime: null })
        continue
      }
      if (!TIME_PATTERN.test(day.startTime) || !TIME_PATTERN.test(day.endTime)) {
        setHoursError(`Ingresá la hora de ${DAY_LABELS[dayType]} en formato HH:MM, o marcalo como cerrado.`)
        return
      }
      if (day.startTime >= day.endTime) {
        setHoursError(`En ${DAY_LABELS[dayType]}, la hora de inicio debe ser anterior a la de fin.`)
        return
      }
      payload.push({ dayType, startTime: day.startTime, endTime: day.endTime })
    }

    setHoursSaving(true)
    try {
      await saveBusinessHours(businessId, ownerId, payload)
      setHoursSuccess('Horario de atención actualizado.')
    } catch (err) {
      setHoursError(err instanceof Error ? err.message : 'No se pudo guardar el horario.')
    } finally {
      setHoursSaving(false)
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
      <Button title="Guardar" onPress={() => void handleSaveDuration()} loading={durationSaving} />
      {durationError ? <Banner variant="error" message={durationError} /> : null}
      {durationSuccess ? <Banner variant="info" message={durationSuccess} /> : null}

      <Text style={styles.configSectionTitle}>Operarios</Text>
      <TextField
        label="Cantidad de operarios"
        value={operatorCountInput}
        onChangeText={setOperatorCountInput}
        keyboardType="numeric"
      />
      <Button title="Guardar" onPress={() => void handleSaveOperators()} loading={operatorSaving} />
      {operatorError ? <Banner variant="error" message={operatorError} /> : null}
      {operatorSuccess ? <Banner variant="info" message={operatorSuccess} /> : null}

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
      <Button title="Guardar horarios" onPress={() => void handleSaveHours()} loading={hoursSaving} />
      {hoursError ? <Banner variant="error" message={hoursError} /> : null}
      {hoursSuccess ? <Banner variant="info" message={hoursSuccess} /> : null}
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
