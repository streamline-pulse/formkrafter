import { describe, expect, test, mock } from 'bun:test'

// The bricks import react-native, whose entry bun cannot parse; string
// stand-ins are enough — the contract under test is props in, callbacks
// out, not native rendering.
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

const { create, act } = await import('react-test-renderer')
const { textBricks } = await import('../lib/bricks/text.js')
const { checkboxBrick } = await import('../lib/bricks/checkbox.js')
const { radioBrick } = await import('../lib/bricks/radio.js')
const { FormEngine } = await import('../lib/engine/form-engine.js')
const { ratingBrick, yesNoBrick, consentBrick } = await import('../lib/bricks/choices.js')
const { countryBrick, phoneBrick } = await import('../lib/bricks/countries.js')
const { headingBrick, imageBrick } = await import('../lib/bricks/content.js')
import type { NativeBrickProps } from '../lib/registry.js'

const engine = new FormEngine({
  spec: { type: 'panel', id: 'column', name: 'Form', configs: { uid: 'r', key: 'f' } } as never,
})

const props = (overrides: Partial<NativeBrickProps>): NativeBrickProps => ({
  spec: { type: 'input', id: 'x', name: 'X', configs: {} } as never,
  configs: {},
  data: undefined,
  dataMap: {},
  disabled: false,
  engine,
  onDataChange: () => {},
  ...overrides,
})

