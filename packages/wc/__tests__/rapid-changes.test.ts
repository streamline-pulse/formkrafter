import { beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';

// Two changes that come before a render: the second one must add to the first,
// not start again from what is on screen.

const tick = (ms = 80) => new Promise((resolve) => setTimeout(resolve, ms));

const input = (id: string, dataType: string, key: string, configs: Record<string, unknown> = {}) => ({
  type: 'input',
  dataType,
  id,
  name: key,
  configs: { uid: `u-${key}`, key, label: key, ...configs },
});

const grid = (key: string, children: unknown[]) => ({
  type: 'collection',
  dataType: 'array',
  id: 'data-grid',
  name: key,
  configs: { uid: `u-${key}`, key, label: key },
  children,
});

const spec = (...children: unknown[]) => ({
  type: 'panel',
  id: 'column',
  name: 'Form',
  configs: { uid: 'root', key: 'form' },
  children,
});

type RenderEl = HTMLElement & {
  spec?: unknown;
  data?: Record<string, unknown>;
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

const mount = async (children: unknown[], data?: Record<string, unknown>) => {
  el = document.createElement('fk-form-render') as RenderEl;
  el.spec = spec(...children);
  if (data) el.data = data;
  document.body.appendChild(el);
  el.addEventListener('formDataChange', (event) => {
    last = structuredClone((event as CustomEvent<{ data: Record<string, unknown> }>).detail.data);
  });
  await tick();
};

const all = (selector: string, root: Element = el) => [...root.querySelectorAll(selector)] as HTMLInputElement[];
const row = (index: number) => all('.fk-grid__row')[index];
const cells = (index: number) => all('input', row(index));

const type = (field: HTMLInputElement, value: string) => {
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
};
const choose = (field: HTMLInputElement, value: string) => {
  field.value = value;
  field.dispatchEvent(new Event('change', { bubbles: true }));
};
const tickBox = (field: HTMLInputElement, checked: boolean) => {
  field.checked = checked;
  field.dispatchEvent(new Event('change', { bubbles: true }));
};

beforeEach(() => {
  document.body.innerHTML = '';
  last = undefined;
});

const twoCells = () => grid('people', [input('text', 'string', 'name'), input('text', 'string', 'role')]);

describe('a grid', () => {
  test('keeps two cells of a row filled in the same task', async () => {
    await mount([twoCells()], { people: [{}] });
    type(cells(0)[0], 'Ada');
    type(cells(0)[1], 'CTO');
    expect(last).toEqual({ people: [{ name: 'Ada', role: 'CTO' }] });

    await tick();
    expect(cells(0).map((cell) => cell.value)).toEqual(['Ada', 'CTO']);
  });

  test('keeps two cells of a row filled in the same frame', async () => {
    await mount([twoCells()], { people: [{}] });
    const frame = globalThis.requestAnimationFrame;
    const held: FrameRequestCallback[] = [];
    globalThis.requestAnimationFrame = ((callback: FrameRequestCallback) => held.push(callback)) as typeof frame;
    try {
      type(cells(0)[0], 'Ada');
      await tick(5);
      type(cells(0)[1], 'CTO');
      await tick(5);
    } finally {
      globalThis.requestAnimationFrame = frame;
      for (const callback of held) callback(performance.now());
    }
    expect(last).toEqual({ people: [{ name: 'Ada', role: 'CTO' }] });

    await tick();
    expect(cells(0).map((cell) => cell.value)).toEqual(['Ada', 'CTO']);
  });

  test('keeps the cells of two rows, and two rows added at once', async () => {
    await mount([twoCells()], { people: [{}, {}] });
    type(cells(0)[0], 'Ada');
    type(cells(1)[1], 'CFO');
    const add = all('.fk-grid__add')[0];
    add.click();
    add.click();
    expect(last).toEqual({ people: [{ name: 'Ada' }, { role: 'CFO' }, {}, {}] });

    await tick();
    expect(all('.fk-grid__row').length).toBe(4);
  });

  test('a row removed or moved takes along what is typed in it before the next render', async () => {
    await mount([twoCells()], { people: [{ name: 'Ada' }, { name: 'Grace' }, { name: 'Alan' }] });
    const [, grace, alan] = [cells(0), cells(1), cells(2)];
    const gone = cells(0);
    (row(0).querySelector('.fk-grid__remove') as HTMLElement).click();
    type(grace[1], 'Admiral');
    type(gone[1], 'nobody');
    (row(2).querySelector('.fk-grid__move') as HTMLElement).click();
    type(alan[1], 'Fellow');
    expect(last).toEqual({
      people: [
        { name: 'Alan', role: 'Fellow' },
        { name: 'Grace', role: 'Admiral' },
      ],
    });

    await tick();
    type(cells(1)[0], 'Grace H.');
    expect((last?.people as unknown[])[1]).toEqual({ name: 'Grace H.', role: 'Admiral' });
  });

  test('checks what was just typed, not what is on screen', async () => {
    const required = { ...input('text', 'string', 'name'), validations: [{ validator: 'required' }] };
    await mount([grid('people', [required])], { people: [{}] });
    type(cells(0)[0], 'Ada');
    expect((await el.validate()).valid).toBe(true);
  });

  test('starts from the data the host sets, over what was typed before', async () => {
    await mount([twoCells()], { people: [{}] });
    type(cells(0)[0], 'Ada');
    el.data = { people: [{ name: 'Grace' }] };
    type(cells(0)[1], 'Admiral');
    expect(last).toEqual({ people: [{ name: 'Grace', role: 'Admiral' }] });
  });

  test('keeps the parts of a composite cell, and the cells of a grid in a grid', async () => {
    await mount(
      [grid('sites', [input('address', 'object', 'place'), twoCells()])],
      { sites: [{ people: [{}] }] }
    );
    const parts = all('.fk-address input');
    type(parts[0], 'one');
    type(parts[1], 'two');
    const inner = all('.fk-grid__row .fk-grid__row input');
    type(inner[0], 'Ada');
    type(inner[1], 'CTO');
    const site = (last?.sites as { place: object; people: unknown }[])[0];
    expect(Object.values(site.place)).toEqual(['one', 'two']);
    expect(site.people).toEqual([{ name: 'Ada', role: 'CTO' }]);
  });
});

describe('a row of a grid', () => {
  test('gets the file sent from it, even when a row above is removed meanwhile', async () => {
    const { services } = await import('@streamline-pulse/formkrafter-core');
    const before = services.fileUploadService;
    let arrive!: (file: unknown) => void;
    services.fileUploadService = { upload: () => new Promise((resolve) => (arrive = resolve)) } as never;
    try {
      await mount([grid('people', [input('text', 'string', 'name'), input('file', 'object', 'paper')])], {
        people: [{ name: 'Ada' }, { name: 'Grace' }, { name: 'Alan' }],
      });
      const native = all('input[type="file"]', row(1))[0];
      Object.defineProperty(native, 'files', { value: [{ name: 'id.pdf', size: 1 }], configurable: true });
      native.dispatchEvent(new Event('change', { bubbles: true }));
      await tick();
      (row(0).querySelector('.fk-grid__remove') as HTMLElement).click();
      await tick();
      arrive({ name: 'id.pdf', url: 'u' });
      await tick();
      expect(last?.people).toEqual([{ name: 'Grace', paper: { name: 'id.pdf', url: 'u' } }, { name: 'Alan' }]);
    } finally {
      services.fileUploadService = before;
    }
  });

  test('keeps a unit chosen before its number when it moves', async () => {
    await mount([grid('lines', [input('money', 'object', 'price', { currencies: 'XOF, EUR', currency: 'XOF' })])], {
      lines: [{}, {}, {}],
    });
    choose(all('.fk-money__currency', row(1))[0], 'EUR');
    (row(0).querySelector('.fk-grid__remove') as HTMLElement).click();
    await tick();
    expect(all('.fk-money__currency').map((unit) => unit.value)).toEqual(['EUR', 'XOF']);
  });

  test('keeps the focus on its button when it moves, on the other one at an end', async () => {
    await mount([twoCells()], { people: [{ name: 'Ada' }, { name: 'Grace' }, { name: 'Alan' }] });
    const up = row(2).querySelector('.fk-grid__move') as HTMLElement;
    up.focus();
    up.click();
    await tick();
    expect(cells(1)[0].value).toBe('Alan');
    expect(document.activeElement === row(1).querySelectorAll('.fk-grid__move')[0]).toBe(true);
    (document.activeElement as HTMLElement).click();
    await tick();
    expect(cells(0)[0].value).toBe('Alan');
    expect(document.activeElement === row(0).querySelectorAll('.fk-grid__move')[1]).toBe(true);
  });
});

describe('a field made of several inputs', () => {
  test('an address keeps every part filled at once', async () => {
    await mount([input('address', 'object', 'place')]);
    const parts = all('.fk-address input');
    parts.forEach((part, index) => type(part, `part ${index}`));
    expect(Object.values(last?.place as object)).toEqual(parts.map((_, index) => `part ${index}`));
  });

  test('a period keeps both ends', async () => {
    await mount([input('date-range', 'object', 'period')]);
    const [from, to] = all('.fk-range input');
    type(from, '2026-01-05');
    type(to, '2026-01-09');
    expect(last?.period).toEqual({ from: '2026-01-05', to: '2026-01-09' });
  });

  test('an amount and a measure keep the number and the unit', async () => {
    await mount([
      input('money', 'object', 'price', { currencies: 'XOF, EUR', currency: 'XOF' }),
      input('measure', 'object', 'size', { family: 'length', units: 'm, km', unit: 'm' }),
    ]);
    type(all('.fk-money__amount')[0], '12');
    choose(all('.fk-money__currency')[0], 'EUR');
    type(all('.fk-money__amount')[0], '125');
    expect(last?.price).toEqual({ amount: 125, currency: 'EUR' });

    type(all('.fk-measure__value')[0], '3');
    choose(all('.fk-measure__unit')[0], 'km');
    expect(last?.size).toMatchObject({ value: 3, unit: 'km', base: 3000 });
  });

  test('boxes, tags and several choices all stay', async () => {
    const options = { options: 'a\nb\nc' };
    await mount(
      [
        input('select-boxes', 'array', 'boxes', options),
        input('multi-select', 'array', 'choices', options),
        input('tags', 'array', 'labels'),
      ],
      { choices: ['a', 'b', 'c'] }
    );
    const boxes = all('.fk-radio-group input');
    tickBox(boxes[0], true);
    tickBox(boxes[2], true);
    tickBox(boxes[0], false);
    tickBox(boxes[1], true);
    expect(last?.boxes).toEqual(['c', 'b']);

    const chips = all('.fk-select__chip button');
    chips[0].click();
    chips[1].click();
    expect(last?.choices).toEqual(['c']);

    const tags = all('.fk-tags__input')[0];
    for (const value of ['one', 'two', 'one']) {
      tags.value = value;
      tags.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    }
    expect(last?.labels).toEqual(['one', 'two']);
  });

  test('two corrections of a document reading both stay', async () => {
    await mount([input('document', 'object', 'paper', { fields: 'number|Number\nname|Name' })], {
      paper: { name: 'id.pdf', type: 'application/pdf', size: 1, fields: { number: 'A1', name: 'X' } },
    });
    const [number, name] = all('.fk-document__input');
    type(number, 'A2');
    type(name, 'Y');
    expect((last?.paper as { fields: object }).fields).toEqual({ number: 'A2', name: 'Y' });
  });

  test('two zones taken off a map layer are both gone', async () => {
    const zone = (code: string) => ({ code, name: code });
    await mount([input('geo-layer', 'array', 'zones', { multiple: true })], { zones: ['a', 'b', 'c'].map(zone) });
    const chips = all('.fk-geo__chip-remove');
    chips[0].click();
    chips[1].click();
    expect(last?.zones).toEqual([zone('c')]);
  });
});
