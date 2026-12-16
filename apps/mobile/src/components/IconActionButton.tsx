import { ActivityIndicator, Image, Pressable, StyleSheet, type ImageSourcePropType } from 'react-native'
import { colors, radius, sizes, spacing } from '../theme'

export interface IconActionButtonProps {
  icon: ImageSourcePropType
  label: string
  onPress: () => void
  disabled?: boolean
  loading?: boolean
}

/**
 * Icon action button (e.g. Buscar / Buscar en otro lugar / Promociones row).
 * The icon image already draws its own label text, so `label` is used only
 * for accessibility (screen readers), never rendered as visible text.
 */
export function IconActionButton({ icon, label, onPress, disabled = false, loading = false }: IconActionButtonProps) {
  const isDisabled = disabled || loading

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      style={[styles.base, isDisabled && styles.disabled]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {loading ? <ActivityIndicator color={colors.brand[600]} /> : <Image source={icon} style={styles.icon} resizeMode="contain" />}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  base: {
    flex: 1,
    minHeight: sizes.controlHeight,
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
})
