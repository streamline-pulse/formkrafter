import {
  convertFormioForm,
  loadJsRuntime,
  setFkLocale,
  validateFormData,
  type BrickSpec,
  type Rule,
  type Validation,
} from '@streamline-pulse/formkrafter-core'
import '@streamline-pulse/formkrafter-wc/components/fk-form-builder'
import '@streamline-pulse/formkrafter-wc/components/fk-form-render'

/** The living part of the home page: the editor, the form it produces, the checks, the Form.io converter. */

type Data = Record<string, unknown>
type Form = HTMLElement & { spec: BrickSpec; data?: Data; locale?: string; showSubmit?: boolean; submitLabel?: string }
type Editor = HTMLElement & { spec: BrickSpec; locales?: string[]; height?: string }

const lang = document.documentElement.lang === 'fr' ? 'fr' : 'en'
const say = (en: string, fr: string) => (lang === 'fr' ? fr : en)
const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
setFkLocale(lang)

const input = (
  id: string,
  key: string,
  label: string,
  { configs = {}, validations = [], dataType = 'string', rules }: { configs?: Data; validations?: Validation[]; dataType?: string; rules?: Rule[] } = {},
) => ({ type: 'input', dataType, id, name: label, configs: { key, label, ...configs }, validations, ...(rules ? { rules } : {}) }) as BrickSpec
const row = (key: string, ...children: BrickSpec[]) =>
  ({ type: 'panel', id: 'row', name: say('Row', 'Ligne'), configs: { key }, children }) as BrickSpec
const form = (name: string, ...children: BrickSpec[]) =>
  ({ type: 'panel', id: 'column', name, configs: { key: 'form' }, children }) as BrickSpec
const required = { validator: 'required' } as Validation

const transport = say('Transport', 'Transport')
const spec = form(
  say('Licence request', 'Demande d’agrément'),
  input('text', 'company', say('Company name', 'Nom de l’entreprise'), { validations: [required] }),
  row(
    'activity_row',
    input('company-registry', 'registry', say('Company number (RCCM)', 'Numéro RCCM'), {
      configs: { registryFormat: 'ohada-rccm', placeholder: 'TG-LFW-01-2024-B12-00020' },
      validations: [required],
    }),
    input('select', 'activity', say('Activity', 'Activité'), {
      configs: { optionsSource: 'static', options: say('Trade\nTransport\nBuilding', 'Commerce\nTransport\nBâtiment') },
      validations: [required],
    }),
  ),
  input('number', 'vehicles', say('Number of vehicles', 'Nombre de véhicules'), {
    dataType: 'number',
    validations: [required, { validator: 'min', value: 1 } as Validation],
    rules: [
      {
        name: 'transport',
        type: 'jsonLogic',
        logic: { '!=': [{ var: 'activity' }, transport] },
        effects: [{ property: { target: 'hidden', type: 'boolean' }, boolean: true }],
      } as unknown as Rule,
    ],
  }),
  input('email', 'email', say('Email', 'Courriel'), { validations: [required, { validator: 'email' } as Validation] }),
)

// The form, and the check the server runs again.
let current = spec
let answers: Data = { company: say('Example Transport', 'Transports Exemple'), activity: transport }

function labels(brick: BrickSpec, found: Record<string, string> = {}) {
  const { key, label } = (brick.configs ?? {}) as { key?: string; label?: string | Record<string, string> }
  if (key && label) found[key] = typeof label === 'object' ? (label[lang] ?? Object.values(label)[0]) : label
  for (const child of brick.children ?? []) labels(child, found)
  return found
}

function check() {
  const { valid, errors } = validateFormData(current, answers, lang)
  const names = labels(current)
  const verdict = document.createElement('b')
  verdict.textContent = valid ? say('Accepted', 'Accepté') : say('Refused', 'Refusé')
  let why: HTMLElement
  if (valid) {
    why = document.createElement('p')
    why.textContent = say('Every answer is correct.', 'Toutes les réponses sont correctes.')
  } else {
    why = document.createElement('ul')
    for (const [key, message] of Object.entries(errors ?? {})) {
      const item = document.createElement('li')
      item.textContent = say(`${names[key] ?? key}: ${message}`, `${names[key] ?? key} : ${message}`)
      why.append(item)
    }
  }
  byId('verdict').replaceChildren(verdict, why)
  byId('answers').textContent = JSON.stringify(answers, null, 2)
}

const shown = document.createElement('fk-form-render') as Form
Object.assign(shown, { locale: lang, spec, data: answers, showSubmit: true, submitLabel: say('Send', 'Envoyer') })
shown.addEventListener('formDataChange', (event) => {
  answers = (event as CustomEvent<{ data: Data }>).detail.data
  check()
})
byId('form').append(shown)
check()

