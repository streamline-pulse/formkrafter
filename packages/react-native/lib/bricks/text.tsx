import { useState } from 'react'
import { TextInput } from 'react-native'
import type { KeyboardTypeOptions } from 'react-native'
import { editNumberText, formatNumberText, parseNumberText } from '@streamline-pulse/formkrafter-core'
import { createNativeBrick } from '../registry.js'
import type { NativeBrick, NativeBrickProps } from '../registry.js'
import { useFkTheme } from '../theme.js'
import { Field } from './field.js'

function TextControl(props: NativeBrickProps & {
  keyboardType?: KeyboardTypeOptions
  secure?: boolean
  multiline?: boolean
  numeric?: boolean
}) {
  const theme = useFkTheme()
  // A number is kept as it is typed until the field is left: "1," is not read back as "1".
  const [draft, setDraft] = useState<string>()
  const atRest = () => {
    if (props.data === undefined || props.data === null) return ''
    if (!props.numeric || typeof props.data !== 'number') return String(props.data)
    return (props.configs.thousands === true ? formatNumberText : editNumberText)(props.data, props.locale)
  }

  return (
    <Field label={props.configs.label} error={props.error}
      required={props.validations?.some((v) => v.validator === 'required')}>
      <TextInput
        value={draft ?? atRest()}
        editable={!props.disabled}
        placeholder={props.configs.placeholder ? String(props.configs.placeholder) : undefined}
        placeholderTextColor={theme.colorMuted}
        keyboardType={props.keyboardType}
        secureTextEntry={props.secure}
        multiline={props.multiline}
        accessibilityLabel={props.configs.label ? String(props.configs.label) : undefined}
        onFocus={() => {
          if (props.numeric && typeof props.data === 'number') setDraft(editNumberText(props.data, props.locale))
        }}
        onChangeText={(text) => {
          if (!props.numeric) return props.onDataChange(text)
          setDraft(text)
          if (text.trim() === '') return props.onDataChange(undefined)
          props.onDataChange(parseNumberText(text, props.locale) ?? text)
        }}
        onBlur={() => {
          setDraft(undefined)
          props.onLeave?.()
        }}
        style={{
          borderWidth: 1,
          borderColor: props.error ? theme.colorDanger : theme.colorBorder,
          borderRadius: theme.radius,
          backgroundColor: theme.colorSurface,
          color: theme.colorText,
          paddingHorizontal: theme.spacing * 1.5,
          paddingVertical: theme.spacing,
          fontSize: 15,
          minHeight: props.multiline ? 72 : undefined,
          opacity: props.disabled ? 0.6 : 1,
        }}
      />
    </Field>
  )
}

const variant = (
  id: string,
  extra: {
    keyboardType?: KeyboardTypeOptions
    secure?: boolean
    multiline?: boolean
    numeric?: boolean
  } = {},
): NativeBrick =>
  createNativeBrick({
    type: 'input',
    id,
    leaves: true,
    render: (props) => <TextControl {...props} {...extra} />,
  })

export const textBricks: NativeBrick[] = [
  variant('text'),
  variant('email', { keyboardType: 'email-address' }),
  variant('password', { secure: true }),
  variant('url', { keyboardType: 'url' }),
  variant('phone', { keyboardType: 'phone-pad' }),
  variant('textarea', { multiline: true }),
  variant('number', { keyboardType: 'numeric', numeric: true }),
]
