import { beforeAll, describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';

type Validation = { validator: string; value?: unknown; message?: unknown };
type Panel = HTMLElement & Record<string, unknown>;

const tick = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));

let panel: Panel;
let last: Validation[];

const brick = (id: string, validations: Validation[] = [], dataType = 'string') => ({
  type: 'input', dataType, id, name: id, configs: { key: id, label: id }, validations,
});

const show = async (value: unknown) => {
  panel.brick = value;
  await tick();
  const tab = [...panel.querySelectorAll('.fk-props__tab')].find((node) => node.textContent === 'Validation');
  (tab as HTMLElement).click();
  await tick();
};
const row = (validator: string) => panel.querySelector(`[data-validator="${validator}"]`)!;
const set = async (node: Element | null, value: string | boolean) => {
  if (typeof value === 'boolean') (node as HTMLInputElement).checked = value;
  else (node as HTMLInputElement).value = value;
  node!.dispatchEvent(new Event('change', { bubbles: true }));
  await tick();
  // The builder hands the new spec back.
  panel.brick = { ...(panel.brick as object), validations: last };
  await tick();
};

beforeAll(async () => {
  const window = new Window({ url: 'http://localhost/' });
  for (const key of [
    'document', 'HTMLElement', 'Element', 'Node', 'customElements', 'CustomEvent', 'Event', 'KeyboardEvent', 'MouseEvent',
    'MutationObserver', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'navigator', 'location',
    'CSSStyleSheet', 'ShadowRoot', 'DocumentFragment',
  ]) {
    const value = (window as unknown as Record<string, unknown>)[key];
    if (value !== undefined) (globalThis as Record<string, unknown>)[key] = value;
  }
  (globalThis as Record<string, unknown>).window = window;
  (await import('../dist/components/fk-property-panel.js')).defineCustomElement();

  panel = document.createElement('fk-property-panel') as Panel;
  panel.path = '0.0';
  panel.locales = ['en'];
  panel.answers = [
    { key: 'arrival', label: 'Arrival', brickId: 'date' },
    { key: 'stay', label: 'Stay', brickId: 'date-range' },
    { key: 'name', label: 'Name', brickId: 'text' },
    { key: '_case', label: 'Case' },
  ];
  panel.brick = brick('date');
  panel.addEventListener('brickValidationsChange', (event) => {
    last = (event as CustomEvent).detail.validations;
  });
  document.body.appendChild(panel);
  await tick(200);
});

describe('the checks of a date', () => {
  test('replace those of a text', async () => {
    await show(brick('date'));
    for (const validator of ['earliest', 'latest', 'closedWeekdays', 'closedDates']) expect(row(validator)).toBeTruthy();
    for (const validator of ['minLength', 'pattern', 'email']) expect(row(validator)).toBeNull();
    await show(brick('text'));
    expect(row('earliest')).toBeNull();
    expect(row('pattern')).toBeTruthy();
  });

  test('a limit counted from today, then from another date', async () => {
    await show(brick('date', [{ validator: 'required' }]));
    await set(row('earliest').querySelector('input[type="checkbox"]'), true);
    expect(last).toEqual([{ validator: 'required' }, { validator: 'earliest', value: { base: 'today' } }]);

    await set(row('earliest').querySelector('[data-limit-side]'), 'before');
    await set(row('earliest').querySelector('[data-limit-unit]'), 'years');
    await set(row('earliest').querySelector('[data-limit-gap]'), '18');
    expect(last[1].value).toEqual({ base: 'today', years: -18 });

    const offered = [...row('earliest').querySelectorAll('[data-limit-base] option')].map((option) => (option as HTMLOptionElement).value);
    expect(offered).toEqual(['today', 'fixed', 'field:arrival', 'field:stay.from', 'field:stay.to', 'field:_case']);
    await set(row('earliest').querySelector('[data-limit-base]'), 'field:stay.to');
    expect(last[1].value).toEqual({ years: -18, base: 'field', field: 'stay.to' });
  });

  test('editing one limit leaves its place, the others and their messages', async () => {
    const validations = [
      { validator: 'earliest', value: { base: 'today' }, message: 'Not before today' },
      { validator: 'earliest', value: '2026-01-01', message: 'Not before 2026' },
      { validator: 'required' },
    ];
    await show(brick('date', validations));
    const fixed = row('earliest').querySelector('[data-limit-fixed]');
    await set(fixed, '2026-06-01');
    expect(last).toEqual([validations[0], { ...validations[1], value: '2026-06-01' }, validations[2]]);
  });

  test('closed days, dates of every year and periods', async () => {
    await show(brick('date', [
      { validator: 'closedWeekdays', value: [7] },
      { validator: 'closedDates', value: ['2026-05-01', { from: '2026-08-01', to: '2026-08-15' }] },
    ]));
    await set(row('closedWeekdays').querySelector('[data-weekday="6"]'), true);
    expect(last[0].value).toEqual([6, 7]);
    await set(row('closedDates').querySelector('[data-yearly]'), true);
    expect(last[1].value).toEqual(['05-01', { from: '2026-08-01', to: '2026-08-15' }]);
  });
});

