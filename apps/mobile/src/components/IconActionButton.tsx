import { useCallback, useState } from 'react'
import { ActivityIndicator, Image, Pressable, StyleSheet, type ImageSourcePropType, type LayoutChangeEvent } from 'react-native'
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
  // `aspectRatio: 1` on a `flex: 1` row child (the previous approach) still
  // let the rendered box end up shorter than it is wide on some devices,
  // cropping the top of the baked-in artwork (reported again after the T17
  // fix, which only removed an unrelated extra frame) — Yoga resolving
  // `aspectRatio` together with `flex` in a row is a known cross-platform
  // edge case. Measuring the box's own width via `onLayout` and setting an
  // explicit numeric height from it sidesteps that resolution entirely: the
  // box is a literal square (or the accessibility-floor height, whichever is
  // taller), never a CSS-derived approximation `resizeMode="contain"` could
  // disagree with.
  const [side, setSide] = useState<number>(sizes.controlHeight)
  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const { width } = event.nativeEvent.layout
    setSide(Math.max(width, sizes.controlHeight))
  }, [])

  return (
    <Pressable
      onPress={onPress}
      onLayout={handleLayout}
      disabled={isDisabled}
      style={[styles.base, { height: side }, isDisabled && styles.disabled]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {loading ? <ActivityIndicator color={colors.brand[600]} /> : <Image source={icon} style={styles.icon} resizeMode="contain" />}
    </Pressable>
  )
}

// The icon images (apps/mobile/src/imgs/*.png, 512x512) each already draw their own complete
// card: a colored rounded border, background and internal padding around the guide text/icon
// are baked into the artwork (confirmed by opening the source files directly). The component
// has no border/background/padding of its own; the image fills the button edge to edge at its
// native 1:1 aspect ratio. `height` is set explicitly per-instance (see `handleLayout` above)
// instead of `aspectRatio` here, so `side` is always an exact pixel match for the image's
// square box, whatever width the 3-column row gives it.
const styles = StyleSheet.create({
  base: {
    flex: 1,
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
