import { useEffect, useState } from 'react'
import { Linking, StyleSheet, Text, View } from 'react-native'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { buildGoogleMapsUrls } from '../../services/businessDetailLogic'
import type { BusinessResult } from '../../services/businessSearchLogic'
import { listBusinessHours, type BusinessHoursEntry, type DayType } from '../../services/mobileConfigApi'
import { colors, spacing, typography } from '../../theme'

export interface ContactTabProps {
  business: BusinessResult
}

const DAY_ORDER: DayType[] = ['weekday', 'saturday', 'sunday', 'holiday']
const DAY_LABELS: Record<DayType, string> = {
  weekday: 'Lunes a viernes',
  saturday: 'Sábados',
  sunday: 'Domingos',
  holiday: 'Feriados',
}

function formatHours(entry: BusinessHoursEntry | undefined): string {
  if (!entry || !entry.startTime || !entry.endTime) return 'Cerrado'
  return `${entry.startTime.slice(0, 5)} a ${entry.endTime.slice(0, 5)}`
}

export function ContactTab({ business }: ContactTabProps) {
  const { searchUrl } = buildGoogleMapsUrls(business.latitude, business.longitude, business.tradeName)
  const [hours, setHours] = useState<BusinessHoursEntry[]>([])

  useEffect(() => {
    let cancelled = false
    listBusinessHours(business.id)
      .then((entries) => {
        if (!cancelled) setHours(entries)
      })
      .catch(() => {
        /* el horario es informativo; si falla la carga, simplemente no se muestra */
      })
    return () => {
      cancelled = true
    }
  }, [business.id])

  function handleCall() {
    void Linking.openURL(`tel:${business.phone}`)
  }

  function handleEmail() {
    void Linking.openURL(`mailto:${business.representativeEmail}`)
  }

  function handleOpenMaps() {
    void Linking.openURL(searchUrl)
  }

  return (
    <View style={styles.container}>
      <Card style={styles.card}>
        <Text style={styles.tradeName}>{business.tradeName}</Text>
        <Text style={styles.line}>
          {business.mainStreet} {business.number}, {business.secondaryStreet}
        </Text>
        {business.reference ? <Text style={styles.line}>{business.reference}</Text> : null}
        <Text style={styles.line}>RUC: {business.ruc}</Text>
        <Text style={styles.line}>Teléfono: {business.phone}</Text>
        <Text style={styles.line}>Correo: {business.representativeEmail}</Text>
      </Card>

      {hours.length > 0 ? (
        <Card style={styles.card}>
          <Text style={styles.sectionTitle}>Horario de atención</Text>
          {DAY_ORDER.map((dayType) => (
            <Text key={dayType} style={styles.line}>
              {DAY_LABELS[dayType]}: {formatHours(hours.find((h) => h.dayType === dayType))}
            </Text>
          ))}
        </Card>
      ) : null}

      <View style={styles.actions}>
        <Button title="Llamar" onPress={handleCall} />
        <Button title="Enviar correo" variant="secondary" onPress={handleEmail} />
        <Button title="Abrir en Google Maps" variant="ghost" onPress={handleOpenMaps} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    padding: spacing[4],
    gap: spacing[4],
  },
  card: {
    gap: spacing[1],
  },
  tradeName: {
    fontSize: typography.size.xl,
    fontWeight: typography.weight.bold as '700',
    color: colors.brand[700],
    marginBottom: spacing[2],
  },
  sectionTitle: {
    fontSize: typography.size.base,
    fontWeight: typography.weight.semibold as '600',
    color: colors.gray[900],
    marginBottom: spacing[1],
  },
  line: {
    fontSize: typography.size.base,
    color: colors.gray[800],
  },
  actions: {
    gap: spacing[2],
  },
})
