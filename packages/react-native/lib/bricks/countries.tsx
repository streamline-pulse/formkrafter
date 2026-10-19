import { useEffect, useRef, useState } from 'react'
import { FlatList, Modal, Pressable, Text, TextInput, View } from 'react-native'
import { fkT, listCountries, parseCountryList, splitPhone, toE164 } from '@streamline-pulse/formkrafter-core'
import type { CountryOption } from '@streamline-pulse/formkrafter-core'
import { createNativeBrick } from '../registry.js'
import type { NativeBrick, NativeBrickProps } from '../registry.js'
import { useFkTheme } from '../theme.js'
import { Field } from './field.js'
import { textBricks } from './text.js'

const required = (props: NativeBrickProps) => props.validations?.some((v) => v.validator === 'required')

/**
 * Choix d'un pays dans une feuille modale avec recherche ; `withDial` affiche
 * l'indicatif (telephone), `compact` reduit le declencheur au drapeau et a l'indicatif.
 */
export function CountryPicker(props: {
  value?: string
  countries: CountryOption[]
  onChange: (code: string) => void
  disabled?: boolean
  invalid?: boolean
  withDial?: boolean
  compact?: boolean
  accessibilityLabel?: string
  placeholder?: string
}) {
  const theme = useFkTheme()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const selected = props.countries.find((country) => country.code === props.value)
  const needle = query.trim().toLowerCase()
  const filtered = needle
    ? props.countries.filter(
        (country) =>
          country.name.toLowerCase().includes(needle) ||
          country.code.toLowerCase() === needle ||
          `+${country.dial}`.startsWith(needle.startsWith('+') ? needle : `+${needle}`),
      )
    : props.countries
  const close = () => {
    setOpen(false)
    setQuery('')
  }
  const summary = selected
    ? props.compact
      ? `${selected.flag} +${selected.dial}`
      : `${selected.flag} ${selected.name}${props.withDial ? ` (+${selected.dial})` : ''}`
    : props.placeholder

  return (
    <>
      <Pressable
        disabled={props.disabled}
        accessibilityRole="button"
        accessibilityLabel={props.accessibilityLabel}
        accessibilityValue={selected ? { text: `${selected.name} +${selected.dial}` } : undefined}
        onPress={() => setOpen(true)}
        style={{
          borderWidth: 1,
          borderColor: props.invalid ? theme.colorDanger : theme.colorBorder,
          borderRadius: theme.radius,
          backgroundColor: theme.colorSurface,
          paddingHorizontal: theme.spacing * 1.5,
          paddingVertical: theme.spacing * 1.25,
          opacity: props.disabled ? 0.6 : 1,
        }}
      >
        <Text style={{ fontSize: 15, color: selected ? theme.colorText : theme.colorMuted }}>{summary || ' '}</Text>
      </Pressable>
      <Modal visible={open} animationType="slide" transparent onRequestClose={close}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' }} onPress={close}>
          <Pressable
            style={{
              backgroundColor: theme.colorSurface,
              borderTopLeftRadius: theme.radius * 2,
              borderTopRightRadius: theme.radius * 2,
              maxHeight: '70%',
              paddingVertical: theme.spacing,
            }}
          >
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={fkT('select.search')}
              placeholderTextColor={theme.colorMuted}
              accessibilityLabel={fkT('select.search')}
              style={{
                marginHorizontal: theme.spacing * 2,
                marginBottom: theme.spacing,
                borderWidth: 1,
                borderColor: theme.colorBorder,
                borderRadius: theme.radius,
                paddingHorizontal: theme.spacing * 1.5,
                paddingVertical: theme.spacing,
                fontSize: 15,
                color: theme.colorText,
              }}
            />
            <FlatList
              data={filtered}
              keyExtractor={(country) => country.code}
              keyboardShouldPersistTaps="handled"
              initialNumToRender={20}
              ListEmptyComponent={<Text style={{ color: theme.colorMuted, padding: theme.spacing * 2 }}>{fkT('select.empty')}</Text>}
              renderItem={({ item }) => {
                const active = item.code === props.value
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => {
                      props.onChange(item.code)
                      close()
                    }}
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      paddingHorizontal: theme.spacing * 2,
                      paddingVertical: theme.spacing * 1.5,
                      backgroundColor: active ? `${theme.colorPrimary}22` : 'transparent',
                    }}
                  >
                    <Text style={{ fontSize: 16, color: active ? theme.colorPrimary : theme.colorText, fontWeight: active ? '600' : '400', flexShrink: 1 }}>
                      {`${item.flag} ${item.name}`}
                    </Text>
                    {props.withDial ? <Text style={{ fontSize: 16, color: theme.colorMuted }}>{`+${item.dial}`}</Text> : null}
                  </Pressable>
                )
              }}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </>
  )
}

