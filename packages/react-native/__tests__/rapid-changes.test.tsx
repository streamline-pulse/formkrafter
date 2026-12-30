import { afterEach, describe, expect, test, mock } from 'bun:test'

// Two changes handled before React renders again, or a slow answer that comes
// back after other changes: each one adds to what the form holds by then.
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
  Linking: { openURL: async () => true },
  Platform: { OS: 'ios' },
}))
const picked: { name: string }[] = []
mock.module('expo-document-picker', () => ({
  getDocumentAsync: async () => ({ canceled: false, assets: picked.splice(0) }),
}))

;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

const { create, act } = await import('react-test-renderer')
const { services } = await import('@streamline-pulse/formkrafter-core')
const { FormRenderer } = await import('../lib/renderer/form-renderer.js')
const { registerNativeFileBrick } = await import('../lib/file.js')
registerNativeFileBrick()

type Renderer = ReturnType<typeof create>
type Node = Renderer['root']

const input = (id: string, dataType: string, key: string, configs: Record<string, unknown> = {}) => ({
  type: 'input',
  dataType,
  id,
  name: key,
  configs: { uid: `u-${key}`, key, label: key, ...configs },
})

const grid = (key: string, children: unknown[]) => ({
  type: 'collection',
  dataType: 'array',
  id: 'data-grid',
  name: key,
  configs: { uid: `u-${key}`, key, label: key },
  children,
})

let renderer: Renderer
let last: Record<string, unknown> | undefined

const mount = (children: unknown[], data?: Record<string, unknown>) => {
  last = undefined
  act(() => {
    renderer = create(
      <FormRenderer
        spec={{ type: 'panel', id: 'column', name: 'Form', configs: { uid: 'root', key: 'form' }, children } as never}
        data={data}
        onDataChange={(next) => {
          last = next
        }}
      />,
    )
  })
}

afterEach(() => {
  act(() => renderer.unmount())
})

const inputs = () => renderer.root.findAllByType('TextInput' as never)
const buttons = () => renderer.root.findAllByType('Pressable' as never)
const textOf = (node: Node): string =>
  node.children.map((child) => (typeof child === 'string' ? child : textOf(child))).join('')
const button = (label: string, at = 0) =>
  buttons().filter((node) => node.props.accessibilityLabel === label || textOf(node) === label)[at]
const type = (node: Node, text: string) => node.props.onChangeText(text)
const press = (node: Node) => void node.props.onPress()
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 5)))

describe('two changes before a render', () => {
  test('two cells of a grid row', () => {
    mount([grid('people', [input('text', 'string', 'name'), input('text', 'string', 'role')])], { people: [{}] })
    const [name, role] = inputs()
    act(() => {
      type(name, 'Ada')
      type(role, 'CTO')
    })
    expect(last).toEqual({ people: [{ name: 'Ada', role: 'CTO' }] })
    expect(inputs().map((node) => node.props.value)).toEqual(['Ada', 'CTO'])
  })

  test('a grid row removed or moved takes along what is typed in it', () => {
    mount([grid('people', [input('text', 'string', 'name'), input('text', 'string', 'role')])], {
      people: [{ name: 'Ada' }, { name: 'Grace' }, { name: 'Alan' }],
    })
    const cells = inputs()
    const [removeFirst] = buttons().filter((node) => textOf(node) === '✕')
    const upLast = buttons().filter((node) => textOf(node) === '↑')[2]
    act(() => {
      press(removeFirst)
      type(cells[3], 'Admiral')
      type(cells[1], 'nobody')
      press(upLast)
      type(cells[5], 'Fellow')
    })
    expect(last).toEqual({
      people: [
        { name: 'Alan', role: 'Fellow' },
        { name: 'Grace', role: 'Admiral' },
      ],
    })
    act(() => type(inputs()[0], 'Alan T.'))
    expect((last?.people as unknown[])[0]).toEqual({ name: 'Alan T.', role: 'Fellow' })
  })

  test('the parts of an address, in a form and in a grid row', () => {
    mount([input('address', 'object', 'place'), grid('sites', [input('address', 'object', 'spot')])], { sites: [{}] })
    const fields = inputs()
    act(() => {
      type(fields[0], 'one')
      type(fields[1], 'two')
      type(fields[4], 'three')
      type(fields[5], 'four')
    })
    expect(Object.values(last?.place as object)).toEqual(['one', 'two'])
    expect(Object.values((last?.sites as { spot: object }[])[0].spot)).toEqual(['three', 'four'])
  })

  test('both ends of a period', () => {
    mount([input('date-range', 'object', 'period')])
    for (const end of buttons().filter((node) => String(node.props.accessibilityLabel).startsWith('period, '))) {
      act(() => end.props.onPress())
    }
    // Both calendars are open on this month.
    const days = buttons().filter((node) => node.props.testID)
    const [from] = days.filter((node) => node.props.testID.endsWith('-05'))
    const to = days.filter((node) => node.props.testID.endsWith('-09'))[1]
    const chosen = { from: from.props.testID, to: to.props.testID }
    act(() => {
      from.props.onPress()
      to.props.onPress()
    })
    expect(last?.period).toEqual(chosen)
  })

  test('boxes, tags and several choices', () => {
    const options = { options: 'a\nb\nc' }
    mount(
      [input('select-boxes', 'array', 'boxes', options), input('tags', 'array', 'labels'), input('multi-select', 'array', 'choices', options)],
      { labels: ['one', 'two', 'three'] },
    )
    const boxes = buttons().filter((node) => node.props.accessibilityRole === 'checkbox')
    const [one, two] = [button('Remove one'), button('Remove two')]
    const list = renderer.root.findByType('FlatList' as never)
    const rows = (list.props.data as unknown[]).map((item) => list.props.renderItem({ item }))
    act(() => {
      press(boxes[0])
      press(boxes[2])
      press(one)
      press(two)
      rows[0].props.onPress()
      rows[1].props.onPress()
    })
    expect(last).toEqual({ boxes: ['a', 'c'], labels: ['three'], choices: ['a', 'b'] })
  })

  test('two corrections of a document reading', () => {
    mount([input('document', 'object', 'paper', { fields: 'number|Number\nname|Name' })], {
      paper: { name: 'id.pdf', fields: { number: 'A1', name: 'X' } },
    })
    const [number, name] = inputs()
    act(() => {
      type(number, 'A2')
      type(name, 'Y')
    })
    expect((last?.paper as { fields: object }).fields).toEqual({ number: 'A2', name: 'Y' })
  })
})

