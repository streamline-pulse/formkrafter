import { beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';

// A number and its unit (a currency, a unit of measure): the unit on screen is
// the one stored, whatever comes first.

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

const type = (field: HTMLInputElement, value: string) => {
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
};
const choose = (field: HTMLInputElement, value: string) => {
  field.value = value;
  field.dispatchEvent(new Event('change', { bubbles: true }));
};

beforeEach(() => {
  document.body.innerHTML = '';
  last = undefined;
});

const FIELDS = {
  money: {
    brick: () => input('money', 'object', 'price', { currencies: 'XOF, EUR, USD', currency: 'XOF' }),
    number: '.fk-money__amount',
    unit: '.fk-money__currency',
    units: ['XOF', 'EUR', 'USD'],
    value: (amount: number, currency: string) => ({ amount, currency }),
  },
  measure: {
    brick: () => input('measure', 'object', 'price', { family: 'length', units: 'm, km, cm', unit: 'm' }),
    number: '.fk-measure__value',
    unit: '.fk-measure__unit',
    units: ['m', 'km', 'cm'],
    value: (value: number, unit: string) => expect.objectContaining({ value, unit }),
  },
};

for (const [name, field] of Object.entries(FIELDS)) {
  describe(name, () => {
    const [usual, other, third] = field.units;
    const number = () => all(field.number)[0];
    const unit = () => all(field.unit)[0];
    const stored = () => last?.price;

    // Every case must hold with a render after each action, and with none.
    for (const pause of [true, false]) {
      const settle = async () => {
        if (pause) await tick();
      };
      const when = pause ? 'a render between the two' : 'no render between the two';

      test(`the unit chosen before the number is stored (${when})`, async () => {
        await mount([field.brick()]);
        choose(unit(), other);
        await settle();
        expect(stored() ?? undefined).toBeUndefined();
        type(number(), '12');
        expect(stored()).toEqual(field.value(12, other));
        await tick();
        expect(unit().value).toBe(other);
      });

      test(`the unit chosen after the number is stored (${when})`, async () => {
        await mount([field.brick()]);
        type(number(), '12');
        await settle();
        expect(stored()).toEqual(field.value(12, usual));
        choose(unit(), other);
        expect(stored()).toEqual(field.value(12, other));
        await tick();
        expect([number().value, unit().value]).toEqual(['12', other]);
      });

      test(`a unit changed twice ends on the last one (${when})`, async () => {
        await mount([field.brick()]);
        choose(unit(), other);
        await settle();
        choose(unit(), third);
        await settle();
        type(number(), '12');
        expect(stored()).toEqual(field.value(12, third));
        await settle();
        choose(unit(), other);
        await settle();
        choose(unit(), usual);
        expect(stored()).toEqual(field.value(12, usual));
        await tick();
        expect(unit().value).toBe(usual);
      });

      test(`the unit stays when the number is cleared and typed again (${when})`, async () => {
        await mount([field.brick()], { price: undefined });
        type(number(), '12');
        await settle();
        choose(unit(), other);
        await settle();
        type(number(), '');
        await settle();
        expect(stored() ?? undefined).toBeUndefined();
        type(number(), '7');
        expect(stored()).toEqual(field.value(7, other));
        await tick();
        expect(unit().value).toBe(other);
      });
    }

    test('a unit chosen alone stays on screen when another field changes', async () => {
      await mount([field.brick(), input('text', 'string', 'name')]);
      choose(unit(), other);
      type(all('input[type="text"]')[0], 'Ada');
      await tick();
      expect(unit().value).toBe(other);
      type(number(), '12');
      expect(stored()).toEqual(field.value(12, other));
    });

    test('data set by the host brings back its own unit', async () => {
      await mount([field.brick()]);
      choose(unit(), other);
      await tick();
      el.data = { price: field.brick().id === 'money' ? { amount: 3, currency: third } : { value: 3, unit: third, base: 3 } };
      await tick();
      expect([number().value, unit().value]).toEqual(['3', third]);
      el.data = {};
      await tick();
      expect([number().value, unit().value]).toEqual(['', usual]);
      type(number(), '4');
      expect(stored()).toEqual(field.value(4, usual));
    });

    test('each row of a grid keeps its own unit', async () => {
      await mount([grid('lines', [field.brick()])], { lines: [{}, {}] });
      choose(all(field.unit, row(1))[0], other);
      await tick();
      type(all(field.number, row(0))[0], '1');
      type(all(field.number, row(1))[0], '2');
      expect(last?.lines).toEqual([{ price: field.value(1, usual) }, { price: field.value(2, other) }]);
    });
  });
}
