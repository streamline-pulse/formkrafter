import { afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';
import { services } from '@streamline-pulse/formkrafter-core';

const tick = (ms = 80) => new Promise((resolve) => setTimeout(resolve, ms));

type Json = Record<string, unknown>;
type RenderEl = HTMLElement & Json & { validate: () => Promise<{ valid: boolean; errors: Record<string, string> }> };

const input = (key: string, configs: Json = {}, validations: unknown[] = [], id = 'text', dataType = 'string') => ({
  type: 'input', dataType, id, name: key, configs: { uid: `u-${key}`, key, label: key, ...configs }, validations,
});
const grid = (key: string, children: unknown[], validations: unknown[] = []) => ({
  type: 'collection', dataType: 'array', id: 'data-grid', name: key, configs: { uid: `u-${key}`, key, label: key }, validations, children,
});

let el: RenderEl;
let data: Json | undefined;

beforeAll(async () => {
  const window = new Window({ url: 'http://localhost/' });
  for (const key of [
    'document', 'HTMLElement', 'Element', 'Node', 'customElements', 'CustomEvent', 'Event', 'FocusEvent', 'MutationObserver',
    'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'navigator', 'location', 'CSSStyleSheet',
    'ShadowRoot', 'DocumentFragment', 'KeyboardEvent', 'MouseEvent', 'File',
  ]) {
    const value = (window as unknown as Json)[key];
    if (value !== undefined) (globalThis as Json)[key] = value;
  }
  (globalThis as Json).window = window;
  (await import('../dist/components/fk-form-render.js')).defineCustomElement();
});

const mount = async (children: unknown[], props: Json = {}, configs: Json = {}) => {
  document.body.innerHTML = '';
  el = document.createElement('fk-form-render') as RenderEl;
  Object.assign(el, { locale: 'en', spec: { type: 'panel', id: 'column', name: 'Form', configs: { uid: 'root', key: 'form', ...configs }, children }, ...props });
  data = undefined;
  el.addEventListener('formDataChange', (event) => (data = structuredClone((event as CustomEvent<{ data: Json }>).detail.data)));
  document.body.appendChild(el);
  await tick();
};
const inputs = () => [...el.querySelectorAll('input')] as HTMLInputElement[];
const errors = () => [...el.querySelectorAll('.fk-field__error')].map((node) => node.textContent?.trim());
const type = async (node: HTMLInputElement, value: string) => {
  node.dispatchEvent(new Event('focus'));
  node.value = value;
  node.dispatchEvent(new Event('input', { bubbles: true }));
  await tick();
};
const leave = async (node: HTMLElement) => {
  node.dispatchEvent(new Event('blur'));
  node.dispatchEvent(new Event('focusout', { bubbles: true }));
  await tick();
};
const press = async (text: string) => {
  [...el.querySelectorAll('button')].find((node) => node.textContent?.trim() === text)!.click();
  await tick();
};

const short = [{ validator: 'minLength', value: 3 }];
const SHORT = 'Must be at least 3 characters';

describe('when errors show', () => {
  test('while filling in, unless the field or the form waits', async () => {
    await mount([input('a', {}, short), input('b', { validateOn: 'blur' }, short), input('c', { validateOn: 'submit' }, short)]);
    for (const node of inputs()) await type(node, 'x');
    expect(errors()).toEqual([SHORT]);
    await leave(inputs()[2]);
    expect(errors()).toEqual([SHORT]);
    await leave(inputs()[1]);
    expect(errors()).toEqual([SHORT, SHORT]);
    await el.validate();
    await tick();
    expect(errors()).toHaveLength(3);
  });

  test('a form that waits, and a field of it that does not', async () => {
    await mount([input('a', {}, short), input('b', { validateOn: 'change' }, short)], {}, { validateOn: 'blur' });
    for (const node of inputs()) await type(node, 'x');
    expect(errors()).toEqual([SHORT]);
    await leave(inputs()[0]);
    expect(errors()).toHaveLength(2);
  });

  test('the cells of a table wait too, those in a group of the row included', async () => {
    const row = { type: 'panel', dataType: 'void', id: 'row', name: 'Row', configs: { uid: 'r' }, children: [input('a', {}, short)] };
    await mount([grid('items', [row])], { data: { items: [{}, {}] } }, { validateOn: 'blur' });
    await type(inputs()[1], 'x');
    expect(errors()).toEqual([]);
    await leave(inputs()[1]);
    expect(errors()).toEqual([SHORT]);
    expect((await el.validate()).errors).toEqual({ 'items[1].a': SHORT });
  });
});

test('an error waits for the mouse button to be released, for the click to land', async () => {
  await mount([input('a', { validateOn: 'blur' }, short)]);
  await type(inputs()[0], 'x');
  window.dispatchEvent(new Event('mousedown'));
  await leave(inputs()[0]);
  expect(errors()).toEqual([]);
  window.dispatchEvent(new Event('mouseup'));
  await tick();
  expect(errors()).toEqual([SHORT]);
});

test('spaces and capitals are tidied once the field is left', async () => {
  await mount([input('code', { trim: true, textCase: 'upper' }), grid('items', [input('ref', { trim: true })])], { data: { items: [{}] } });
  await type(inputs()[0], ' tg 1 ');
  expect(data).toMatchObject({ code: ' tg 1 ' });
  await leave(inputs()[0]);
  expect(data).toMatchObject({ code: 'TG 1' });
  expect(inputs()[0].value).toBe('TG 1');
  await type(inputs()[1], ' x ');
  await el.validate();
  expect(data).toEqual({ code: 'TG 1', items: [{ ref: 'x' }] });
});

test('a number shows its thousands apart once the field is left', async () => {
  await mount([input('n', { thousands: true }, [{ validator: 'decimals', value: 1 }], 'number', 'number')], { locale: 'fr', data: { n: 1234567.5 } });
  const shown = () => inputs()[0].value.replace(/\s/g, ' ');
  expect(shown()).toBe('1 234 567,5');
  await type(inputs()[0], '9 876,54');
  expect(data).toEqual({ n: 9876.54 });
  expect(shown()).toBe('9 876,54');
  expect(errors()).toEqual(['Au plus 1 décimale(s)']);
  await type(inputs()[0], '12x');
  await leave(inputs()[0]);
  expect(shown()).toBe('12x');
  expect(inputs()[0].getAttribute('aria-invalid')).toBe('true');
  await type(inputs()[0], '1000');
  await leave(inputs()[0]);
  expect(shown()).toBe('1 000');
});

test('a table that was never opened still needs its rows', async () => {
  await mount([grid('items', [input('a')], [{ validator: 'minItems', value: 2, message: 'Two rows at least' }])]);
  expect(await el.validate()).toEqual({ valid: false, errors: { items: 'Two rows at least' } });
});

describe('unique answers', () => {
  afterEach(() => {
    services.uniquenessService = undefined;
  });
  const unique = [{ validator: 'unique' }];
  const TAKEN = 'This value is already taken';

  test('are looked up when the field is left, and before the form is sent', async () => {
    const asked: Json[] = [];
    services.uniquenessService = {
      isTaken: async (question) => {
        asked.push(question as unknown as Json);
        return question.value === 'A1';
      },
    };
    await mount([input('code', {}, unique), grid('items', [input('ref', {}, unique)])], { context: { _case: 7 }, data: { items: [{}] } });
    await type(inputs()[0], 'A1');
    expect(errors()).toEqual([]);
    await leave(inputs()[0]);
    expect(errors()).toEqual([TAKEN]);
    expect(asked).toEqual([{ key: 'code', field: 'code', value: 'A1', reuse: 'own', context: { _case: 7 } }]);

    await type(inputs()[0], 'B2');
    expect(errors()).toEqual([]);
    await type(inputs()[1], 'A1');
    expect((await el.validate()).errors).toEqual({ 'items[0].ref': TAKEN });
    await tick();
    expect(errors()).toEqual([TAKEN]);
  });

  test('cannot be given twice in the same table', async () => {
    await mount([grid('items', [input('ref', {}, unique)])], { data: { items: [{ ref: 'a' }, {}] } });
    await type(inputs()[1], 'a');
    expect(errors()).toEqual([TAKEN]);
    expect((await el.validate()).valid).toBe(false);
  });
});

test('a step is checked before it is left, its tables included', async () => {
  const step = (label: string, ...children: unknown[]) => ({ type: 'panel', dataType: 'void', id: 'column', name: label, configs: { uid: label, label }, children });
  await mount([
    {
      type: 'panel', dataType: 'void', id: 'stepper', name: 'Steps', configs: { uid: 's' },
      children: [step('One', grid('items', [input('a', {}, [{ validator: 'required' }])])), step('Two', input('b'))],
    },
  ], { data: { items: [{}] } });
  const active = () => el.querySelector('[aria-current="step"]')?.textContent;
  await press('Next →');
  expect(active()).toContain('One');
  expect(errors()).toEqual(['This field is required']);
  await type(inputs()[0], 'x');
  await press('Next →');
  expect(active()).toContain('Two');
});

test('a file that would be refused is not sent', async () => {
  const sent: string[] = [];
  const former = services.fileUploadService;
  services.fileUploadService = {
    upload: async (file: { name: string; type: string; size: number }) => {
      sent.push(file.name);
      return { name: file.name, type: file.type, size: file.size, url: `https://files.test/${file.name}` };
    },
  } as never;
  const validations = [{ validator: 'fileTypes', value: '.pdf' }, { validator: 'maxFileSize', value: 0.001 }];
  await mount([input('docs', { multiple: true }, validations, 'file', 'object')]);
  const picker = inputs()[0];
  expect(picker.accept).toBe('.pdf');
  Object.defineProperty(picker, 'files', {
    configurable: true,
    value: [{ name: 'a.pdf', type: 'application/pdf', size: 10 }, { name: 'b.exe', type: '', size: 10 }, { name: 'c.pdf', type: 'application/pdf', size: 5000 }],
  });
  picker.dispatchEvent(new Event('change', { bubbles: true }));
  await tick();
  services.fileUploadService = former;
  expect(sent).toEqual(['a.pdf']);
  expect(errors()[0]).toBe('b.exe — This type of file is not accepted: .pdf\nc.pdf — File too large: at most 0.001 MB');
  expect((await el.validate()).valid).toBe(true);
});
