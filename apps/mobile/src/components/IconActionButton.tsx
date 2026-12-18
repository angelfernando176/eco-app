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

// The icon images (apps/mobile/src/imgs/*.png, 512x512) draw their own guide text baked in
// (e.g. "Buscar en otro lugar" across 2 lines). Measured on the source images, that text
// occupies roughly 10-18% of the image height, so at the old 32dp display size the text
// rendered at only ~4-6dp tall (illegible). 72dp keeps the text around 13-20dp, matching the
// 44dp control-height standard rounded up to the next readable step for baked-in captions.
const ICON_SIZE = 72

const styles = StyleSheet.create({
  base: {
    flex: 1,
    minHeight: Math.max(sizes.controlHeight, ICON_SIZE + spacing[2] * 2),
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
    width: ICON_SIZE,
    height: ICON_SIZE,
  },
})
