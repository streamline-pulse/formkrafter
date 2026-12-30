import { useEffect, useRef, useState } from 'react'
import { TextInput, View } from 'react-native'
import {
  countryByCode,
  fkT,
  listCountries,
  readPhone,
  splitPhone,
  startingCountry,
} from '@streamline-pulse/formkrafter-core'
import type { CountryOption } from '@streamline-pulse/formkrafter-core'
import { createNativeBrick } from '../registry.js'
import type { NativeBrick, NativeBrickProps } from '../registry.js'
import { useFkTheme } from '../theme.js'
import { Field } from './field.js'
import { SelectControl } from './select.js'
import { TextControl } from './text.js'

const offeredCountries = (props: NativeBrickProps): CountryOption[] => {
  const { preferred, others } = listCountries({
    locale: props.locale,
    only: props.configs.countries,
    preferred: props.configs.preferredCountries,
  })
  return [...preferred, ...others]
}

function CountryControl(props: NativeBrickProps) {
  const configs = {
    ...props.configs,
    optionsSource: 'static',
    options: offeredCountries(props).map(({ code, name }) => ({ label: name, value: code })),
    placeholder: props.configs.placeholder || fkT('country.placeholder'),
  }
  return <SelectControl {...props} configs={configs} />
}

const isInternational = (text: string): boolean => /^\s*(\+|00)/.test(text)

/** The country then the number, as fk-phone-input on the web; the value is both, in E.164. */
function PhoneControl(props: NativeBrickProps) {
  const theme = useFkTheme()
  const starting = startingCountry(props.configs, props.locale)
  const value = typeof props.data === 'string' ? props.data : undefined
  const [state, setState] = useState(() => {
    const { country, national } = splitPhone(value, starting)
    return { country: value ? country : undefined, text: national }
  })
  const emitted = useRef(value)
  const country = state.country ?? starting

  const read = (next: string | undefined) => {
    emitted.current = next
    const parts = splitPhone(next, country)
    setState({ country: next ? parts.country : state.country, text: parts.national })
  }

  useEffect(() => {
    if (value !== emitted.current) read(value)
  })

  const write = (text: string, chosen: string | undefined) => {
    const next = readPhone(text, chosen)
    emitted.current = next.value
    setState({ country: next.country, text })
    props.onDataChange(next.value)
  }

  const options = offeredCountries(props)
  const missing = country && !options.some(({ code }) => code === country)
  if (missing) options.unshift(...listCountries({ locale: props.locale, only: country }).others)
  const label = props.configs.label ? String(props.configs.label) : undefined
  const dial = countryByCode(country)?.dial

  return (
    <Field
      label={label}
      error={props.error}
      required={props.validations?.some((v) => v.validator === 'required')}
    >
      <View style={{ flexDirection: 'row', gap: theme.spacing / 2 }}>
        <SelectControl
          {...props}
          bare
          data={country}
          summary={country && dial ? `${country} +${dial}` : undefined}
          accessibleLabel={`${label ? `${label}, ` : ''}${fkT('phone.country')}`}
          configs={{
            optionsSource: 'static',
            options: options.map(({ code, name, dial: prefix }) => ({ label: `${name} (+${prefix})`, value: code })),
            placeholder: fkT('phone.choose'),
          }}
          onDataChange={(code) =>
            write(isInternational(state.text) ? splitPhone(emitted.current).national : state.text, String(code))
          }
        />
        <TextInput
          value={state.text}
          editable={!props.disabled}
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          autoComplete="tel"
          placeholder={props.configs.placeholder ? String(props.configs.placeholder) : undefined}
          placeholderTextColor={theme.colorMuted}
          accessibilityLabel={label ?? fkT('phone.number')}
          onChangeText={(text) => write(text, country)}
          onBlur={() => {
            // The country now beside the number says its dial code already.
            if (isInternational(state.text) && emitted.current) read(emitted.current)
            props.onLeave?.()
          }}
          style={{
            flex: 1,
            borderWidth: 1,
            borderColor: props.error ? theme.colorDanger : theme.colorBorder,
            borderRadius: theme.radius,
            backgroundColor: theme.colorSurface,
            color: theme.colorText,
            paddingHorizontal: theme.spacing * 1.5,
            paddingVertical: theme.spacing,
            fontSize: 15,
            opacity: props.disabled ? 0.6 : 1,
          }}
        />
      </View>
    </Field>
  )
}

export const countryBrick: NativeBrick = createNativeBrick({
  type: 'input',
  id: 'country',
  render: (props) => <CountryControl {...props} />,
})

export const phoneBrick: NativeBrick = createNativeBrick({
  type: 'input',
  id: 'phone',
  leaves: true,
  render: (props) =>
    props.configs.countryPicker === true ? (
      <PhoneControl {...props} />
    ) : (
      <TextControl {...props} keyboardType="phone-pad" />
    ),
})