// The editor is only drawn where it can be used.
const wide = matchMedia('(min-width: 721px)')
const draw = () => {
  if (!wide.matches || byId('editor').firstChild) return
  const editor = document.createElement('fk-form-builder') as Editor
  editor.height = '100%'
  editor.locales = [lang]
  editor.spec = current
  editor.addEventListener('specChange', (event) => {
    current = (event as CustomEvent<{ spec: BrickSpec }>).detail.spec
    shown.spec = current
    check()
  })
  byId('editor').append(editor)
}
draw()
wide.addEventListener('change', draw)

// The fields that know papers.
const papers = form(
  say('Papers', 'Papiers'),
  input('company-registry', 'registry', say('Company, RCCM', 'Entreprise, RCCM'), { configs: { registryFormat: 'ohada-rccm' } }),
  input('iban', 'iban', say('Bank account, IBAN', 'Compte bancaire, IBAN')),
  row(
    'papers_row',
    input('vehicle-plate', 'plate', say('Number plate, Benin', 'Plaque, Bénin'), { configs: { plateFormat: 'bj' } }),
    input('national-id', 'person', say('Identity, Benin NPI', 'Identité, NPI du Bénin'), { configs: { idFormat: 'bj-npi' } }),
  ),
  input('money', 'amount', say('Amount', 'Montant'), { dataType: 'object', configs: { currencies: 'XOF, EUR, USD', currency: 'XOF' } }),
)
const amount = { amount: 25000, currency: 'XOF' }
const values: Record<string, Data> = {
  right: { registry: 'TG-LFW-01-2024-B12-00020', iban: 'FR76 3000 6000 0112 3456 7890 189', plate: 'BJ 1234 RB', person: '1234567890', amount },
  wrong: { registry: 'TG-2024-20', iban: 'FR76 3000 6000 0112 3456 7890 188', plate: '12 BJ', person: '12345', amount },
}
const buttons = [...document.querySelectorAll<HTMLElement>('[data-papers]')]

async function fill(kind: string) {
  const filled = document.createElement('fk-form-render') as Form & { validate(): Promise<unknown>; componentOnReady?(): Promise<unknown> }
  Object.assign(filled, { locale: lang, spec: papers, data: structuredClone(values[kind]) })
  for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.papers === kind))
  byId('papers').replaceChildren(filled)
  await customElements.whenDefined('fk-form-render')
  await filled.componentOnReady?.()
  if (kind === 'wrong') await filled.validate()
}
for (const button of buttons) button.addEventListener('click', () => void fill(button.dataset.papers!))
void fill('right')

// The Form.io converter.
const pasted = byId<HTMLTextAreaElement>('formio')
pasted.value = JSON.stringify(
  {
    components: [
      { type: 'textfield', key: 'name', label: say('Name', 'Nom'), validate: { required: true } },
      { type: 'email', key: 'email', label: say('Email', 'Courriel') },
      { type: 'number', key: 'age', label: say('Age', 'Âge'), validate: { min: 18 } },
    ],
  },
  null,
  2,
)
async function convert() {
  await loadJsRuntime()
  let source: unknown
  try {
    source = JSON.parse(pasted.value)
  } catch {
    byId('converted').textContent = say('The JSON is not complete.', 'Le JSON n’est pas complet.')
    return
  }
  try {
    const { spec: converted, warnings } = convertFormioForm(source as Parameters<typeof convertFormioForm>[0])
    const notes = warnings.map((warning) => `// ${warning}\n`).join('')
    byId('converted').textContent = notes + JSON.stringify(converted, null, 2)
  } catch {
    byId('converted').textContent = say('This is not a Form.io form.', 'Ce n’est pas un formulaire Form.io.')
  }
}
pasted.addEventListener('input', () => void convert())
void convert()

/** Tabs that answer to the mouse and to the arrow keys. */
function tabs(name: string) {
  const all = [...document.querySelectorAll<HTMLElement>(`[role="tab"][data-${name}]`)]
  const go = (chosen: number, focus = false) => {
    all.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === chosen))
      tab.tabIndex = i === chosen ? 0 : -1
      document.querySelector<HTMLElement>(`[data-${name}-panel="${tab.dataset[name]}"]`)!.hidden = i !== chosen
    })
    if (focus) all[chosen].focus()
  }
  all.forEach((tab, i) => {
    tab.addEventListener('click', () => go(i))
    tab.addEventListener('keydown', (event) => {
      const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
      if (step) go((i + step + all.length) % all.length, true)
    })
  })
  go(0)
}
tabs('server')
tabs('install')

document.querySelector('[data-theme-toggle]')?.addEventListener('click', () => {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'
  document.documentElement.dataset.theme = theme
  try {
    localStorage.setItem('starlight-theme', theme)
  } catch {
    // Without storage, the choice holds for this page only.
  }
})
