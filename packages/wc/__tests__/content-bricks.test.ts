import { beforeAll, describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';

const tick = (ms = 120) => new Promise((resolve) => setTimeout(resolve, ms));

const spec = () => ({
  type: 'panel',
  id: 'column',
  name: 'Form',
  configs: { uid: 'root', key: 'form' },
  children: [
    { type: 'output', dataType: 'void', id: 'heading', name: 'Heading', configs: { uid: 'h', label: 'Identité', level: 3, description: 'Qui êtes-vous ?' } },
    {
      type: 'output',
      dataType: 'void',
      id: 'content',
      name: 'Content',
      configs: { uid: 'c', content: 'Lire **attentivement** les [conditions](https://ex.org/cgu).\n- CNI\n- Photo\n<script>alert(1)</script> [x](javascript:alert(1))' },
    },
    { type: 'output', dataType: 'void', id: 'alert', name: 'Notice', configs: { uid: 'a', label: 'Délai', content: 'Réponse sous 48 h.', variant: 'warning' } },
    { type: 'output', dataType: 'void', id: 'image', name: 'Image', configs: { uid: 'i1', src: 'https://ex.org/logo.png', alt: 'Logo', width: '120', description: 'Légende' } },
    { type: 'output', dataType: 'void', id: 'image', name: 'Image', configs: { uid: 'i2', src: 'javascript:alert(1)', alt: 'X' } },
    { type: 'output', dataType: 'void', id: 'divider', name: 'Divider', configs: { uid: 'd' } },
    { type: 'input', dataType: 'number', id: 'rating', name: 'Rating', configs: { uid: 'r', key: 'note', label: 'Note', stars: 5 } },
    { type: 'input', dataType: 'boolean', id: 'yes-no', name: 'Yes / No', configs: { uid: 'y', key: 'majeur', label: 'Majeur ?', yesLabel: 'Oui', noLabel: 'Non' } },
    {
      type: 'input',
      dataType: 'boolean',
      id: 'consent',
      name: 'Consent',
      configs: { uid: 'k', key: 'cgu', label: 'J’accepte les [CGU](/cgu)', content: 'Vos données servent **uniquement** à ce dossier.' },
      validations: [{ validator: 'required' }],
    },
    { type: 'input', dataType: 'string', id: 'country', name: 'Country', configs: { uid: 'p', key: 'pays', label: 'Pays', countries: 'BJ, TG, FR', preferredCountries: 'TG' } },
    {
      type: 'input',
      dataType: 'string',
      id: 'phone',
      name: 'Phone',
      configs: { uid: 't', key: 'tel', label: 'Téléphone', countryPicker: true, defaultCountry: 'BJ', countries: '', preferredCountries: 'BJ, FR' },
    },
    { type: 'input', dataType: 'string', id: 'phone', name: 'Phone', configs: { uid: 't2', key: 'fixe', label: 'Fixe', mask: '' } },
  ],
});

type RenderEl = HTMLElement & { spec: unknown; locale?: string };

let el: RenderEl;
let last: Record<string, unknown> | undefined;
let validity: { valid: boolean; errors: unknown } | undefined;

beforeAll(async () => {
  const window = new Window({ url: 'http://localhost/' });
  for (const key of [
    'document', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLSelectElement', 'Element', 'Node', 'customElements', 'CustomEvent',
    'Event', 'KeyboardEvent', 'MouseEvent', 'MutationObserver', 'requestAnimationFrame', 'cancelAnimationFrame',
    'getComputedStyle', 'navigator', 'location', 'CSSStyleSheet', 'ShadowRoot', 'DocumentFragment',
  ]) {
    const value = (window as unknown as Record<string, unknown>)[key];
    if (value !== undefined) (globalThis as Record<string, unknown>)[key] = value;
  }
  (globalThis as Record<string, unknown>).window = window;
  (await import('../dist/components/fk-form-render.js')).defineCustomElement();

  el = document.createElement('fk-form-render') as RenderEl;
  el.locale = 'fr';
  el.spec = spec();
  document.body.appendChild(el);
  el.addEventListener('formDataChange', (event) => {
    last = (event as CustomEvent).detail?.data;
  });
  el.addEventListener('validityChange', (event) => {
    validity = (event as CustomEvent).detail;
  });
  await tick(250);
});

describe('content bricks', () => {
  test('a heading renders at its level with its subtitle', () => {
    const title = el.querySelector('.fk-heading h3');
    expect(title?.textContent).toBe('Identité');
    expect(el.querySelector('.fk-heading__subtitle')?.textContent).toBe('Qui êtes-vous ?');
  });

  test('content renders limited markdown and never raw HTML', () => {
    const content = el.querySelector('.fk-content') as HTMLElement;
    expect(content.querySelector('strong')?.textContent).toBe('attentivement');
    const link = content.querySelector('a') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('https://ex.org/cgu');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect([...content.querySelectorAll('li')].map((item) => item.textContent)).toEqual(['CNI', 'Photo']);
    expect(content.querySelector('script')).toBeNull();
    expect(content.textContent).toContain('<script>alert(1)</script>');
    expect(content.querySelectorAll('a').length).toBe(1);
  });

  test('a notice carries its style and stays a note', () => {
    const notice = el.querySelector('.fk-alert') as HTMLElement;
    expect(notice.classList.contains('fk-alert--warning')).toBe(true);
    expect(notice.getAttribute('role')).toBe('note');
    expect(notice.querySelector('.fk-alert__title')?.textContent).toBe('Délai');
    expect(notice.textContent).toContain('Réponse sous 48 h.');
  });

  test('images keep safe sources only, with their alt text and caption', () => {
    const images = [...el.querySelectorAll('.fk-image')];
    const img = images[0].querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('https://ex.org/logo.png');
    expect(img.getAttribute('alt')).toBe('Logo');
    expect(img.getAttribute('style')).toContain('120px');
    expect(images[0].querySelector('figcaption')?.textContent).toBe('Légende');
    expect(images[1].querySelector('img')).toBeNull();
  });

  test('a divider renders a rule', () => {
    expect(el.querySelector('.fk-divider hr')).toBeTruthy();
  });
});

describe('rating, yes/no, consent and country', () => {
  test('a star records its number', async () => {
    const stars = [...el.querySelectorAll('.fk-rating input')] as HTMLInputElement[];
    expect(stars.length).toBe(5);
    expect(stars[3].getAttribute('aria-label')).toBe('4 out of 5');
    stars[3].click();
    await tick();
    expect(last?.note).toBe(4);
    expect(el.querySelectorAll('.fk-rating__star--on').length).toBe(4);
  });

  test('yes / no records a boolean with custom labels', async () => {
    const choices = [...el.querySelectorAll('.fk-yes-no__choice')];
    expect(choices.map((choice) => choice.textContent)).toEqual(['Oui', 'Non']);
    (choices[1].querySelector('input') as HTMLInputElement).click();
    await tick();
    expect(last?.majeur).toBe(false);
  });

  test('a required consent blocks the form until accepted', async () => {
    const consent = el.querySelector('.fk-consent') as HTMLElement;
    expect(consent.querySelector('.fk-consent__text strong')?.textContent).toBe('uniquement');
    expect(consent.querySelector('label a')?.getAttribute('href')).toBe('/cgu');
    expect(validity?.valid).toBe(false);
    const box = consent.querySelector('input[type="checkbox"]') as HTMLInputElement;
    box.click();
    await tick();
    expect(last?.cgu).toBe(true);
  });

  test('a country is picked by name and stored as its ISO code', async () => {
    const field = [...el.querySelectorAll('.fk-field')].find((node) => node.textContent?.includes('Pays')) as HTMLElement;
    (field.querySelector('.fk-select__trigger') as HTMLElement).click();
    await tick();
    const options = [...field.querySelectorAll('.fk-select__option')].map((option) => option.textContent?.trim());
    expect(options).toEqual(['🇹🇬 Togo', '🇧🇯 Bénin', '🇫🇷 France']);
    (field.querySelectorAll('.fk-select__option')[1] as HTMLElement).click();
    await tick();
    expect(last?.pays).toBe('BJ');
  });
});

describe('phone with country code', () => {
  test('the country select lists preferred countries first, default selected', () => {
    const select = el.querySelector('.fk-phone__country') as HTMLSelectElement;
    const labels = [...select.options].map((option) => option.textContent);
    expect(labels[0]).toBe('🇧🇯 Bénin (+229)');
    expect(labels[1]).toBe('🇫🇷 France (+33)');
    expect(select.options.length).toBeGreaterThan(240);
    expect(select.value).toBe('BJ');
  });

  test('the national number is stored in international form', async () => {
    const input = el.querySelector('.fk-phone__number') as HTMLInputElement;
    input.value = '01 97 12 34 56';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await tick();
    expect(last?.tel).toBe('+2290197123456');
  });

  test('changing the country rewrites the code', async () => {
    const select = el.querySelector('.fk-phone__country') as HTMLSelectElement;
    const input = el.querySelector('.fk-phone__number') as HTMLInputElement;
    input.value = '06 12 34 56 78';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    select.value = 'FR';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await tick();
    expect(last?.tel).toBe('+33612345678');
  });

  test('a phone without countryPicker keeps the plain input', () => {
    const fields = [...el.querySelectorAll('.fk-field')].filter((node) => node.textContent?.includes('Fixe'));
    expect(fields[0]?.querySelector('.fk-phone')).toBeNull();
    expect(fields[0]?.querySelector('input[type="tel"]')).toBeTruthy();
  });
});
