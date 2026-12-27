import { useRef, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { ChoiceKeeper, fkT, iterateSchemaBricks, rowScope, validateBrickSpecDataDetailed } from '@streamline-pulse/formkrafter-core'
import type { BrickSpec } from '@streamline-pulse/formkrafter-core'
import { createNativeBrick, heldList } from '../registry.js'
import type { NativeBrick, NativeBrickProps } from '../registry.js'
import { renderBrick } from '../renderer/render-brick.js'
import { useFkTheme } from '../theme.js'
import { Field } from './field.js'

type Row = Record<string, unknown>

function DataGridControl(props: NativeBrickProps) {
  const theme = useFkTheme()
  const [touched, setTouched] = useState<Record<number, Record<string, boolean>>>({})
  const rowIds = useRef<{ list: number[]; next: number }>({ list: [], next: 0 })
  const rowSpecCache = useRef<{ source: BrickSpec; rowSpec: BrickSpec }>(undefined)

  const rows: Row[] = Array.isArray(props.data) ? (props.data as Row[]) : []
  const children = props.spec.children ?? []

  // A row keeps its id wherever it goes: what is typed in it before the next render, or a file or
  // a reading that comes back later, reaches that row, or nothing once it is removed.
  const idsFor = (count: number): number[] => {
    const ids = rowIds.current
    while (ids.list.length < count) ids.list.push(ids.next++)
    ids.list.length = count
    return ids.list
  }
  const heldRows = () => {
    const held = heldList<Row>(props)
    return { held, ids: idsFor(held.length) }
  }
  const ids = [...idsFor(rows.length)]

  const rowSpec = (): BrickSpec => {
    if (rowSpecCache.current?.source !== props.spec) {
      rowSpecCache.current = {
        source: props.spec,
        rowSpec: {
          type: 'panel',
          id: 'grid-row',
          name: 'Row',
          configs: { key: 'row' },
          children,
        } as BrickSpec,
      }
    }
    return rowSpecCache.current.rowSpec
  }

  const scopeOf = (row: Row): Row => rowScope(props.spec, props.dataMap, row)

  const checked = props.checked === true || props.engine.isChecked(props.spec.configs?.key)

  /** The errors only the form can see: an answer given twice, or already taken. */
  const fromForm = (index: number): Record<string, string> => {
    const prefix = `${props.spec.configs?.key}[${index}].`
    return Object.fromEntries(
      Object.entries(props.errors ?? {})
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, message]) => [key.slice(prefix.length), message]),
    )
  }

  const rowErrors = (row: Row, id: number, index: number): Record<string, string> => {
    const present = Object.fromEntries(
      Object.entries(row).filter(
        ([, value]) => value !== '' && value !== null && value !== undefined,
      ),
    )
    const all = {
      ...fromForm(index),
      ...validateBrickSpecDataDetailed(rowSpec(), present, props.locale, scopeOf(present)).errors,
    }
    if (checked) return all
    const rowTouched = touched[id] ?? {}
    return Object.fromEntries(
      Object.entries(all).filter(([key]) => rowTouched[key] || key.includes('[')),
    )
  }

  const touchCells = (id: number, keys: string[]) =>
    setTouched((current) => ({
      ...current,
      [id]: { ...(current[id] ?? {}), ...Object.fromEntries(keys.map((key) => [key, true])) },
    }))

  const patchRow = (id: number, patch: Row, shows = true) => {
    const { held, ids: at } = heldRows()
    const index = at.indexOf(id)
    if (index < 0) return
    if (shows) touchCells(id, Object.keys(patch))
    const before = held[index]
    const after = { ...before, ...patch }
    props.onDataChange(held.map((row, i) => (i === index ? after : row)))
    keeper.changed(scopeOf(before), scopeOf(after), String(id))
  }

  // Lives as long as the grid, and works on what the latest render was given.
  const form = {
    bricks: () => iterateSchemaBricks(rowSpec()),
    scope: (id: string) => {
      const row = readRow(Number(id))()
      return row && scopeOf(row)
    },
    write: (patch: Row, id: string) => patchRow(Number(id), patch),
  }
  const latest = useRef(form)
  latest.current = form
  const [keeper] = useState(
    () =>
      new ChoiceKeeper({
        bricks: () => latest.current.bricks(),
        scope: (id) => latest.current.scope(id),
        write: (patch, id) => latest.current.write(patch, id),
      }),
  )

  const moveRow = (id: number, delta: number) => {
    const { held, ids: at } = heldRows()
    const index = at.indexOf(id)
    const target = index + delta
    if (index < 0 || target < 0 || target >= held.length) return
    const next = [...held]
    const [moved] = next.splice(index, 1)
    next.splice(target, 0, moved)
    at.splice(target, 0, ...at.splice(index, 1))
    props.onDataChange(next)
  }

  const removeRow = (id: number) => {
    const { held, ids: at } = heldRows()
    const index = at.indexOf(id)
    if (index < 0) return
    at.splice(index, 1)
    props.onDataChange(held.filter((_, i) => i !== index))
  }

  const readRow = (id: number) => () => {
    const { held, ids: at } = heldRows()
    return held[at.indexOf(id)]
  }

  const tool = (label: string, accessibility: string, onPress: () => void, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibility}
      disabled={disabled || props.disabled}
      onPress={onPress}
      style={{ padding: theme.spacing / 2, opacity: disabled ? 0.3 : 1 }}
    >
      <Text style={{ color: theme.colorMuted, fontSize: 14 }}>{label}</Text>
    </Pressable>
  )

  return (
    <Field label={props.configs.label} error={props.error}
      required={props.validations?.some((v) => v.validator === 'required')}>
      <View style={{ gap: theme.spacing }}>
        {rows.length === 0 ? (
          <Text style={{ color: theme.colorMuted, fontSize: 14 }}>
            {fkT('grid.empty')}
          </Text>
        ) : null}

        {rows.map((row, index) => {
          const id = ids[index]
          const errors = rowErrors(row, id, index)
          return (
            <View
              key={id}
              style={{
                borderWidth: 1,
                borderColor: theme.colorBorder,
                borderRadius: theme.radius,
                padding: theme.spacing * 1.5,
                gap: theme.spacing,
              }}
            >
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: '700', color: theme.colorMuted }}>
                  #{index + 1}
                </Text>
                <View style={{ flexDirection: 'row', gap: theme.spacing / 2 }}>
                  {tool('↑', fkT('grid.moveUp'), () => moveRow(id, -1), index === 0)}
                  {tool('↓', fkT('grid.moveDown'), () => moveRow(id, 1), index === rows.length - 1)}
                  {tool('✕', fkT('grid.removeRow'), () => removeRow(id))}
                </View>
              </View>

              {children.map((child) => (
                <View key={child.configs?.uid ?? child.configs?.key}>
                  {renderBrick({
                    spec: child,
                    scope: scopeOf(row),
                    readScope: readRow(id),
                    errors,
                    locale: props.locale,
                    engine: props.engine,
                    disabled: props.disabled,
                    checked,
                    onValue: (patch, shows) => patchRow(id, patch, shows),
                    onLeave: (left, shows) => {
                      if (shows) touchCells(id, [left])
                      props.engine.leave()
                    },
                    missingColor: theme.colorDanger,
                  })}
                </View>
              ))}
            </View>
          )
        })}

        <Pressable
          accessibilityRole="button"
          disabled={props.disabled}
          onPress={() => props.onDataChange([...heldList<Row>(props), {}])}
          style={{
            alignSelf: 'flex-start',
            paddingHorizontal: theme.spacing * 1.5,
            paddingVertical: theme.spacing,
            borderRadius: theme.radius,
            borderWidth: 1,
            borderStyle: 'dashed',
            borderColor: theme.colorPrimary,
          }}
        >
          <Text style={{ color: theme.colorPrimary, fontWeight: '600' }}>
            {fkT('grid.addRow')}
          </Text>
        </Pressable>
      </View>
    </Field>
  )
}

export const dataGridBrick: NativeBrick = createNativeBrick({
  type: 'collection',
  id: 'data-grid',
  render: (props) => <DataGridControl {...props} />,
})