describe('an answer compared with another one', () => {
  const compared = (operation: string, key: string) => ({
    or: [{ '!!': [{ missing: [key] }] }, { [operation]: [{ var: '_value' }, { var: key }] }],
  });

  test('is chosen in two lists, or written as a formula', async () => {
    await show(brick('number', [], 'number'));
    await set(row('check').querySelector('input[type="checkbox"]'), true);
    expect(last).toEqual([{ validator: 'check', value: compared('==', 'arrival') }]);
    await set(row('check').querySelector('[data-compare]'), '>=');
    await set(row('check').querySelector('[data-compare-field]'), '_case');
    expect(last[0].value).toEqual(compared('>=', '_case'));

    (row('check').querySelector('[data-as-formula]') as HTMLElement).click();
    await tick();
    const formula = () => row('check').querySelector('[data-formula]') as HTMLTextAreaElement;
    expect(formula().value).toBe('empty(_case) or value >= _case');
    await set(formula(), 'value > ');
    expect(row('check').querySelector('[role="alert"]')?.textContent).toBe('The formula is not finished.');
    expect(formula().value).toBe('value > ');
    expect(last[0].value).toEqual(compared('>=', '_case'));
    await set(formula(), 'value > 2 * nights');
    expect(last[0].value).toEqual({ '>': [{ var: '_value' }, { '*': [2, { var: 'nights' }] }] });
    expect(row('check').querySelector('[role="alert"]')).toBeNull();
    expect(row('check').querySelector('[data-formula-unknown]')?.textContent).toBe('No field has the key: nights');
  });
});

test('several patterns', async () => {
  await show(brick('text', [{ validator: 'pattern', value: '^A' }]));
  (row('pattern').querySelector('[data-add-check]') as HTMLElement).click();
  await tick();
  expect(last).toEqual([{ validator: 'pattern', value: '^A' }, { validator: 'pattern' }]);
});

