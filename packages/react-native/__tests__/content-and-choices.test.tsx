import { beforeEach, describe, expect, mock, test } from 'bun:test'

const opened: string[] = []
mock.module('react-native', () => ({
  View: 'View',
  Text: 'Text',
  TextInput: 'TextInput',
  Switch: 'Switch',
  Modal: 'Modal',
  Pressable: 'Pressable',
  FlatList: 'FlatList',
  ScrollView: 'ScrollView',
  ActivityIndicator: 'ActivityIndicator',
  Image: 'Image',
  Linking: { openURL: async (url: string) => opened.push(url) },
  Platform: { OS: 'ios' },
}))
;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

const { create, act } = await import('react-test-renderer')
const { registerDefaultNativeBricks } = await import('../lib/bricks/defaults.js')
const { getNativeBrick } = await import('../lib/registry.js')
const { FormEngine } = await import('../lib/engine/form-engine.js')
import type { NativeBrickProps } from '../lib/registry.js'

registerDefaultNativeBricks()

type Node = ReturnType<typeof create>['root']
type Configs = Record<string, unknown>

const engine = new FormEngine({ spec: { type: 'panel', id: 'column', name: 'Form', configs: {} } as never })

let last: unknown

/** The brick in a host that hands back what it was told, as a form does. */
const mount = (type: string, id: string, configs: Configs, extra: Partial<NativeBrickProps> = {}) => {
  last = extra.data
  let renderer!: ReturnType<typeof create>
  const element = (data: unknown): React.ReactElement =>
    getNativeBrick(type, id)!.render({
      spec: { type, id, name: id, configs } as never,
      configs,
      dataMap: {},
      disabled: false,
      engine,
      ...extra,
      data,
      onDataChange: (value) => {
        last = value
        act(() => renderer.update(element(value)))
      },
    }) as React.ReactElement
  act(() => {
    renderer = create(element(extra.data))
  })
  return { root: renderer.root, load: (data: unknown) => act(() => renderer.update(element(data))) }
}

const all = (root: Node, type: string, role?: string) =>
  root.findAllByType(type as never).filter((node) => !role || node.props.accessibilityRole === role)
const textOf = (node: unknown): string =>
  typeof node === 'string' ? node : ((node as Node).children ?? []).map(textOf).join('')
const texts = (root: Node) => all(root, 'Text').map(textOf)
const choose = (root: Node, value: string) => {
  const list = root.findByType('FlatList' as never)
  const item = list.props.data.find((option: { value: string }) => option.value === value)
  act(() => list.props.renderItem({ item }).props.onPress())
}

beforeEach(() => {
  opened.length = 0
})

describe('content', () => {
  test('a heading is one for a screen reader, with its subtitle', () => {
    const { root } = mount('output', 'heading', { label: 'Identity', level: 3, description: 'As on your card' })
    expect(all(root, 'Text', 'header').map(textOf)).toEqual(['Identity'])
    expect(texts(root)).toContain('As on your card')
  })

  test('a notice says its kind, and has no line on its side', () => {
    const plain = mount('output', 'alert', { content: '**Now**', variant: 'warning' })
    expect(texts(plain.root)).toContain('Warning')
    const titled = mount('output', 'alert', { label: 'Documents', content: 'x', variant: 'toString' })
    expect(all(titled.root, 'Text').some((node) => node.props.accessibilityLabel === 'Information Documents')).toBe(true)
    for (const view of all(titled.root, 'View')) expect(view.props.style?.borderLeftWidth).toBeUndefined()
  })

  test('an image takes safe addresses, and a decorative one is not read', () => {
    for (const src of ['javascript:alert(1)', '/logo.png', '']) {
      expect(all(mount('output', 'image', { src }).root, 'Image')).toHaveLength(0)
    }
    const src = 'https://example.org/plan.png'
    const [plan] = all(mount('output', 'image', { src, alt: 'The plan' }).root, 'Image')
    expect(plan.props).toMatchObject({ accessible: true, accessibilityLabel: 'The plan' })
    const [ornament] = all(mount('output', 'image', { src, alt: 'x', decorative: true }).root, 'Image')
    expect(ornament.props.accessible).toBe(false)
    expect(ornament.props.accessibilityLabel).toBeUndefined()
  })

  test('Markdown is read only where it is asked for', () => {
    const content = 'See **the** [guide](https://example.org) or [here](/a)'
    expect(texts(mount('output', 'content', { content }).root)).toEqual([content])
    const { root } = mount('output', 'content', { content, format: 'markdown' })
    expect(texts(root)[0]).toBe('See the guide or here')
    const links = all(root, 'Text', 'link')
    expect(links.map(textOf)).toEqual(['guide'])
    act(() => links[0].props.onPress())
    expect(opened).toEqual(['https://example.org'])
  })
})

