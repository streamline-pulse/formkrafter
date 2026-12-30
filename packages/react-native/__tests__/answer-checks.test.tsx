import { describe, expect, mock, test } from 'bun:test'

mock.module('react-native', () => ({
  View: 'View', Text: 'Text', TextInput: 'TextInput', Switch: 'Switch', Modal: 'Modal', Pressable: 'Pressable',
  FlatList: 'FlatList', ScrollView: 'ScrollView', ActivityIndicator: 'ActivityIndicator', Image: 'Image',
  Linking: { openURL: async () => true }, Platform: { OS: 'ios' },
}))
let picked: unknown[] = []
mock.module('expo-document-picker', () => ({ getDocumentAsync: async () => ({ canceled: false, assets: picked }) }))
;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

const { create, act } = await import('react-test-renderer')
const { FormRenderer } = await import('../lib/renderer/form-renderer.js')
const { registerNativeFileBrick } = await import('../lib/file.js')
const { services } = await import('@streamline-pulse/formkrafter-core')
import type { BrickSpec } from '@streamline-pulse/formkrafter-core'

type Json = Record<string, unknown>
const input = (key: string, configs: Json = {}, validations: unknown[] = [], id = 'text', dataType = 'string') => ({
  type: 'input', dataType, id, name: key, configs: { uid: key, key, label: key, ...configs }, validations,
})
const mount = (children: unknown[], props: Json = {}, configs: Json = {}) => {
  const seen: { data: Json } = { data: {} }
  const spec = { type: 'panel', id: 'column', name: 'Form', configs: { uid: 'root', key: 'form', ...configs }, children } as unknown as BrickSpec
  let renderer!: ReturnType<typeof create>
  act(() => {
    renderer = create(<FormRenderer spec={spec} locale="en" {...props} onDataChange={(data) => (seen.data = data)} />)
  })
  const fields = () => renderer.root.findAllByType('TextInput' as never)
  const texts = () => renderer.root.findAllByType('Text' as never).map((node) => String(node.props.children))
  return { renderer, seen, fields, texts }
}
const short = [{ validator: 'minLength', value: 3 }]
const SHORT = 'Must be at least 3 characters'

describe('when errors show', () => {
  test('a field that waits shows its error once it is left, in a table too', () => {
    const grid = { type: 'collection', dataType: 'array', id: 'data-grid', name: 'Items', configs: { uid: 'g', key: 'items' }, children: [input('ref', {}, short)] }
    const { fields, texts } = mount([input('a', {}, short), grid], { data: { items: [{}] } }, { validateOn: 'blur' })
    act(() => fields()[0].props.onChangeText('x'))
    act(() => fields()[1].props.onChangeText('y'))
    expect(texts()).not.toContain(SHORT)
    act(() => fields()[0].props.onBlur())
    expect(texts().filter((text) => text === SHORT)).toHaveLength(1)
    act(() => fields()[1].props.onBlur())
    expect(texts().filter((text) => text === SHORT)).toHaveLength(2)
  })
})

test('a number is typed with its decimal sign, and shows its thousands at rest', () => {
  const { fields, seen } = mount([input('n', { thousands: true }, [], 'number', 'number')], { locale: 'fr', data: { n: 1234.5 } })
  const shown = () => String(fields()[0].props.value).replace(/\s/g, ' ')
  expect(shown()).toBe('1 234,5')
  act(() => fields()[0].props.onFocus())
  expect(shown()).toBe('1234,5')
  act(() => fields()[0].props.onChangeText('98765,'))
  expect(shown()).toBe('98765,')
  act(() => fields()[0].props.onChangeText('98765,4'))
  expect(seen.data).toEqual({ n: 98765.4 })
  act(() => fields()[0].props.onBlur())
  expect(shown()).toBe('98 765,4')
})

test('a file that would be refused is not sent', async () => {
  registerNativeFileBrick()
  const sent: string[] = []
  const former = services.fileUploadService
  services.fileUploadService = {
    upload: async (file: { name: string; type: string; size: number }) => {
      sent.push(file.name)
      return { name: file.name, type: file.type, size: file.size, url: `https://files.test/${file.name}` }
    },
  } as never
  const { renderer, texts } = mount([input('docs', { multiple: true }, [{ validator: 'fileTypes', value: '.pdf' }], 'file', 'object')])
  picked = [{ name: 'a.pdf', uri: 'file:a', size: 3 }, { name: 'b.exe', uri: 'file:b', size: 3 }]
  await act(async () => renderer.root.findAllByType('Pressable' as never).at(-1)!.props.onPress())
  services.fileUploadService = former
  expect(sent).toEqual(['a.pdf'])
  expect(texts()).toContain('b.exe — This type of file is not accepted: .pdf')
})
