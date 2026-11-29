import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';

const tick = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));

type Store = { parse?: unknown; loading?: unknown; syncTried?: boolean };
const STORE_KEY = Symbol.for('formkrafter.core.jsRuntime');
const globals = globalThis as unknown as Record<symbol, Store | undefined>;
const store = (globals[STORE_KEY] ??= {});
let saved: Store;

// "secret" is hidden by a JavaScript rule as soon as "mode" is "simple".
const spec = () => ({
  type: 'panel',
  id: 'column',
  name: 'Form',
  configs: { uid: 'root', key: 'form' },
  children: [
    {
      type: 'input',
      dataType: 'string',
      id: 'text',
      name: 'Mode',
      configs: { uid: 'm', key: 'mode', label: 'Mode', defaultValue: 'simple' },
    },
    {
      type: 'input',
      dataType: 'string',
      id: 'text',
      name: 'Secret',
      configs: { uid: 's', key: 'secret', label: 'Secret' },
      rules: [
        {
          name: 'hide',
          type: 'javaScript',
          code: "return dataMap.mode === 'simple';",
          effects: [{ property: { target: 'hidden', type: 'boolean' }, boolean: true }],
        },
      ],
    },
  ],
});

beforeAll(async () => {
  // A browser: acorn not loaded yet, no synchronous fallback.
  saved = { ...store };
  delete store.parse;
  delete store.loading;
  store.syncTried = true;

  const window = new Window({ url: 'http://localhost/' });
  for (const key of [
    'document',
    'HTMLElement',
    'Element',
    'Node',
    'customElements',
    'CustomEvent',
    'Event',
    'MutationObserver',
    'requestAnimationFrame',
    'cancelAnimationFrame',
    'getComputedStyle',
    'navigator',
    'location',
    'CSSStyleSheet',
    'ShadowRoot',
    'DocumentFragment',
  ]) {
    const value = (window as unknown as Record<string, unknown>)[key];
    if (value !== undefined) {
      (globalThis as Record<string, unknown>)[key] = value;
    }
  }
  (globalThis as Record<string, unknown>).window = window;

  const formRender = await import('../dist/components/fk-form-render.js');
  formRender.defineCustomElement();
});

afterAll(() => {
  Object.assign(store, saved);
});

const labels = (el: HTMLElement) =>
  [...el.querySelectorAll('label')].map((label) => label.textContent?.trim());
const shows = (el: HTMLElement, name: string) =>
  labels(el).some((label) => label?.startsWith(name));

/** Mounts the form and records whether "Secret" was ever on screen. */
const mount = (value: unknown) => {
  const el = document.createElement('fk-form-render') as HTMLElement & { spec?: unknown };
  const seen = { secret: false };
  new MutationObserver(() => {
    seen.secret ||= shows(el, 'Secret');
  }).observe(el, { childList: true, subtree: true });
  el.spec = value;
  document.body.appendChild(el);
  return { el, seen };
};

describe('JavaScript rules with acorn loaded on demand', () => {
  test('the form waits for acorn before its first render', async () => {
    let validity: { valid: boolean } | undefined;
    const { el, seen } = mount(spec());
    el.addEventListener('validityChange', (event) => {
      validity ??= (event as CustomEvent<{ valid: boolean }>).detail;
    });
    await tick();

    expect(store.parse).toBeDefined();
    expect(shows(el, 'Mode')).toBe(true);
    expect(shows(el, 'Secret')).toBe(false);
    expect(seen.secret).toBe(false);
    expect(validity?.valid).toBe(true);
    el.remove();
  });

  test('a spec that gains JavaScript later is re-rendered once acorn is there', async () => {
    delete store.parse;
    delete store.loading;

    const plain = spec();
    plain.children[1].rules = [];
    const { el } = mount(plain);
    await tick();
    expect(store.parse).toBeUndefined();
    expect(shows(el, 'Secret')).toBe(true);

    el.spec = spec();
    await tick();
    expect(store.parse).toBeDefined();
    expect(shows(el, 'Secret')).toBe(false);
    el.remove();
  });
});
