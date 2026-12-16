import { useState } from 'react'
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native'
import { colors, radius, sizes, spacing, typography } from '../theme'

export interface TextFieldProps extends TextInputProps {
  label?: string
  error?: string
}

export function TextField({ label, error, style, secureTextEntry, ...inputProps }: TextFieldProps) {
  const [revealed, setRevealed] = useState(false)
  const isPassword = secureTextEntry === true

  return (
    <View style={styles.container}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View style={styles.inputWrap}>
        <TextInput
          style={[styles.input, isPassword && styles.inputWithToggle, error && styles.inputError, style]}
          placeholderTextColor={colors.gray[400]}
          secureTextEntry={isPassword ? !revealed : secureTextEntry}
          {...inputProps}
        />
        {isPassword ? (
          <Pressable
            onPress={() => setRevealed((v) => !v)}
            style={styles.toggle}
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          >
            <Text style={styles.toggleText}>{revealed ? 'Ocultar' : 'Mostrar'}</Text>
          </Pressable>
        ) : null}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    alignSelf: 'stretch',
  },
  label: {
    marginBottom: spacing[1],
    fontSize: typography.size.sm,
    color: colors.gray[700],
    fontWeight: typography.weight.medium as '500',
  },
  inputWrap: {
    position: 'relative',
    justifyContent: 'center',
  },
  input: {
    borderWidth: 1,
    borderColor: colors.gray[300],
    borderRadius: radius.md,
    minHeight: sizes.controlHeight,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    fontSize: typography.size.base,
    color: colors.gray[900],
    textAlignVertical: 'center',
  },
  inputWithToggle: {
    paddingRight: spacing[3] + 56,
  },
  toggle: {
    position: 'absolute',
    right: spacing[2],
    paddingHorizontal: spacing[2],
    paddingVertical: spacing[1],
  },
  toggleText: {
    fontSize: typography.size.xs,
    fontWeight: typography.weight.medium as '500',
    color: colors.gray[600],
  },
  inputError: {
    borderColor: colors.danger[500],
  },
  error: {
    marginTop: spacing[1],
    fontSize: typography.size.xs,
    color: colors.danger[600],
  },
})
