import { ActivityIndicator, Image, Pressable, StyleSheet, Text, type ImageSourcePropType } from 'react-native'
import { colors, radius, sizes, spacing, typography } from '../theme'

export interface IconActionButtonProps {
  icon: ImageSourcePropType
  label: string
  onPress: () => void
  disabled?: boolean
  loading?: boolean
}

/** Icon-over-label action button (e.g. Buscar / Buscar en otro lugar / Promociones row). */
export function IconActionButton({ icon, label, onPress, disabled = false, loading = false }: IconActionButtonProps) {
  const isDisabled = disabled || loading

  return (
    <Pressable onPress={onPress} disabled={isDisabled} style={[styles.base, isDisabled && styles.disabled]}>
      {loading ? (
        <ActivityIndicator color={colors.brand[600]} />
      ) : (
        <>
          <Image source={icon} style={styles.icon} resizeMode="contain" />
          <Text style={styles.label} numberOfLines={2}>
            {label}
          </Text>
        </>
      )}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  base: {
    flex: 1,
    minHeight: sizes.controlHeight * 2,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.gray[200],
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing[2],
    paddingHorizontal: spacing[1],
    gap: spacing[1],
  },
  disabled: {
    opacity: 0.6,
  },
  icon: {
    width: 32,
    height: 32,
  },
  label: {
    fontSize: typography.size.xs,
    fontWeight: typography.weight.semibold as '600',
    color: colors.gray[800],
    textAlign: 'center',
  },
})
