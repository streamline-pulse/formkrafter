import { beforeAll, describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';

const tick = (ms = 80) => new Promise((resolve) => setTimeout(resolve, ms));

const input = (key: string, dataType: string, configs: Record<string, unknown> = {}, rest: Record<string, unknown> = {}) => ({
  type: 'input', dataType, id: dataType === 'number' ? 'number' : 'text', name: key, configs: { uid: `u-${key}`, key, label: key, ...configs }, ...rest,
});
const rule = (logic: unknown, target: string, boolean = true) => ({
  name: target, type: 'jsonLogic', logic, effects: [{ property: { target, type: 'boolean' }, boolean }],
});
const spec = (...children: unknown[]) => ({ type: 'panel', id: 'column', name: 'Form', configs: { uid: 'root', key: 'form' }, children });

type RenderEl = HTMLElement & {
  spec?: unknown;
  data?: Record<string, unknown>;
  context?: Record<string, unknown>;
  readOnly?: boolean;
  validate: () => Promise<{ valid: boolean; errors: Record<string, string> }>;
};

let el: RenderEl;
let last: Record<string, unknown> | undefined;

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
  (await import('../dist/components/fk-form-render.js')).defineCustomElement();
});

const mount = async (children: unknown[], props: Partial<RenderEl> = {}) => {
  el = document.createElement('fk-form-render') as RenderEl;
  Object.assign(el, { spec: spec(...children), ...props });
  last = undefined;
  el.addEventListener('formDataChange', (event) => {
    last = structuredClone((event as CustomEvent<{ data: Record<string, unknown> }>).detail.data);
  });
  document.body.appendChild(el);
  await tick();
};
const inputs = () => [...el.querySelectorAll('input')] as HTMLInputElement[];
const type = async (node: HTMLInputElement, value: string) => {
  node.value = value;
  node.dispatchEvent(new Event('input', { bubbles: true }));
  node.dispatchEvent(new Event('change', { bubbles: true }));
  await tick();
};

describe('a calculated field', () => {
  const amount = (configs = {}) => [
    input('quantity', 'number'),
    input('price', 'number'),
    input('total', 'number', { calculate: { logic: { '*': [{ var: 'quantity' }, { var: 'price' }] }, ...configs } }),
  ];

  test('follows the others and is not written in', async () => {
    await mount(amount());
    await type(inputs()[0], '3');
    expect(last).toEqual({ quantity: 3 });
    await type(inputs()[1], '1.5');
    expect(last).toEqual({ quantity: 3, price: 1.5, total: 4.5 });
    expect(inputs()[2].value).toBe('4.5');
    expect(inputs()[2].readOnly).toBe(true);
    expect((await el.validate()).valid).toBe(true);
  });

  test('one the person can write keeps what was written', async () => {
    await mount(amount({ manual: true }), { data: { quantity: 2, price: 10 } });
    expect(inputs()[2].value).toBe('20');
    await type(inputs()[2], '18');
    await type(inputs()[0], '5');
    expect(last).toEqual({ quantity: 5, price: 10, total: 18 });
  });

  test('a form that is only read shows what was saved', async () => {
    await mount(amount(), { data: { quantity: 2, price: 10, total: 19 }, readOnly: true });
    expect(inputs()[2].value).toBe('19');
  });

  test('follows what the host gives beside the answers', async () => {
    await mount([input('rate', 'number', { calculate: { logic: { '+': [{ var: '_rate' }] } } })], { context: { _rate: 5 } });
    expect(inputs()[0].value).toBe('5');
    el.context = { _rate: 7 };
    await tick();
    expect(inputs()[0].value).toBe('7');
  });
});

describe('a hidden field', () => {
  const children = [
    input('kind', 'string'),
    input('company', 'string', { clearWhenHidden: true, defaultValue: 'Akwaba' }, { rules: [rule({ '==': [{ var: 'kind' }, 'person'] }, 'hidden')] }),
  ];

  test('is emptied, and starts again when it is shown again', async () => {
    await mount(children);
    await type(inputs()[1], 'Sika');
    await type(inputs()[0], 'person');
    expect(last).toEqual({ kind: 'person' });
    // The host hands the answers back.
    el.data = last;
    await tick();
    expect(inputs()).toHaveLength(1);
    await type(inputs()[0], 'company');
    expect(last).toEqual({ kind: 'company', company: 'Akwaba' });
  });
});

describe('a field a rule requires', () => {
  test('is refused empty and marked as required', async () => {
    await mount([
      input('age', 'number'),
      input('guardian', 'string', {}, { rules: [rule({ '<': [{ var: 'age' }, 18] }, 'required')] }),
    ], { data: { age: 30 } });
    expect((await el.validate()).valid).toBe(true);
    expect(inputs()[1].getAttribute('aria-required')).not.toBe('true');
    await type(inputs()[0], '12');
    expect(Object.keys((await el.validate()).errors)).toEqual(['guardian']);
    await tick();
    expect(el.innerHTML).toContain('*');
  });
});

