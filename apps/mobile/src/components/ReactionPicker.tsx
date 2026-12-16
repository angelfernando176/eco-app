import { Pressable, StyleSheet, Text, View } from 'react-native'
import { colors, radius, sizes, spacing, typography } from '../theme'

export interface ReactionOption<T extends string> {
  value: T
  emoji: string
  label: string
}

export interface ReactionPickerProps<T extends string> {
  options: ReadonlyArray<ReactionOption<T>>
  selected?: T | null
  disabled?: boolean
  onSelect: (value: T) => void
}

/** Row of circular emoji reaction buttons (e.g. like/love/dislike on a promotion). */
export function ReactionPicker<T extends string>({ options, selected, disabled = false, onSelect }: ReactionPickerProps<T>) {
  return (
    <View style={styles.row}>
      {options.map((option) => (
        <Pressable
          key={option.value}
          onPress={() => onSelect(option.value)}
          disabled={disabled}
          style={[styles.button, selected === option.value && styles.buttonSelected, disabled && styles.buttonDisabled]}
          accessibilityRole="button"
          accessibilityLabel={option.label}
        >
          <Text style={styles.emoji}>{option.emoji}</Text>
        </Pressable>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: spacing[3],
  },
  button: {
    width: sizes.controlHeight,
    height: sizes.controlHeight,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.gray[200],
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonSelected: {
    borderColor: colors.brand[500],
    backgroundColor: colors.brand[50],
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  emoji: {
    fontSize: typography.size.lg,
  },
})