describe('a slow answer', () => {
  test('a document read in a grid row keeps what was typed meanwhile, in its own row', async () => {
    const before = [services.filePickerService, services.documentReaderService]
    let answer!: (reading: unknown) => void
    services.filePickerService = { pick: async () => ({ name: 'id.pdf', type: '', size: 1 }) } as never
    services.documentReaderService = { read: () => new Promise((resolve) => (answer = resolve)) } as never
    try {
      mount([grid('people', [input('text', 'string', 'name'), input('document', 'object', 'paper')])], {
        people: [{ name: 'Ada' }, { name: 'Grace' }],
      })
      const second = renderer.root.findAll((node) => (node.type as unknown) === 'View' && node.props.style?.borderRadius && textOf(node).startsWith('#2'))[0]
      const choose = second.findAllByType('Pressable' as never).find((node) => textOf(node) === 'Choose a document…')!
      act(() => press(choose))
      await settle()
      act(() => type(inputs()[1], 'Grace H.'))
      act(() => press(button('✕')))
      answer({ text: 'read' })
      await settle()
      expect(last?.people).toEqual([
        { name: 'Grace H.', paper: expect.objectContaining({ name: 'id.pdf', text: 'read' }) },
      ])
    } finally {
      ;[services.filePickerService, services.documentReaderService] = before as never
    }
  })

  test('a file removed while another is sent stays removed', async () => {
    const before = services.fileUploadService
    let arrive!: (file: unknown) => void
    services.fileUploadService = { upload: () => new Promise((resolve) => (arrive = resolve)) } as never
    try {
      mount([input('file', 'array', 'docs', { multiple: true })], { docs: [{ name: 'a.pdf', url: 'a' }] })
      picked.push({ name: 'b.pdf' })
      const choose = buttons().at(-1)!
      act(() => press(choose))
      await settle()
      act(() => press(buttons()[0]))
      expect(last?.docs).toEqual([])
      arrive({ name: 'b.pdf', url: 'b' })
      await settle()
      expect(last?.docs).toEqual([{ name: 'b.pdf', url: 'b' }])
    } finally {
      services.fileUploadService = before
    }
  })
})

describe('a number and its unit', () => {
  const amount = () => inputs()[0]
  const money = () => input('money', 'object', 'price', { currencies: 'XOF, EUR, USD', currency: 'XOF' })
  const measure = () => input('measure', 'object', 'size', { family: 'length', units: 'm, km, cm', unit: 'm' })

  test('the currency typed before the amount is stored, then changed twice', () => {
    mount([money()])
    for (const text of ['', 'E', 'EU', 'EUR']) act(() => type(inputs()[1], text))
    expect(inputs()[1].props.value).toBe('EUR')
    act(() => type(amount(), '12'))
    expect(last?.price).toEqual({ amount: 12, currency: 'EUR' })
    act(() => type(inputs()[1], 'USD'))
    act(() => type(inputs()[1], 'xof'))
    expect(last?.price).toEqual({ amount: 12, currency: 'XOF' })
  })

  test('the currency chosen after the amount is stored, and stays when the amount is cleared', () => {
    mount([money()])
    act(() => type(amount(), '12'))
    expect(last?.price).toEqual({ amount: 12, currency: 'XOF' })
    act(() => type(inputs()[1], 'EUR'))
    act(() => type(amount(), ''))
    expect(last?.price).toBeUndefined()
    expect(inputs()[1].props.value).toBe('EUR')
    act(() => type(amount(), '7'))
    expect(last?.price).toEqual({ amount: 7, currency: 'EUR' })
  })

  test('the same for the unit of a measure', () => {
    mount([measure()])
    act(() => press(button('cm')))
    act(() => press(button('km')))
    act(() => type(amount(), '3'))
    expect(last?.size).toMatchObject({ value: 3, unit: 'km' })
    act(() => press(button('cm')))
    act(() => type(amount(), ''))
    act(() => type(amount(), '4'))
    expect(last?.size).toMatchObject({ value: 4, unit: 'cm' })
  })

  test('the number and the unit changed before a render are both kept', () => {
    mount([money(), measure()], { price: { amount: 1, currency: 'XOF' }, size: { value: 1, unit: 'm', base: 1 } })
    const [price, currency, size] = inputs()
    const km = button('km')
    act(() => {
      type(price, '12')
      type(currency, 'EUR')
      type(size, '3')
      press(km)
    })
    expect(last?.price).toEqual({ amount: 12, currency: 'EUR' })
    expect(last?.size).toMatchObject({ value: 3, unit: 'km' })
  })
})
