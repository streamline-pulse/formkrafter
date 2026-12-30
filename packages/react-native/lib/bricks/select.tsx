import { useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  Text,
  TextInput,
} from 'react-native'
import {
  appendSearchParam,
  evalBrickCode,
  fkT,
  interpolateTemplate,
  normalizeOptions,
  parseHeaderLines,
  resolveOptionsRef,
  services,
} from '@streamline-pulse/formkrafter-core'
import type { SelectOption } from '@streamline-pulse/formkrafter-core'
import { createNativeBrick, heldList } from '../registry.js'
import type { NativeBrick, NativeBrickProps } from '../registry.js'
import { useFkTheme } from '../theme.js'
import { Field } from './field.js'

type Props = NativeBrickProps & {
  multiple?: boolean
  /** The control alone, for a brick that draws its own field around it. */
  bare?: boolean
  /** Said in place of the label of the choice, where room is short. */
  summary?: string
  accessibleLabel?: string
}

const folded = (text: string): string =>
  text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u2019/g, "'").toLowerCase()

function useOptions(props: Props, query: string, open: boolean) {
  // A choice made before shows its label without opening the list.
  const wanted = open || (Array.isArray(props.data) ? props.data.length > 0 : !!props.data)
  const source = (props.configs.optionsSource as string) ?? 'static'
  const labelKey =
    typeof props.configs.labelKey === 'string' ? props.configs.labelKey : 'label'
  const valueKey =
    typeof props.configs.valueKey === 'string' ? props.configs.valueKey : 'value'

  const [remote, setRemote] = useState<SelectOption[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string>()
  const signature = useRef<string>('')
  const failed = useRef(false)

  const searchParam =
    typeof props.configs.searchParam === 'string' ? props.configs.searchParam : ''

  let url: string | undefined
  if (source === 'remote' && typeof props.configs.optionsUrl === 'string') {
    url = interpolateTemplate(props.configs.optionsUrl, props.dataMap)
    if (searchParam) url = appendSearchParam(url, searchParam, query.trim())
  }
  const headers = parseHeaderLines(props.configs.optionsHeaders, props.dataMap)
  // A ref may follow other answers: `towns?region={region}`.
  const ref =
    typeof props.configs.optionsRef === 'string'
      ? resolveOptionsRef(props.configs.optionsRef, props.dataMap)
      : ''

  useEffect(() => {
    if (!wanted) return
    if (source !== 'remote' && source !== 'catalog') return

    const key = source === 'remote' ? `${url}|${JSON.stringify(headers ?? {})}` : ref
    if (!key || (key === signature.current && !(open && failed.current))) return

    const timer = setTimeout(async () => {
      signature.current = key
      failed.current = false
      setLoading(true)
      setError(undefined)
      try {
        const raw =
          source === 'remote'
            ? await services.dataSourceService.fetchOptions(url!, {
                ...(headers ? { headers } : {}),
                ...(props.configs.optionsPath
                  ? { path: props.configs.optionsPath as string }
                  : {}),
              })
            : await services.optionSourceService.fetchOptions(ref)
        // The answers moved on meanwhile: the list of the present ones is on its way.
        if (signature.current !== key) return
        setRemote(normalizeOptions(raw, labelKey, valueKey))
      } catch (cause) {
        if (signature.current !== key) return
        failed.current = true
        setRemote([])
        setError(cause instanceof Error ? cause.message : String(cause))
      } finally {
        if (signature.current === key) setLoading(false)
      }
    }, searchParam ? 250 : 0)

    return () => clearTimeout(timer)
  })

  let options: SelectOption[]
  switch (source) {
    case 'remote':
    case 'catalog':
      options = remote
      break
    case 'dataMap': {
      const path = props.configs.optionsPath
      options = normalizeOptions(
        typeof path === 'string' ? props.dataMap?.[path] : [],
        labelKey,
        valueKey,
      )
      break
    }
    case 'js': {
      const code = props.configs.optionsCode
      if (typeof code !== 'string' || !code) {
        options = []
        break
      }
      const result = evalBrickCode(code, props.dataMap)
      options =
        result instanceof Error ? [] : normalizeOptions(result, labelKey, valueKey)
      if (result instanceof Error) setError(result.message)
      break
    }
    default:
      options = normalizeOptions(props.configs.options, labelKey, valueKey)
  }

  // One no longer offered stays only where it was chosen before.
  const held: unknown[] = Array.isArray(props.data) ? props.data : [props.data]
  const offered = options.filter((option) => !option.retired || held.includes(option.value))

  const filtered =
    query && !(source === 'remote' && searchParam)
      ? offered.filter((option) =>
          folded(option.label).includes(folded(query)),
        )
      : offered

  // As on the web: `searchable: "auto"` shows the search box above 7 options,
  // and always when the server does the search; `true`/`false` force it.
  const setting = props.configs.searchable
  const searchable =
    setting === true || setting === 'true'
      ? true
      : setting === false || setting === 'false'
        ? false
        : (source === 'remote' && !!searchParam) || offered.length > 7

  return { options, filtered: searchable ? filtered : offered, loading, error, searchable }
}

export function SelectControl(props: Props) {
  const theme = useFkTheme()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')

  const { options, filtered, loading, error, searchable } = useOptions(props, query, open)

  const values = props.multiple
    ? Array.isArray(props.data)
      ? (props.data as string[])
      : []
    : []
  const selected = options.find((option) => option.value === props.data)
  const choice = props.multiple
    ? options
        .filter((option) => values.includes(option.value))
        .map((option) => option.label)
        .join(', ')
    : selected?.label
  const summary = props.summary ?? choice

  const close = () => {
    setOpen(false)
    setQuery('')
  }

  const control = (
    <>
      <Pressable
        disabled={props.disabled}
        accessibilityRole="button"
        accessibilityLabel={props.accessibleLabel ?? (props.configs.label ? String(props.configs.label) : undefined)}
        accessibilityValue={choice ? { text: choice } : undefined}
        onPress={() => setOpen(true)}
        style={{
          borderWidth: 1,
          borderColor: props.error ? theme.colorDanger : theme.colorBorder,
          borderRadius: theme.radius,
          backgroundColor: theme.colorSurface,
          paddingHorizontal: theme.spacing * 1.5,
          paddingVertical: theme.spacing * 1.25,
          opacity: props.disabled ? 0.6 : 1,
        }}
      >
        <Text style={{ color: summary ? theme.colorText : theme.colorMuted, fontSize: 15 }}>
          {summary ||
            (props.configs.placeholder ? String(props.configs.placeholder) : ' ')}
        </Text>
      </Pressable>

      <Modal visible={open} animationType="slide" transparent onRequestClose={close}>
        <Pressable
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' }}
          onPress={close}
        >
          <Pressable
            style={{
              backgroundColor: theme.colorSurface,
              borderTopLeftRadius: theme.radius * 2,
              borderTopRightRadius: theme.radius * 2,
              maxHeight: '70%',
              paddingVertical: theme.spacing,
            }}
          >
            {searchable ? (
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
            ) : null}
            {loading ? (
              <ActivityIndicator style={{ padding: theme.spacing * 2 }} />
            ) : (
              <FlatList
                data={filtered}
                keyExtractor={(option) => option.value}
                keyboardShouldPersistTaps="handled"
                ListEmptyComponent={
                  <Text style={{ color: theme.colorMuted, padding: theme.spacing * 2 }}>
                    {error ?? fkT('select.empty')}
                  </Text>
                }
                renderItem={({ item }) => {
                  const active = props.multiple
                    ? values.includes(item.value)
                    : item.value === props.data
                  return (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() => {
                        if (!props.multiple) {
                          props.onDataChange(item.value)
                          return close()
                        }
                        const others = heldList(props).filter((value) => value !== item.value)
                        props.onDataChange(active ? others : [...others, item.value])
                      }}
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        paddingHorizontal: theme.spacing * 2,
                        paddingVertical: theme.spacing * 1.5,
                        backgroundColor: active ? `${theme.colorPrimary}22` : 'transparent',
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 16,
                          color: active ? theme.colorPrimary : theme.colorText,
                          fontWeight: active ? '600' : '400',
                        }}
                      >
                        {item.label}
                      </Text>
                      {props.multiple && active ? (
                        <Text style={{ color: theme.colorPrimary, fontWeight: '700' }}>✓</Text>
                      ) : null}
                    </Pressable>
                  )
                }}
              />
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  )
  if (props.bare) return control
  return (
    <Field
      label={props.configs.label}
      error={props.error ?? error}
      required={props.validations?.some((v) => v.validator === 'required')}
    >
      {control}
    </Field>
  )
}

export const selectBrick: NativeBrick = createNativeBrick({
  type: 'input',
  id: 'select',
  render: (props) => <SelectControl {...props} />,
})

export const multiSelectBrick: NativeBrick = createNativeBrick({
  type: 'input',
  id: 'multi-select',
  render: (props) => <SelectControl {...props} multiple />,
})
