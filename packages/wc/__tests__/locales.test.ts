import { beforeAll, describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';

const tick = (ms = 80) => new Promise((resolve) => setTimeout(resolve, ms));

/** Waits until `found` gives something, as long as a slow machine needs, then gives it. */
async function until<T>(found: () => T | null | undefined | false, ms = 3000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const value = found();
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out waiting for the builder\n${state()}`);
    await tick(20);
  }
}

/** What the builder on the page holds, to say why a wait failed. */
function state(): string {
  const builder = document.querySelector('fk-form-builder') as (HTMLElement & Record<string, unknown>) | null;
  const panel = document.querySelector('fk-property-panel') as (HTMLElement & Record<string, unknown>) | null;
  const select = builder?.querySelector('select[data-edit-locale]') as HTMLSelectElement | null;
  return JSON.stringify({
    builder: !!builder,
    editLocale: builder?.editLocale,
    select: select?.value,
    locales: [...(select?.options ?? [])].map((o) => o.value),
    panel: panel && {
      upgraded: customElements.get('fk-property-panel') === panel.constructor,
      editLocale: panel.editLocale,
      sourceLocale: panel.sourceLocale,
      html: panel.innerHTML.slice(0, 400),
    },
    review: !!document.querySelector('fk-translation-review'),
    services: Object.keys(services() ?? {}),
  });
}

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
      name: 'Name',
      configs: { uid: 'n', key: 'name', label: { fr: 'Nom', en: 'Name' }, description: 'Votre nom complet' },
      validations: [{ validator: 'required', message: { fr: 'Le nom manque' } }],
    },
  ],
});

type Builder = HTMLElement & { spec?: unknown; locales?: string[] };
let wc: { setFkContentLocales: (locales: unknown[]) => void };
const SERVICES = Symbol.for('formkrafter.core.services');
const services = () => (globalThis as unknown as Record<symbol, Record<string, unknown>>)[SERVICES];

beforeAll(async () => {
  // Stencil keeps the window it first loaded in; when another test file of this
  // run made one already, the builder must live in that same window.
  const existing = (globalThis as Record<string, unknown>).window as Window | undefined;
  const window = existing ?? new Window({ url: 'http://localhost/' });
  for (const key of [
    'document', 'HTMLElement', 'Element', 'Node', 'customElements', 'CustomEvent', 'Event',
    'MutationObserver', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle',
    'navigator', 'location', 'CSSStyleSheet', 'ShadowRoot', 'DocumentFragment', 'KeyboardEvent', 'MouseEvent',
  ]) {
    const value = (window as unknown as Record<string, unknown>)[key];
    if (value !== undefined) (globalThis as Record<string, unknown>)[key] = value;
  }
  (globalThis as Record<string, unknown>).window = window;
  (await import('../dist/components/fk-form-builder.js')).defineCustomElement();
  wc = await import('../dist/components/index.js');
});

async function mount(): Promise<{ builder: Builder; changes: unknown[] }> {
  const builder = document.createElement('fk-form-builder') as Builder;
  builder.spec = spec();
  const changes: unknown[] = [];
  builder.addEventListener('specChange', (event) => changes.push((event as CustomEvent).detail.spec));
  document.body.appendChild(builder);
  await until(() => builder.querySelector('fk-form-render'));
  return { builder, changes };
}

const select = (builder: Element, attr: string) =>
  builder.querySelector(`select[${attr}]`) as HTMLSelectElement;

async function choose(el: HTMLSelectElement, value: string) {
  el.value = value;
  el.dispatchEvent(new Event('change'));
  await tick();
}

async function selectName(builder: Element) {
  builder
    .querySelector('fk-form-render')!
    .dispatchEvent(new CustomEvent('brickSelect', { detail: { path: '0.0' }, bubbles: true }));
  await until(() => builder.querySelector('fk-property-panel input'));
}

describe('a builder with the languages of the host', () => {
  test('three languages, named, with what each still lacks', async () => {
    wc.setFkContentLocales([
      { code: 'fr', name: 'Français' },
      { code: 'en', name: 'English' },
      { code: 'ee', name: 'Eʋegbe' },
    ]);
    const { builder } = await mount();
    const options = [...select(builder, 'data-edit-locale').options].map((o) => o.textContent);
    expect(options).toEqual(['Français', 'English', 'Eʋegbe']);
    // the source lacks nothing; each other language says what it still lacks
    expect(builder.querySelector('[data-missing]')).toBeNull();
    await choose(select(builder, 'data-edit-locale'), 'en');
    expect(builder.querySelector('[data-missing]')!.textContent).toBe('2 to translate');
    await choose(select(builder, 'data-edit-locale'), 'ee');
    expect(builder.querySelector('[data-missing]')!.textContent).toBe('3 to translate');
    builder.remove();
  });

  test('a text without translation shows as such, with its source', async () => {
    const { builder } = await mount();
    await choose(select(builder, 'data-edit-locale'), 'ee');
    await selectName(builder);
    const panel = builder.querySelector('fk-property-panel')!;
    await until(() => panel.querySelectorAll('[data-untranslated]').length >= 2);
    const inputs = [...panel.querySelectorAll('input.fk-props__input--untranslated')] as HTMLInputElement[];
    expect(inputs.map((i) => i.getAttribute('placeholder'))).toContain('Nom');
    expect(inputs.every((i) => i.value === '')).toBe(true);
    builder.remove();
  });

  test('a right-to-left language edits right to left', async () => {
    wc.setFkContentLocales([{ code: 'fr' }, { code: 'ar', name: 'العربية', dir: 'rtl' }]);
    const { builder } = await mount();
    await choose(select(builder, 'data-edit-locale'), 'ar');
    await selectName(builder);
    await until(() => builder.querySelector('fk-form-render')!.getAttribute('dir') === 'rtl');
    expect(builder.querySelector('fk-property-panel input[lang="ar"]')!.getAttribute('dir')).toBe('rtl');
    builder.remove();
  });
});

describe('translating a form', () => {
  test('a proposal to review: corrected, refused, nothing written before it is validated', async () => {
    wc.setFkContentLocales([{ code: 'fr' }, { code: 'en' }, { code: 'ee', name: 'Eʋegbe' }]);
    const asked: unknown[] = [];
    services().translationService = {
      async propose(request: { texts: { pointer: string; source: string }[] }) {
        asked.push(request);
        return {
          proposals: request.texts.map((t) => ({ pointer: t.pointer, text: `ee:${t.source}` })),
        };
      },
    };
    const { builder, changes } = await mount();
    await choose(select(builder, 'data-translate'), 'ee');
    const review = await until(() => builder.querySelector('fk-translation-review'));
    await until(() => review.querySelector('tr[data-pointer]'));
    expect((asked[0] as { targetLocale: string }).targetLocale).toBe('ee');
    // keys and values are never given to translate
    const sources = (asked[0] as { texts: { source: string }[] }).texts.map((t) => t.source);
    expect(sources).toEqual(['Nom', 'Votre nom complet', 'Le nom manque']);
    const rows = [...review.querySelectorAll('tr[data-pointer]')];
    expect(rows.map((r) => r.getAttribute('data-pointer'))).toEqual([
      '/children/0/configs/label',
      '/children/0/configs/description',
      '/children/0/validations/0/message',
    ]);
    expect(changes).toHaveLength(0);

    const label = rows[0].querySelector('textarea') as HTMLTextAreaElement;
    label.value = 'Ŋkɔ';
    label.dispatchEvent(new Event('input'));
    (rows[2].querySelector('input[data-refuse]') as HTMLInputElement).dispatchEvent(new Event('change'));
    await tick();
    expect(changes).toHaveLength(0);

    (review.querySelector('button[data-apply]') as HTMLButtonElement).click();
    await tick();
    expect(builder.querySelector('fk-translation-review')).toBeNull();
    expect(changes).toHaveLength(1);
    const field = (changes[0] as ReturnType<typeof spec>).children[0];
    expect(field.configs.label).toEqual({ fr: 'Nom', en: 'Name', ee: 'Ŋkɔ' });
    expect(field.configs.description).toEqual({ fr: 'Votre nom complet', ee: 'ee:Votre nom complet' });
    expect(field.validations[0].message).toEqual({ fr: 'Le nom manque' });
    expect(field.configs.key).toBe('name');
    builder.remove();
  });

  test('cancelling writes nothing', async () => {
    const { builder, changes } = await mount();
    await choose(select(builder, 'data-translate'), 'ee');
    (builder.querySelector('fk-translation-review button[data-cancel]') as HTMLButtonElement).click();
    await tick();
    expect(builder.querySelector('fk-translation-review')).toBeNull();
    expect(changes).toHaveLength(0);
    builder.remove();
    delete services().translationService;
  });
});