describe('choices', () => {
  test('a rating is given, then cleared when it is optional', () => {
    const { root } = mount('input', 'rating', { label: 'Service', stars: 4 })
    expect(all(root, 'Pressable', 'radio')).toHaveLength(4)
    act(() => all(root, 'Pressable', 'radio')[2].props.onPress())
    expect(last).toBe(3)
    expect(all(root, 'Pressable', 'radio').map((star) => star.props.accessibilityState.checked)).toEqual([false, false, true, false])
    act(() => all(root, 'Pressable', 'button')[0].props.onPress())
    expect(last).toBeUndefined()
    const kept = mount('input', 'rating', { stars: 4 }, { data: 2, validations: [{ validator: 'required' }] })
    expect(all(kept.root, 'Pressable', 'button')).toHaveLength(0)
  })

  test('yes and no are both answers', () => {
    const { root } = mount('input', 'yes-no', { label: 'Adult?', noLabel: 'Not yet' })
    const [yes, no] = all(root, 'Pressable', 'radio')
    expect([yes, no].map(textOf)).toEqual(['Yes', 'Not yet'])
    act(() => no.props.onPress())
    expect(last).toBe(false)
    act(() => yes.props.onPress())
    expect(last).toBe(true)
  })

  test('a consent reads its label without the marks', () => {
    const configs = { label: 'I accept the [terms](https://example.org)', content: 'The *text*' }
    const { root } = mount('input', 'consent', configs, { validations: [{ validator: 'required' }] })
    const box = root.findByType('Switch' as never)
    expect(box.props.accessibilityLabel).toBe('I accept the terms (required)')
    act(() => box.props.onValueChange(true))
    expect(last).toBe(true)
    expect(all(root, 'Text', 'link')).toHaveLength(1)
  })
})

describe('countries', () => {
  test('a country is its code, chosen by its name', () => {
    const { root } = mount('input', 'country', { label: 'Pays', countries: 'BJ, TG' }, { locale: 'fr' })
    expect(root.findByType('FlatList' as never).props.data.map((option: { label: string }) => option.label)).toEqual(['Bénin', 'Togo'])
    choose(root, 'TG')
    expect(last).toBe('TG')
    expect(texts(root)).toContain('Togo')
  })

  test('the search ignores accents', () => {
    const { root } = mount('input', 'country', { label: 'Pays' }, { locale: 'fr' })
    act(() => all(root, 'Pressable', 'button')[0].props.onPress())
    act(() => root.findByType('TextInput' as never).props.onChangeText('benin'))
    expect(root.findByType('FlatList' as never).props.data.map((option: { value: string }) => option.value)).toEqual(['BJ'])
  })

  const number = (root: Node) => all(root, 'TextInput').find((node) => node.props.keyboardType === 'phone-pad')!

  test('a phone is an international number that follows its country', () => {
    const { root, load } = mount('input', 'phone', { label: 'Phone', countryPicker: true, defaultCountry: 'BJ' })
    act(() => number(root).props.onChangeText('01 97 12 34 56'))
    expect(last).toBe('+2290197123456')
    act(() => number(root).props.onChangeText('06 12 34 56 78'))
    choose(root, 'FR')
    expect(last).toBe('+33612345678')
    act(() => number(root).props.onChangeText('+228 90 12 34 56'))
    act(() => number(root).props.onBlur())
    expect(last).toBe('+22890123456')
    expect(texts(root)).toContain('TG +228')
    expect(number(root).props.value.replace(/\s/g, '')).toBe('90123456')
    act(() => number(root).props.onChangeText(''))
    expect(last).toBeUndefined()
    load('+33612345678')
    expect(texts(root)).toContain('FR +33')
  })

  test('a phone from before stays the text it was', () => {
    const { root } = mount('input', 'phone', { label: 'Phone' }, { data: '97 12 34 56' })
    expect(all(root, 'FlatList')).toHaveLength(0)
    expect(number(root).props.value).toBe('97 12 34 56')
  })
})
