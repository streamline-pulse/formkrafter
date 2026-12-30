import { afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';
import { eventually } from './eventually';

const tick = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));

const field = (id: string, key: string, configs: Record<string, unknown> = {}) => ({
  type: 'input',
  dataType: id === 'multi-select' ? 'array' : 'string',
  id,
  name: key,
  configs: { uid: key, key, label: key, ...configs },
});
const list = (key: string, optionsRef: string, id = 'select') =>
  field(id, key, { optionsSource: 'catalog', optionsRef });
const panel = (children: unknown[]) => ({
  type: 'panel',
  id: 'column',
  name: 'Form',
  configs: { uid: 'root', key: 'form' },
  children,
});

const LISTS: Record<string, unknown[]> = {
  country: [
    { value: 'TG', label: 'Togo' },
    { value: 'GH', label: 'Ghana' },
  ],
  'legal_form?country=TG': [
    { value: 'sarl', label: 'SARL' },
    { value: 'association', label: 'Association' },
  ],
  'legal_form?country=GH': [
    { value: 'association', label: 'Association' },
    { value: 'old', label: 'Former form', retired: true },
  ],
  'legal_form?country=': [{ value: 'association', label: 'Association' }],
};

type FormElement = HTMLElement & {
  spec?: unknown;
  data?: Record<string, unknown>;
  context?: Record<string, unknown>;
  validate(): Promise<unknown>;
};

let offline = false;
let form: FormElement;
let data: Record<string, unknown>;

beforeAll(async () => {
  const window = new Window({ url: 'http://localhost/' });
  for (const key of [
    'document', 'HTMLElement', 'Element', 'Node', 'customElements', 'CustomEvent', 'Event', 'MutationObserver',
    'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'navigator', 'location', 'CSSStyleSheet',
    'ShadowRoot', 'DocumentFragment', 'KeyboardEvent', 'MouseEvent',
  ]) {
    const value = (window as unknown as Record<string, unknown>)[key];
    if (value !== undefined) (globalThis as Record<string, unknown>)[key] = value;
  }
  (globalThis as Record<string, unknown>).window = window;

  const { services } = await import('../../core/dist/index.js');
  services.optionSourceService = {
    fetchOptions: async (ref: string) => {
      if (offline || !LISTS[ref]) throw new Error('unreachable');
      return LISTS[ref];
    },
    listCatalogs: async () => [
      { ref: 'country', label: 'Countries' },
      { ref: 'legal_form', label: 'Legal forms', filters: ['country', 'account_type'] },
      { ref: 'town', label: 'Towns', filters: ['country', 'population'] },
    ],
  };
  (await import('../dist/components/fk-form-render.js')).defineCustomElement();
  (await import('../dist/components/fk-form-builder.js')).defineCustomElement();
  // the builder registers the bricks
  document.body.appendChild(document.createElement('fk-form-builder'));
  await tick();
  document.body.innerHTML = '';
});

beforeEach(() => {
  offline = false;
});
afterEach(() => {
  document.body.innerHTML = '';
});

const open = async (spec: unknown, saved: Record<string, unknown>, context?: Record<string, unknown>) => {
  form = document.createElement('fk-form-render') as FormElement;
  form.spec = spec;
  form.data = saved;
  if (context) form.context = context;
  data = saved;
  form.addEventListener('formDataChange', (event) => {
    data = (event as CustomEvent<{ data: Record<string, unknown> }>).detail.data;
  });
  document.body.appendChild(form);
  await tick();
};
const kept = () => Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined));
const pick = async (key: string, label: string) => {
  const triggers = form.querySelectorAll('.fk-select__trigger');
  (triggers[['country', 'form'].indexOf(key)] as HTMLElement).click();
  await tick();
  const option = [...form.querySelectorAll('.fk-select__option')].find((each) => each.textContent?.trim() === label);
  (option as HTMLElement).click();
  await tick();
};

