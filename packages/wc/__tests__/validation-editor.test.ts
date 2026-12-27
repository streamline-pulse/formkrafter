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