describe('what a field starts with and computes', () => {
  let configs: Record<string, unknown>;
  const open = async (value: ReturnType<typeof brick>) => {
    configs = value.configs;
    panel.brick = value;
    await tick();
    ([...panel.querySelectorAll('.fk-props__tab')][0] as HTMLElement).click();
    await tick();
  };
  const change = async (selector: string, value: string | boolean) => {
    const node = panel.querySelector(selector) as HTMLInputElement;
    if (typeof value === 'boolean') node.checked = value;
    else node.value = value;
    node.dispatchEvent(new Event('change', { bubbles: true }));
    await tick();
    panel.brick = { ...(panel.brick as object), configs };
    await tick();
  };
  beforeAll(() =>
    panel.addEventListener('brickConfigsChange', (event) => {
      configs = { ...configs, ...(event as CustomEvent).detail.configs };
    })
  );

  test('a date that starts tomorrow', async () => {
    await open(brick('date'));
    await change('[data-default] input[type="checkbox"]', true);
    expect(configs.defaultValue).toEqual({ base: 'today' });
    await change('[data-default] [data-limit-side]', 'after');
    expect(configs.defaultValue).toEqual({ base: 'today', days: 1 });
  });

  test('a calculation, its decimals, and whether it can be overwritten', async () => {
    await open(brick('number', [], 'number'));
    await change('[data-calculate] input[type="checkbox"]', true);
    expect(configs.calculate).toBeUndefined();
    await change('[data-calculate] [data-formula]', 'round(price * 1.18, 2)');
    const logic = { round: [{ '*': [{ var: 'price' }, 1.18] }, 2] };
    expect(configs.calculate).toEqual({ logic });
    await change('[data-manual]', true);
    await change('[data-decimals]', '0');
    expect(configs.calculate).toEqual({ logic, manual: true, decimals: 0 });
    await change('[data-calculate] input[type="checkbox"]', false);
    expect(configs.calculate).toBeUndefined();
  });
});

describe('the checks each kind of field offers', () => {
  const offered = () => [...panel.querySelectorAll('[data-validator]')].map((node) => node.getAttribute('data-validator'));

  test('numbers, texts, lists, files and tables', async () => {
    await show(brick('number', [], 'number'));
    expect(offered()).toEqual(['required', 'min', 'max', 'step', 'decimals', 'unique', 'check', 'custom']);
    await show(brick('text'));
    expect(offered()).toContain('minWords');
    const select = brick('select');
    await show({ ...select, configs: { ...select.configs, options: 'A\nB', optionsSource: 'static' } });
    expect(offered()).toContain('inOptions');
    await show(brick('select', [{ validator: 'inOptions' }]));
    expect(row('inOptions').querySelector('.fk-props__help')).toBeTruthy();
    const file = brick('file', [], 'object');
    await show(file);
    expect(offered()).toEqual(['required', 'fileTypes', 'maxFileSize', 'check', 'custom']);
    await show({ ...file, configs: { ...file.configs, multiple: true } });
    expect(offered()).toContain('maxItems');
    await show({ ...brick('data-grid', [], 'array'), type: 'collection' });
    expect(offered()).toEqual(['required', 'minItems', 'maxItems']);
    await set(row('minItems').querySelector('input[type="checkbox"]'), true);
    expect(last).toEqual([{ validator: 'minItems', value: 1 }]);
  });

  test('how the answer is written, and when it is checked', async () => {
    const patches: unknown[] = [];
    panel.addEventListener('brickConfigsChange', (event) => patches.push((event as CustomEvent).detail.configs));
    const setting = async (id: string, dataType: string) => {
      panel.brick = brick(id, [], dataType);
      await tick();
      ([...panel.querySelectorAll('.fk-props__tab')][0] as HTMLElement).click();
      await tick();
      return [...panel.querySelectorAll('[data-setting]')].map((node) => node.getAttribute('data-setting'));
    };
    expect(await setting('number', 'number')).toEqual(['validateOn']);
    expect(await setting('text', 'string')).toEqual(['textCase', 'validateOn']);
    const choose = panel.querySelector('[data-setting="validateOn"]') as HTMLSelectElement;
    choose.value = 'blur';
    choose.dispatchEvent(new Event('change', { bubbles: true }));
    expect(patches).toEqual([{ validateOn: 'blur' }]);
  });
});

test('who may give an answer again: the same person, or nobody', async () => {
  await show(brick('text'));
  await set(row('unique').querySelector('input'), true);
  expect(last).toEqual([{ validator: 'unique' }]);
  const choice = () => row('unique').querySelector('select') as HTMLSelectElement;
  expect(choice().value).toBe('own');
  await set(choice(), 'never');
  expect(last).toEqual([{ validator: 'unique', value: 'never' }]);
  expect(choice().value).toBe('never');
  await set(choice(), 'own');
  expect(JSON.parse(JSON.stringify(last))).toEqual([{ validator: 'unique' }]);
});