describe('a list that follows another answer', () => {
  const spec = panel([list('country', 'country'), list('form', 'legal_form?country={country}')]);

  test('loses the choice it no longer has', async () => {
    await open(spec, { country: 'TG', form: 'sarl' });
    expect(form.textContent).toContain('SARL');
    await pick('country', 'Ghana');
    expect(kept()).toEqual({ country: 'GH' });
  });

  test('keeps the choice it still has', async () => {
    await open(spec, { country: 'TG', form: 'association' });
    await pick('country', 'Ghana');
    expect(kept()).toEqual({ country: 'GH', form: 'association' });
  });

  test('keeps a saved choice the list no longer has, with its label when it is retired', async () => {
    await open(spec, { country: 'GH', form: 'old' });
    expect(form.textContent).toContain('Former form');
    await form.validate();
    expect(kept()).toEqual({ country: 'GH', form: 'old' });
  });

  test('keeps the choice while the list cannot be read', async () => {
    await open(spec, { country: 'TG', form: 'sarl' });
    (form.querySelector('.fk-select__trigger') as HTMLElement).click();
    await tick();
    offline = true;
    const ghana = [...form.querySelectorAll('.fk-select__option')].find((each) => each.textContent?.trim() === 'Ghana');
    (ghana as HTMLElement).click();
    await tick();
    expect(kept()).toEqual({ country: 'GH', form: 'sarl' });
    offline = false;
    await form.validate();
    await tick();
    expect(kept()).toEqual({ country: 'GH' });
  });

  test('follows the answers of the host', async () => {
    await open(panel([list('form', 'legal_form?country={country}')]), { form: 'sarl' }, { country: 'TG' });
    form.context = { country: 'GH' };
    await tick();
    expect(kept()).toEqual({});
  });

  test('keeps the saved answers that come with their context', async () => {
    await open(panel([list('form', 'legal_form?country={country}')]), {}, { country: 'TG' });
    form.context = { country: 'GH' };
    form.data = { form: 'sarl' };
    data = { form: 'sarl' };
    await tick();
    expect(kept()).toEqual({ form: 'sarl' });
  });

  test('is looked at row by row in a grid', async () => {
    const grid = {
      type: 'collection',
      dataType: 'array',
      id: 'data-grid',
      name: 'Grid',
      configs: { uid: 'rows', key: 'rows', label: 'Rows' },
      children: [list('country', 'country'), list('form', 'legal_form?country={country}')],
    };
    await open(panel([grid]), { rows: [{ country: 'TG', form: 'sarl' }, { country: 'TG', form: 'sarl' }] });
    await pick('country', 'Ghana');
    const rows = (data.rows as Record<string, unknown>[]).map((row) => row.form);
    expect(rows).toEqual([undefined, 'sarl']);
  });
});

describe('the builder', () => {
  type Builder = HTMLElement & Record<string, unknown>;
  let builder: Builder;
  let spec: { children: { configs: Record<string, unknown> }[] };
  const ref = () => spec.children[1].configs.optionsRef;
  const choose = async (select: Element, value: string) => {
    for (const option of select.querySelectorAll('option')) {
      (option as HTMLOptionElement).selected = option.getAttribute('value') === value;
    }
    (select as HTMLSelectElement).value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await tick();
  };
  const filter = (name: string) => builder.querySelector(`[data-filter="${name}"] select`)!;
  const optionsOf = (select: Element) =>
    [...select.querySelectorAll('option')].map((option) => option.textContent?.trim());

  beforeEach(async () => {
    builder = document.createElement('fk-form-builder') as Builder;
    builder.spec = panel([
      field('text', 'country_of_origin', { label: { en: 'Country of origin', fr: 'Pays d’origine' } }),
      list('form', ''),
    ]);
    builder.contextFields = [{ key: 'account_type', label: 'Type of account' }];
    builder.addEventListener('specChange', (event) => {
      spec = (event as CustomEvent<{ spec: typeof spec }>).detail.spec;
    });
    document.body.appendChild(builder);
    await tick();
    builder
      .querySelector('fk-form-render')!
      .dispatchEvent(new CustomEvent('brickSelect', { detail: { path: '0.1' }, bubbles: true }));
    await tick();
  });

  test('sets a filter by choosing a field, or one value', async () => {
    // the lists, then the values of one, come from the host
    const lists = await eventually(() => {
      const shown = builder.querySelector('[data-catalog]')!;
      expect(optionsOf(shown)).toEqual(['Choose a list', 'Countries', 'Legal forms', 'Towns']);
      return shown;
    });
    await choose(lists, 'legal_form');
    expect(ref()).toBe('legal_form');

    await eventually(() =>
      expect(optionsOf(filter('country'))).toEqual([
        'No filter: all the choices', 'Type of account', 'Country of origin', 'Togo', 'Ghana',
      ])
    );
    await choose(filter('country'), 'field:country_of_origin');
    expect(ref()).toBe('legal_form?country={country_of_origin}');
    await choose(filter('country'), 'value:TG');
    expect(ref()).toBe('legal_form?country=TG');
    await choose(filter('account_type'), 'field:account_type');
    expect(ref()).toBe('legal_form?country=TG&account_type={account_type}');

    // another list keeps the filters it has too
    await choose(builder.querySelector('[data-catalog]')!, 'town');
    expect(ref()).toBe('town?country=TG');
    await choose(filter('country'), '');
    expect(ref()).toBe('town');
  });
});
