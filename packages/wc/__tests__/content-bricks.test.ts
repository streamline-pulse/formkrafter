import { beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';

const tick = (ms = 80) => new Promise((resolve) => setTimeout(resolve, ms));

type RenderEl = HTMLElement & {
  spec?: unknown;
  data?: Record<string, unknown>;
  locale?: string;
  validate: () => Promise<{ valid: boolean; errors: Record<string, string> }>;
};

let el: RenderEl;
let last: Record<string, unknown> | undefined;

const output = (id: string, configs: Record<string, unknown>) => ({ type: 'output', dataType: 'void', id, name: id, configs });
const input = (id: string, dataType: string, configs: Record<string, unknown> = {}, more: object = {}) => ({
  type: 'input',
  dataType,
  id,
  name: id,
  configs: { key: 'a', label: 'Question', ...configs },
  ...more,
});
const required = { validations: [{ validator: 'required' }] };

const mount = async (children: unknown[], props: Partial<RenderEl> = {}) => {
  el = document.createElement('fk-form-render') as RenderEl;
  Object.assign(el, props);
  el.spec = { type: 'panel', id: 'column', name: 'Form', configs: {}, children };
  el.addEventListener('formDataChange', (event) => {
    last = structuredClone((event as CustomEvent<{ data: Record<string, unknown> }>).detail.data);
  });
  document.body.appendChild(el);
  await tick();
};

const one = <T extends Element = HTMLElement>(selector: string) => el.querySelector(selector) as unknown as T;
const all = <T extends Element = HTMLElement>(selector: string) => [...el.querySelectorAll(selector)] as unknown as T[];

beforeAll(async () => {
  const window = new Window({ url: 'http://localhost/' });
  for (const key of [
    'document', 'HTMLElement', 'Element', 'Node', 'customElements', 'CustomEvent', 'Event', 'MutationObserver',
    'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'navigator', 'location', 'CSSStyleSheet',
    'ShadowRoot', 'DocumentFragment', 'KeyboardEvent', 'MouseEvent', 'DOMParser',
  ]) {
    const value = (window as unknown as Record<string, unknown>)[key];
    if (value !== undefined) (globalThis as Record<string, unknown>)[key] = value;
  }
  (globalThis as Record<string, unknown>).window = window;
  (await import('../dist/components/fk-form-render.js')).defineCustomElement();
});

beforeEach(() => {
  document.body.innerHTML = '';
  last = undefined;
});

describe('content', () => {
  const text = 'Read **this**\n\n- one\n<b>x</b>';

  test('a form written before the formats shows as it did: plain text, line by line', async () => {
    await mount([output('content', { content: text })]);
    expect(all('.fk-content > *').map((line) => [line.tagName, line.textContent])).toEqual([
      ['P', 'Read **this**'],
      ['P', ''],
      ['P', '- one'],
      ['P', '<b>x</b>'],
    ]);
  });

  test('markdown: bold, lists and links, and markup stays text', async () => {
    await mount([output('content', { format: 'markdown', content: `${text}\n[terms](https://example.org/terms) [call](tel:+229) [no](javascript:alert(1))` })]);
    expect(one('.fk-content strong').textContent).toBe('this');
    expect(all('.fk-content li').map((item) => item.textContent)).toEqual(['one']);
    expect(one('.fk-content b')).toBeNull();
    expect(all('.fk-content a').map((link) => [link.getAttribute('href'), link.getAttribute('target'), link.getAttribute('rel')])).toEqual([
      ['https://example.org/terms', '_blank', 'noopener noreferrer'],
      ['tel:+229', null, null],
    ]);
    expect(one('.fk-content').textContent).not.toContain('javascript');
  });

  test('html stays cleaned', async () => {
    await mount([output('content', { format: 'html', content: '<h2>Title</h2><script>x()</script>' })]);
    expect(one('.fk-content--html h2').textContent).toBe('Title');
    expect(one('script')).toBeNull();
  });
});

describe('heading, notice, image and divider', () => {
  test('a heading has its level and its subtitle', async () => {
    await mount([output('heading', { label: 'You', level: 3, description: 'Who you are' }), output('heading', { label: 'Odd', level: 9 })]);
    expect(one('h3').textContent).toBe('You');
    expect(one('.fk-heading__subtitle').textContent).toBe('Who you are');
    expect(one('h4').textContent).toBe('Odd');
  });

  test('a notice says its kind, seen when it has no title, heard when it has one', async () => {
    await mount([output('alert', { variant: 'warning', content: '**Soon**' }), output('alert', { variant: 'danger', label: 'Fraud', content: 'x' }), output('alert', { variant: 'other', content: 'x' })]);
    const titles = all('.fk-alert__title');
    expect(titles.map((title) => title.textContent)).toEqual(['Warning', 'Danger Fraud', 'Information']);
    expect(titles[1].querySelector('.fk-visually-hidden')?.textContent?.trim()).toBe('Danger');
    expect(all('.fk-alert').map((notice) => notice.getAttribute('role'))).toEqual(['note', 'note', 'note']);
    expect(one('.fk-alert strong').textContent).toBe('Soon');
    expect(all('.fk-alert__icon svg').every((icon) => icon.getAttribute('aria-hidden') === 'true')).toBe(true);
  });

  test('an image has its text, or none when it is decorative; an unsafe source shows nothing', async () => {
    await mount([
      output('image', { src: 'https://example.org/a.png', alt: 'A map', width: '120', description: 'The town' }),
      output('image', { src: '/b.png', alt: 'Ignored', decorative: true, width: 'expression(1)' }),
      output('image', { src: 'javascript:alert(1)', alt: 'x' }),
    ]);
    const images = all<HTMLImageElement>('img');
    expect(images.map((image) => [image.getAttribute('src'), image.getAttribute('alt')])).toEqual([
      ['https://example.org/a.png', 'A map'],
      ['/b.png', ''],
    ]);
    expect(images.map((image) => image.style.width)).toEqual(['120px', 'auto']);
    expect(one('figcaption').textContent).toBe('The town');
    expect(all('.fk-image').length).toBe(3);
  });

  test('a divider is a rule', async () => {
    await mount([output('divider', {})]);
    expect(one('hr.fk-divider')).toBeTruthy();
  });
});

describe('rating, yes / no and consent', () => {
  test('a star stores its number, and an optional rating is cleared', async () => {
    await mount([input('rating', 'number', { stars: 4 })]);
    const stars = () => all<HTMLInputElement>('.fk-rating input');
    expect(stars().map((star) => star.getAttribute('aria-label'))).toEqual(['1 out of 4', '2 out of 4', '3 out of 4', '4 out of 4']);
    stars()[2].click();
    await tick();
    expect(last).toEqual({ a: 3 });
    expect(all('.fk-rating__star--on').length).toBe(3);
    one('.fk-rating__clear').click();
    await tick();
    expect(last).toEqual({});
    expect(one('.fk-rating__clear')).toBeNull();
  });

  test('a required or locked rating has nothing to clear', async () => {
    await mount([input('rating', 'number', { stars: 5 }, required)], { data: { a: 2 } });
    expect(one('.fk-rating__clear')).toBeNull();
    expect(one('[role=radiogroup]').getAttribute('aria-required')).toBe('true');
  });

  test('no is an answer, and the rows of a table do not share theirs', async () => {
    const grid = { type: 'collection', dataType: 'array', id: 'data-grid', name: 'Rows', configs: { key: 'rows', label: 'Rows' }, children: [input('yes-no', 'boolean', { noLabel: 'Never' })] };
    await mount([input('yes-no', 'boolean', { noLabel: 'Never' }, required), grid], { data: { rows: [{}, {}] } });
    const choices = all('.fk-yes-no__choice');
    expect(choices.slice(0, 2).map((choice) => choice.textContent)).toEqual(['Yes', 'Never']);
    choices[1].querySelector('input')!.click();
    await tick();
    expect(last?.a).toBe(false);
    expect((await el.validate()).valid).toBe(true);
    const names = all<HTMLInputElement>('.fk-yes-no input').map((radio) => radio.name);
    expect(new Set(names).size).toBe(3);
  });

  test('a required consent is refused until it is ticked, even unticked again', async () => {
    await mount([input('consent', 'boolean', { label: 'I accept the [terms](/terms)', content: 'Your data is kept **one year**.' }, required)]);
    expect(one('.fk-consent__text strong').textContent).toBe('one year');
    expect(one('.fk-consent label a').getAttribute('href')).toBe('/terms');
    const box = one<HTMLInputElement>('.fk-consent input');
    expect((await el.validate()).errors).toEqual({ a: 'You must accept to continue' });
    box.click();
    await tick();
    expect(last).toEqual({ a: true });
    expect((await el.validate()).valid).toBe(true);
    box.click();
    await tick();
    expect((await el.validate()).valid).toBe(false);
  });
});

describe('country', () => {
  test('is chosen by its name and stored as its code', async () => {
    await mount([input('country', 'string', { countries: 'BJ, TG, FR', preferredCountries: 'TG' })], { locale: 'fr' });
    one('.fk-select__trigger').click();
    await tick();
    expect(all('.fk-select__option-label').map((option) => option.textContent)).toEqual(['Togo', 'Bénin', 'France']);
    all('.fk-select__option')[1].click();
    await tick();
    expect(last).toEqual({ a: 'BJ' });
  });

  test('is searched without its accents', async () => {
    await mount([input('country', 'string')], { locale: 'fr' });
    one('.fk-select__trigger').click();
    await tick();
    const search = one<HTMLInputElement>('.fk-select__search');
    const found = async (query: string) => {
      search.value = query;
      search.dispatchEvent(new Event('input', { bubbles: true }));
      await tick();
      return all('.fk-select__option-label').map((option) => option.textContent);
    };
    expect(await found('benin')).toEqual(['Bénin']);
    expect(await found("cote d'iv")).toEqual(['Côte d’Ivoire']);
  });
});

describe('phone with its country', () => {
  const country = () => one<HTMLSelectElement>('.fk-phone__country');
  const number = () => one<HTMLInputElement>('.fk-phone__number');
  const type = async (value: string) => {
    number().value = value;
    number().dispatchEvent(new Event('input', { bubbles: true }));
    await tick();
  };
  const choose = async (code: string) => {
    country().value = code;
    country().dispatchEvent(new Event('change', { bubbles: true }));
    await tick();
  };
  const phone = (configs: object = {}, more: object = {}) => input('phone', 'string', { countryPicker: true, ...configs }, more);

  test('stores an international number, and follows the country', async () => {
    await mount([phone({ defaultCountry: 'BJ', preferredCountries: 'BJ, FR' })], { locale: 'fr' });
    expect([...country().options].slice(1, 3).map((option) => option.textContent)).toEqual(['Bénin (+229)', 'France (+33)']);
    expect(country().value).toBe('BJ');
    await type('01 97 12 34 56');
    expect(last).toEqual({ a: '+2290197123456' });
    expect(number().value).toBe('01 97 12 34 56');
    await type('06 12 34 56 78');
    await choose('FR');
    expect(last).toEqual({ a: '+33612345678' });
    await type('');
    expect(last).toEqual({});
    expect(country().value).toBe('FR');
  });

  test('without a country, the number is refused rather than guessed', async () => {
    await mount([phone()]);
    expect(country().value).toBe('');
    await type('0197123456');
    expect((await el.validate()).errors).toEqual({ a: 'Invalid phone number' });
    await choose('BJ');
    expect(last).toEqual({ a: '+2290197123456' });
    expect((await el.validate()).valid).toBe(true);
  });

  test('a number pasted with its dial code brings its country', async () => {
    await mount([phone({ defaultCountry: 'FR' })]);
    await type('00229 01 97 12 34 56');
    expect(country().value).toBe('BJ');
    expect(last).toEqual({ a: '+2290197123456' });
    number().dispatchEvent(new Event('blur'));
    await tick();
    expect(number().value).toBe('0197123456');
  });

  test('a stored number shows its country, even one no longer offered; a new value replaces it', async () => {
    await mount([phone({ countries: 'BJ, TG' })], { data: { a: '+33612345678' } });
    expect([country().value, number().value]).toEqual(['FR', '612345678']);
    expect((await el.validate()).errors).toEqual({ a: 'Choose a country from the list' });
    el.data = { a: '+22897123456' };
    await tick();
    expect([country().value, number().value]).toEqual(['TG', '97123456']);
  });

  test('a phone written before the picker stays one free text', async () => {
    await mount([input('phone', 'string', { mask: '' })], { data: { a: '97 12' } });
    expect(one('fk-phone-input')).toBeNull();
    expect(one<HTMLInputElement>('input[type=tel]').value).toBe('97 12');
  });
});
