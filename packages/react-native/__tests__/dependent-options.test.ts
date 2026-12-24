import { afterAll, beforeEach, describe, expect, test } from 'bun:test'
import { services } from '@streamline-pulse/formkrafter-core'
import type { BrickSpec } from '@streamline-pulse/formkrafter-core'
import { FormEngine } from '../lib/engine/form-engine'

const list = (key: string, optionsRef: string) => ({
  type: 'input',
  dataType: 'string',
  id: 'select',
  name: key,
  configs: { uid: key, key, label: key, optionsSource: 'catalog', optionsRef },
})
const spec = {
  type: 'panel',
  id: 'column',
  name: 'Form',
  configs: { uid: 'root', key: 'form' },
  children: [
    list('country', 'country'),
    list('region', 'region?country={country}'),
    list('town', 'town?region={region}'),
  ],
} as unknown as BrickSpec

const LISTS: Record<string, string[]> = {
  'region?country=TG': ['maritime'],
  'region?country=GH': ['ashanti'],
  'town?region=maritime': ['lome'],
  'town?region=': [],
}
const former = services.optionSourceService
let offline = false

beforeEach(() => {
  offline = false
  services.optionSourceService = {
    fetchOptions: async (ref: string) => {
      if (offline || !LISTS[ref]) throw new Error('unreachable')
      return LISTS[ref]
    },
  }
})
afterAll(() => {
  services.optionSourceService = former
})

const answers = (engine: FormEngine) =>
  Object.fromEntries(Object.entries(engine.publicData()).filter(([, value]) => value !== undefined))
const saved = { country: 'TG', region: 'maritime', town: 'lome' }

describe('dependent lists', () => {
  test('a choice its list no longer has goes, and those that followed it', async () => {
    const seen: unknown[] = []
    const engine = new FormEngine({ spec, data: saved, onDataChange: (data) => seen.push(data) })
    engine.setValues({ country: 'GH' })
    await engine.settleChoices()
    expect(answers(engine)).toEqual({ country: 'GH' })
    expect(seen.length).toBeGreaterThan(1)
  })

  test('saved answers are kept, whatever the lists say', async () => {
    const engine = new FormEngine({ spec })
    engine.setData({ country: 'GH', region: 'maritime' })
    await engine.settleChoices()
    expect(answers(engine)).toEqual({ country: 'GH', region: 'maritime' })
  })

  test('a choice is kept without a network, and looked at again afterwards', async () => {
    const engine = new FormEngine({ spec, data: { country: 'TG', region: 'maritime' } })
    offline = true
    engine.setValues({ country: 'GH' })
    await engine.settleChoices()
    expect(answers(engine)).toEqual({ country: 'GH', region: 'maritime' })
    offline = false
    await engine.settleChoices()
    expect(answers(engine)).toEqual({ country: 'GH' })
  })

  test('the answers of the host count too', async () => {
    const own = { ...spec, children: spec.children!.slice(1) } as BrickSpec
    const engine = new FormEngine({ spec: own, data: { region: 'maritime' }, context: { country: 'TG' } })
    engine.setContext({ country: 'GH' })
    await Promise.resolve()
    await engine.settleChoices()
    expect(answers(engine)).toEqual({})
  })
})
