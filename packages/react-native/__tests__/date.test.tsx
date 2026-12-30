import { afterAll, beforeAll, describe, expect, mock, setSystemTime, test } from 'bun:test'

const Platform = { OS: 'ios' }
mock.module('react-native', () => ({
  View: 'View', Text: 'Text', TextInput: 'TextInput', Switch: 'Switch', Modal: 'Modal', Pressable: 'Pressable',
  FlatList: 'FlatList', ScrollView: 'ScrollView', ActivityIndicator: 'ActivityIndicator', Image: 'Image',
  Linking: { openURL: async () => true }, Platform,
}))
mock.module('@react-native-community/datetimepicker', () => ({ default: 'DateTimePicker' }))
;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

const { create, act } = await import('react-test-renderer')
const { dateBricks } = await import('../lib/date.js')
const { dateRangeBrick } = await import('../lib/bricks/time.js')
const { FormEngine } = await import('../lib/engine/form-engine.js')
import type { NativeBrick, NativeBrickProps } from '../lib/registry.js'

type Renderer = ReturnType<typeof create>

const [dateBrick, timeBrick, datetimeBrick] = dateBricks
const show = (brick: NativeBrick, overrides: Partial<NativeBrickProps>): Renderer => {
  let renderer!: Renderer
  const props = {
    spec: { type: 'input', id: 'x', name: 'X', configs: {} },
    configs: { label: 'Visit' }, data: undefined, dataMap: {}, disabled: false,
    engine: new FormEngine({ spec: { type: 'panel', id: 'column', name: 'Form' } as never }),
    onDataChange: () => {},
    ...overrides,
  } as NativeBrickProps
  act(() => { renderer = create(brick.render(props) as React.ReactElement) })
  return renderer
}
const pressables = (r: Renderer) => r.root.findAllByType('Pressable' as never)
const press = (node: { props: { onPress: () => void } }) => act(() => node.props.onPress())
const day = (r: Renderer, id: string) => pressables(r).find((node) => node.props.testID === id)!
const texts = (r: Renderer) => r.root.findAllByType('Text' as never).map((node) => [node.props.children].flat().join(''))

beforeAll(() => setSystemTime(new Date('2026-12-21T10:00:00Z')))
afterAll(() => setSystemTime())

describe('the calendar of a date', () => {
  test('greys out what the checks refuse, says why, and keeps the rest', () => {
    const seen: unknown[] = []
    const renderer = show(dateBrick, {
      locale: 'fr',
      validations: [
        { validator: 'earliest', value: { base: 'today' } },
        { validator: 'closedWeekdays', value: [6, 7] },
      ],
      onDataChange: (value) => seen.push(value),
    })
    press(pressables(renderer)[0] as never)
    expect(day(renderer, '2026-12-20').props.accessibilityState.disabled).toBe(true)
    expect(day(renderer, '2026-12-26').props.accessibilityState.disabled).toBe(true)
    expect(day(renderer, '2026-12-22').props.accessibilityState.disabled).toBe(false)

    press(day(renderer, '2026-12-26') as never)
    expect(seen).toEqual([])
    expect(texts(renderer)).toContain('Ce jour de la semaine n’est pas disponible')

    press(day(renderer, '2026-12-22') as never)
    expect(seen).toEqual(['2026-12-22'])
    expect(renderer.root.findByType('Modal' as never).props.visible).toBe(false)
  })

  test('a year is a tap away', () => {
    const renderer = show(dateBrick, { data: '2020-02-29', locale: 'fr' })
    expect(texts(renderer)).toContain('29/02/2020')
    press(pressables(renderer)[0] as never)
    press(pressables(renderer).find((node) => node.props.accessibilityState?.expanded === false) as never)
    // The sheet around the years is pressable too: the year itself comes last.
    press(pressables(renderer).findLast((node) => node.findAllByType('Text' as never).some((t) => t.props.children === 1990)) as never)
    expect(day(renderer, '1990-02-28')).toBeDefined()
  })
})

test('a date and time asks for the hour, and closing it leaves the day', () => {
  const seen: unknown[] = []
  Platform.OS = 'android'
  const renderer = show(datetimeBrick, { onDataChange: (value) => seen.push(value) })
  const pickDay = () => {
    press(pressables(renderer)[0] as never)
    press(day(renderer, '2026-12-24') as never)
  }
  pickDay()
  const picker = () => renderer.root.findByType('DateTimePicker' as never)
  act(() => picker().props.onChange({ type: 'dismissed' }))
  expect(seen).toEqual(['2026-12-24'])
  pickDay()
  act(() => picker().props.onChange({ type: 'set' }, new Date(2026, 11, 1, 9, 5)))
  expect(seen).toEqual(['2026-12-24', '2026-12-24T09:05'])
  Platform.OS = 'ios'
})

test('the iOS wheel gives the hour it shows, turned or not', () => {
  const seen: unknown[] = []
  const renderer = show(timeBrick, { data: '08:30', onDataChange: (value) => seen.push(value) })
  press(pressables(renderer)[0] as never)
  press(pressables(renderer).at(-1) as never)
  expect(seen).toEqual(['08:30'])
})

test('the end of a period never comes before its start', () => {
  const seen: unknown[] = []
  const renderer = show(dateRangeBrick, { data: { from: '2026-12-24' }, onDataChange: (value) => seen.push(value) })
  const [, end] = pressables(renderer).filter((node) => String(node.props.accessibilityLabel).startsWith('Visit, '))
  press(end as never)
  expect(day(renderer, '2026-12-23').props.accessibilityState.disabled).toBe(true)
  press(day(renderer, '2026-12-28') as never)
  expect(seen).toEqual([{ from: '2026-12-24', to: '2026-12-28' }])
})
