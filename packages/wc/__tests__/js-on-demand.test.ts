import { afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';
import { eventually } from './eventually';

const tick = (ms = 80) => new Promise((resolve) => setTimeout(resolve, ms));

const globals = globalThis as unknown as Record<symbol, { parse?: unknown; loading?: unknown } | undefined>;
const store = (globals[Symbol.for('formkrafter.core.jsRuntime')] ??= {});

let parser: unknown;

const HIDE = [
  {
    name: 'hide',
    type: 'javaScript',
    code: "return dataMap.mode === 'simple';",
    effects: [{ property: { target: 'hidden', type: 'boolean' }, boolean: true }],
  },
];

const spec = (rules: unknown[]) => ({
  type: 'panel',
  id: 'column',
  name: 'Form',
  configs: {},
  children: [
    { type: 'input', dataType: 'string', id: 'text', name: 'Mode', configs: { key: 'mode', label: 'Mode', defaultValue: 'simple' } },
    { type: 'input', dataType: 'string', id: 'text', name: 'Secret', configs: { key: 'secret', label: 'Secret' }, rules, validations: [{ validator: 'required' }] },
  ],
});

type RenderEl = HTMLElement & { spec?: unknown; validate: () => Promise<{ valid: boolean; errors: Record<string, string> }> };

beforeAll(async () => {
  const window = new Window({ url: 'http://localhost/' });
  for (const key of [
    'document', 'HTMLElement', 'Element', 'Node', 'customElements', 'CustomEvent', 'Event', 'MutationObserver',
    'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'navigator', 'location', 'CSSStyleSheet',
    'ShadowRoot', 'DocumentFragment',
  ]) {
    const value = (window as unknown as Record<string, unknown>)[key];
    if (value !== undefined) (globalThis as Record<string, unknown>)[key] = value;
  }
  (globalThis as Record<string, unknown>).window = window;
  // the build for servers has the parser from the start
  await import('../../core/dist/index.js');
  parser = store.parse;
  (await import('../dist/components/fk-form-render.js')).defineCustomElement();
});

beforeEach(() => {
  delete store.parse;
  delete store.loading;
});
afterEach(() => {
  document.body.innerHTML = '';
});

const shown = (el: HTMLElement) => [...el.querySelectorAll('.fk-field__label')].map((label) => label.firstChild?.textContent);

const mount = async (rules: unknown[]) => {
  const el = document.createElement('fk-form-render') as RenderEl;
  const seen = new Set<string>();
  const verdicts: boolean[] = [];
  new MutationObserver(() => shown(el).forEach((label) => label && seen.add(label))).observe(el, { childList: true, subtree: true });
  el.addEventListener('validityChange', (event) => verdicts.push((event as CustomEvent<{ valid: boolean }>).detail.valid));
  el.spec = spec(rules);
  document.body.appendChild(el);
  await tick();
  return { el, seen, verdicts };
};

describe('the parser of JavaScript', () => {
  test('is not loaded for a form that has none', async () => {
    const { el } = await mount([]);
    expect(shown(el)).toEqual(['Mode', 'Secret']);
    expect(store.parse ?? store.loading).toBeUndefined();
  });

  test('is waited for: what a rule hides never shows, and the first verdict is the right one', async () => {
    let arrives = () => {};
    store.loading = new Promise<void>((resolve) => (arrives = resolve)).then(() => void (store.parse = parser));
    const { el, seen, verdicts } = await mount(HIDE);
    expect(shown(el)).toEqual([]);
    expect(verdicts).toEqual([]);

    arrives();
    await eventually(() => expect(shown(el)).toEqual(['Mode']));
    await tick();
    expect([...seen]).toEqual(['Mode']);
    expect(verdicts).toEqual([true]);
  });

  test('is loaded when a form gains JavaScript', async () => {
    const { el } = await mount([]);
    el.spec = spec(HIDE);
    await eventually(() => expect(shown(el)).toEqual(['Mode']));
    expect(store.parse).toBeDefined();
    expect((await el.validate()).valid).toBe(true);
  });

  test('missing, it refuses the answers and says so, until it can be loaded', async () => {
    const offline = Promise.reject(new Error('offline'));
    offline.catch(() => undefined);
    store.loading = offline;
    const { el } = await mount(HIDE);
    expect(el.querySelector('.fk-field__error')?.textContent).toBe('offline');
    expect((await el.validate()).valid).toBe(false);
    delete store.loading;
    expect((await el.validate()).valid).toBe(true);
    await eventually(() => expect(el.querySelectorAll('.fk-field__error').length).toBe(0));
  });

  test('missing, a form that calculates, holds a table and looks answers up can still be typed in', async () => {
    const offline = Promise.reject(new Error('offline'));
    offline.catch(() => undefined);
    store.loading = offline;
    const code = { validator: 'custom', customValidator: "return !value || value === 'ok' || 'Not ok';" };
    const text = (key: string, more = {}) =>
      ({ type: 'input', dataType: 'string', id: 'text', name: key, configs: { key, label: key, clearWhenHidden: true }, validations: [code, { validator: 'unique' }], ...more });
    const panel = (id: string, key: string, children: unknown[], configs = {}) => ({ type: 'panel', id, name: key, configs: { key, label: key, ...configs }, children });
    const el = document.createElement('fk-form-render') as RenderEl & { data?: unknown };
    const told: { data: Record<string, unknown>; isValid: boolean; errors: Record<string, string> }[] = [];
    el.addEventListener('formDataChange', (event) => told.push((event as CustomEvent).detail));
    el.data = { first: 'a', rows: [{ cell: 'b' }] };
    el.spec = panel('column', 'form', [
      panel('stepper', 'steps', [
        panel('column', 'one', [text('first'), { type: 'collection', dataType: 'array', id: 'data-grid', name: 'rows', configs: { key: 'rows', label: 'rows' }, children: [text('cell')] }]),
        panel('column', 'two', [text('second')]),
      ]),
    ]);
    document.body.appendChild(el);
    await tick();
    expect(shown(el)).toContain('first');

    const input = el.querySelector('input') as HTMLInputElement;
    input.value = 'ok';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await tick();
    expect(told[told.length - 1]).toMatchObject({ data: { first: 'ok', rows: [{ cell: 'b' }] }, isValid: false, errors: { $schema: 'offline' } });
    expect((await el.validate()).valid).toBe(false);

    delete store.loading;
    expect((await el.validate()).errors).toEqual({ 'rows[0].cell': 'Not ok' });
    expect(told[told.length - 1]?.data).toMatchObject({ first: 'ok', rows: [{ cell: 'b' }] });
  });
});
