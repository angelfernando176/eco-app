import { ActivityIndicator, Image, Pressable, StyleSheet, type ImageSourcePropType } from 'react-native'
import { colors, sizes } from '../theme'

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

// The icon images (apps/mobile/src/imgs/*.png, 512x512) each already draw their own complete
// card: a colored rounded border, background and internal padding around the guide text/icon
// are baked into the artwork (confirmed by opening the source files directly). Wrapping that
// already-framed image in another bordered, padded box (the old `base` style below) doubled
// the framing: the image's own margin shrank it to fit inside the component's extra padding,
// then the component's border drew a second frame around that already-shrunk image — reported
// by the user as part of the image looking lost inside an outer margin. The fix removes the
// component's own border/background/padding entirely and lets the image fill the button edge
// to edge at its native 1:1 aspect ratio, whatever width the 3-column row gives it; `minHeight`
// stays only as an accessibility floor (44dp minimum touch target) for unusually narrow rows.
const styles = StyleSheet.create({
  base: {
    flex: 1,
    aspectRatio: 1,
    minHeight: sizes.controlHeight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.6,
  },
  icon: {
    width: '100%',
    height: '100%',
  },
})