const countryOptions = (props: NativeBrickProps): CountryOption[] => {
  const { preferred, others } = listCountries({
    locale: props.locale,
    only: props.configs.countries,
    preferred: props.configs.preferredCountries,
  })
  return [...preferred, ...others]
}

function CountryControl(props: NativeBrickProps) {
  return (
    <Field label={props.configs.label} error={props.error} required={required(props)}>
      <CountryPicker
        value={typeof props.data === 'string' ? props.data : undefined}
        countries={countryOptions(props)}
        disabled={props.disabled}
        invalid={!!props.error}
        accessibilityLabel={props.configs.label ? String(props.configs.label) : undefined}
        placeholder={props.configs.placeholder ? String(props.configs.placeholder) : fkT('country.placeholder')}
        onChange={(code) => props.onDataChange(code)}
      />
    </Field>
  )
}

const fallbackCountry = (configs: Record<string, unknown>): string => {
  const allowed = parseCountryList(configs.countries)
  const preferred = parseCountryList(configs.defaultCountry)[0]
  if (preferred && (!allowed.length || allowed.includes(preferred))) return preferred
  return allowed[0] ?? parseCountryList(configs.preferredCountries)[0] ?? 'BJ'
}

// Telephone avec indicatif : meme contrat que le composant web, valeur E.164.
function PhoneControl(props: NativeBrickProps) {
  const theme = useFkTheme()
  const [country, setCountry] = useState(() => splitPhone(props.data, fallbackCountry(props.configs)).country ?? fallbackCountry(props.configs))
  const [national, setNational] = useState(() => splitPhone(props.data, country).national)
  const emitted = useRef<unknown>(props.data)

  useEffect(() => {
    if (props.data === emitted.current) return
    const parts = splitPhone(props.data, country)
    if (parts.country) setCountry(parts.country)
    setNational(parts.national)
    emitted.current = props.data
  }, [props.data, country])

  const commit = (nextCountry: string, nextNational: string) => {
    setCountry(nextCountry)
    setNational(nextNational)
    emitted.current = toE164(nextCountry, nextNational)
    props.onDataChange(emitted.current)
  }

  const options = countryOptions(props)
  const list = options.some((option) => option.code === country)
    ? options
    : [...listCountries({ locale: props.locale, only: country }).others, ...options]

  return (
    <Field label={props.configs.label} error={props.error} required={required(props)}>
      <View style={{ flexDirection: 'row', gap: theme.spacing / 2 }}>
        <CountryPicker
          value={country}
          countries={list}
          withDial
          compact
          disabled={props.disabled}
          invalid={!!props.error}
          accessibilityLabel={fkT('phone.country')}
          onChange={(code) => commit(code, national)}
        />
        <TextInput
          value={national}
          editable={!props.disabled}
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          autoComplete="tel"
          placeholder={props.configs.placeholder ? String(props.configs.placeholder) : undefined}
          placeholderTextColor={theme.colorMuted}
          accessibilityLabel={props.configs.label ? String(props.configs.label) : fkT('phone.number')}
          onChangeText={(text) => commit(country, text)}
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

const plainPhone = textBricks.find((brick) => brick.id === 'phone')!

export const countryBrick: NativeBrick = createNativeBrick({
  type: 'input',
  id: 'country',
  render: (props) => <CountryControl {...props} />,
})

export const phoneBrick: NativeBrick = createNativeBrick({
  type: 'input',
  id: 'phone',
  render: (props) => (props.configs.countryPicker === true ? <PhoneControl {...props} /> : plainPhone.render(props)),
})
