import { beforeAll, describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';

const tick = (ms = 40) => new Promise((resolve) => setTimeout(resolve, ms));

type Panel = HTMLElement & Record<string, unknown>;
let panel: Panel;
let last: Record<string, unknown> | undefined;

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
  (await import('../dist/components/fk-property-panel.js')).defineCustomElement();
  panel = document.createElement('fk-property-panel') as Panel;
  panel.path = '0.0';
  panel.locales = ['en'];
  panel.addEventListener('brickConfigsChange', (event) => {
    last = (event as CustomEvent).detail.configs;
  });
});

const open = async (type: string, id: string, configs: Record<string, unknown>) => {
  panel.brick = { type, id, name: id, configs: { key: 'a', ...configs } };
  if (!panel.isConnected) document.body.appendChild(panel);
  await tick();
};

const field = (label: string) =>
  [...panel.querySelectorAll('.fk-props__field')].find((el) => el.querySelector('.fk-props__label')?.textContent?.trim() === label);

const set = async (label: string, value: string | boolean) => {
  const control = field(label)!.querySelector('input, select, textarea') as HTMLInputElement;
  if (typeof value === 'boolean') control.checked = value;
  else control.value = value;
  control.dispatchEvent(new Event('input', { bubbles: true }));
  control.dispatchEvent(new Event('change', { bubbles: true }));
  await tick();
  return last;
};

describe('the settings of a content brick', () => {
  test('a heading has a level, a number, and a subtitle', async () => {
    await open('output', 'heading', { label: 'Identity', level: 2 });
    expect(await set('Heading level', '3')).toEqual({ level: 3 });
    expect(field('Subtitle')).toBeTruthy();
  });

  test('a content from before says it is plain text, and can be changed', async () => {
    await open('output', 'content', { content: 'a **b**' });
    const select = panel.querySelector('[data-setting="format"]') as HTMLSelectElement;
    expect(select.value).toBe('');
    select.value = 'markdown';
    select.dispatchEvent(new Event('change'));
    expect(last).toEqual({ format: 'markdown' });
    await open('output', 'content', { content: 'a', format: 'markdown' });
    select.value = '';
    select.dispatchEvent(new Event('change'));
    expect(last).toEqual({ format: undefined });
  });

  test('a decorative image asks for no alternative text', async () => {
    await open('output', 'image', { src: '', alt: '', decorative: false });
    const named = panel.querySelectorAll('.fk-props__field').length;
    await open('output', 'image', { src: '', alt: '', decorative: true });
    expect(panel.querySelectorAll('.fk-props__field').length).toBe(named - 1);
  });

  test('a notice has a title and four kinds', async () => {
    await open('output', 'alert', { label: '', content: '', variant: 'info' });
    expect([...(panel.querySelector('[data-setting="variant"]') as HTMLSelectElement).options].map((option) => option.value)).toEqual([
      'info', 'warning', 'success', 'danger',
    ]);
    expect(field('Title')).toBeTruthy();
    expect(field('Label')).toBeUndefined();
  });
});

describe('the settings of a choice', () => {
  test('a phone from before can take its country', async () => {
    await open('input', 'phone', { label: 'Phone' });
    const labels = () => [...panel.querySelectorAll('.fk-props__label')].map((el) => el.textContent?.trim());
    const before = labels();
    await open('input', 'phone', { label: 'Phone', countryPicker: true });
    const added = labels().filter((label) => !before.includes(label));
    expect(added).toHaveLength(3);
    expect(await set(added[1]!, 'bj; tg, zz')).toEqual({ countries: 'BJ, TG' });
  });

  test('stars stay between 2 and 10', async () => {
    await open('input', 'rating', { label: 'Rating', stars: 5 });
    const label = [...panel.querySelectorAll('.fk-props__label')].map((el) => el.textContent!.trim()).find((text) => /star/i.test(text))!;
    expect(await set(label, '40')).toEqual({ stars: 10 });
  });
});