describe('brick contracts', () => {
  test('the text brick round-trips value and change', () => {
    const seen: unknown[] = []
    const textBrick = textBricks.find((brick) => brick.id === 'text')!
    let renderer!: ReturnType<typeof create>
    act(() => {
      renderer = create(
        textBrick.render(
          props({
            data: 'Ada',
            configs: { label: 'Name' },
            onDataChange: (value) => seen.push(value),
          }),
        ) as React.ReactElement,
      )
    })

    const input = renderer.root.findByType('TextInput' as never)
    expect(input.props.value).toBe('Ada')
    act(() => input.props.onChangeText('Lovelace'))
    expect(seen).toEqual(['Lovelace'])
  })

  test('the number variant parses and empties to undefined', () => {
    const seen: unknown[] = []
    const numberBrick = textBricks.find((brick) => brick.id === 'number')!
    let renderer!: ReturnType<typeof create>
    act(() => {
      renderer = create(
        numberBrick.render(
          props({ onDataChange: (value) => seen.push(value) }),
        ) as React.ReactElement,
      )
    })

    const input = renderer.root.findByType('TextInput' as never)
    act(() => input.props.onChangeText('42'))
    act(() => input.props.onChangeText(''))
    expect(seen).toEqual([42, undefined])
  })

  test('the checkbox flips through the switch', () => {
    const seen: unknown[] = []
    let renderer!: ReturnType<typeof create>
    act(() => {
      renderer = create(
        checkboxBrick.render(
          props({
            data: false,
            configs: { label: 'Terms' },
            onDataChange: (value) => seen.push(value),
          }),
        ) as React.ReactElement,
      )
    })

    const control = renderer.root.findByType('Switch' as never)
    expect(control.props.value).toBe(false)
    act(() => control.props.onValueChange(true))
    expect(seen).toEqual([true])
  })

  test('the radio group selects by option value and shows the error', () => {
    const seen: unknown[] = []
    let renderer!: ReturnType<typeof create>
    act(() => {
      renderer = create(
        radioBrick.render(
          props({
            configs: { label: 'Role', options: 'Engineer\nDesigner' },
            error: 'This field is required',
            onDataChange: (value) => seen.push(value),
          }),
        ) as React.ReactElement,
      )
    })

    const radios = renderer.root
      .findAllByType('Pressable' as never)
      .filter((node) => node.props.accessibilityRole === 'radio')
    expect(radios).toHaveLength(2)
    act(() => radios[1].props.onPress())
    expect(seen).toEqual(['Designer'])

    const texts = renderer.root
      .findAllByType('Text' as never)
      .map((node) => node.props.children)
    expect(texts).toContain('This field is required')
  })

  test('the rating records the pressed star', () => {
    const seen: unknown[] = []
    let renderer!: ReturnType<typeof create>
    act(() => {
      renderer = create(ratingBrick.render(props({ configs: { label: 'Note', stars: 5 }, onDataChange: (value) => seen.push(value) })) as React.ReactElement)
    })
    const stars = renderer.root.findAllByType('Pressable' as never).filter((node) => node.props.accessibilityRole === 'radio')
    expect(stars).toHaveLength(5)
    act(() => stars[2].props.onPress())
    expect(seen).toEqual([3])
  })

  test('yes / no records a boolean', () => {
    const seen: unknown[] = []
    let renderer!: ReturnType<typeof create>
    act(() => {
      renderer = create(yesNoBrick.render(props({ configs: { label: 'Majeur ?' }, onDataChange: (value) => seen.push(value) })) as React.ReactElement)
    })
    const choices = renderer.root.findAllByType('Pressable' as never).filter((node) => node.props.accessibilityRole === 'radio')
    act(() => choices[1].props.onPress())
    act(() => choices[0].props.onPress())
    expect(seen).toEqual([false, true])
  })

  test('the consent flips through its switch and renders its links', () => {
    const seen: unknown[] = []
    let renderer!: ReturnType<typeof create>
    act(() => {
      renderer = create(
        consentBrick.render(props({ configs: { label: 'J’accepte les [CGU](https://ex.org)', content: 'Texte' }, onDataChange: (value) => seen.push(value) })) as React.ReactElement,
      )
    })
    act(() => renderer.root.findByType('Switch' as never).props.onValueChange(true))
    expect(seen).toEqual([true])
    expect(renderer.root.findAllByType('Text' as never).some((node) => node.props.accessibilityRole === 'link')).toBe(true)
  })

  test('the country picker stores the ISO code', () => {
    const seen: unknown[] = []
    let renderer!: ReturnType<typeof create>
    act(() => {
      renderer = create(countryBrick.render(props({ configs: { label: 'Pays', countries: 'BJ, TG' }, locale: 'fr', onDataChange: (value) => seen.push(value) })) as React.ReactElement)
    })
    const list = renderer.root.findByType('FlatList' as never)
    expect(list.props.data.map((country: { code: string }) => country.code)).toEqual(['BJ', 'TG'])
    const item = list.props.renderItem({ item: list.props.data[1] })
    act(() => item.props.onPress())
    expect(seen).toEqual(['TG'])
  })

  test('the phone stores the international form and follows the country', () => {
    const seen: unknown[] = []
    let renderer!: ReturnType<typeof create>
    act(() => {
      renderer = create(
        phoneBrick.render(
          props({ configs: { label: 'Tél.', countryPicker: true, defaultCountry: 'BJ', countries: '', preferredCountries: 'BJ, FR' }, onDataChange: (value) => seen.push(value) }),
        ) as React.ReactElement,
      )
    })
    const input = () => renderer.root.findAllByType('TextInput' as never).find((node) => node.props.keyboardType === 'phone-pad')!
    act(() => input().props.onChangeText('01 97 12 34 56'))
    const list = renderer.root.findByType('FlatList' as never)
    const france = list.props.data.find((country: { code: string }) => country.code === 'FR')
    act(() => list.props.renderItem({ item: france }).props.onPress())
    expect(seen).toEqual(['+2290197123456', '+33197123456'])
  })

  test('a phone without countryPicker stays a plain text input', () => {
    let renderer!: ReturnType<typeof create>
    act(() => {
      renderer = create(phoneBrick.render(props({ data: '97 12 34 56', configs: { label: 'Fixe' } })) as React.ReactElement)
    })
    expect(renderer.root.findAllByType('FlatList' as never)).toHaveLength(0)
    expect(renderer.root.findByType('TextInput' as never).props.value).toBe('97 12 34 56')
  })

  test('content bricks render without a value', () => {
    let renderer!: ReturnType<typeof create>
    act(() => {
      renderer = create(headingBrick.render(props({ configs: { label: 'Identité', level: 3 } })) as React.ReactElement)
    })
    expect(renderer.root.findAllByType('Text' as never)[0].props.accessibilityRole).toBe('header')
    act(() => {
      renderer = create(imageBrick.render(props({ configs: { src: 'javascript:alert(1)' } })) as React.ReactElement)
    })
    expect(renderer.toJSON()).toBeNull()
  })
})
