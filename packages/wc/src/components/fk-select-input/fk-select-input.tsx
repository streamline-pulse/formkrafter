import { Component, Element, Event, Prop, State, Watch, h } from '@stencil/core';
import type { EventEmitter } from '@stencil/core';
import { evalBrickCode, resolveOptionsRef, services } from '@streamline-pulse/formkrafter-core';
import { normalizeOptions } from '../../utils/options';
import {
  appendSearchParam,
  interpolateTemplate,
  parseHeaderLines,
} from '../../utils/remote';
import type { SelectOption } from '../../utils/options';
import { fkT } from '../../i18n/i18n';
import { fkIcon } from '../../utils/icons';

let selectInstanceCounter = 0;

// `configs.searchable: "auto"` shows the search box above this many options.
const SEARCH_THRESHOLD = 7;

// "benin" finds "Bénin", and a straight apostrophe the typographic one.
const searchable = (text: string): string =>
  text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u2019/g, "'").toLowerCase();

@Component({
  tag: 'fk-select-input',
  styleUrl: 'fk-select-input.css',
  scoped: true,
})
export class FkSelectInput {
  @Element() host!: HTMLElement;

  @Prop() configs?: Record<string, unknown>;
  @Prop() value?: string | string[];
  /** Reads the value the form holds now, ahead of `value` until the next render. */
  @Prop() currentValue?: () => unknown;
  @Prop() disabled = false;
  @Prop() multiple = false;
  @Prop() invalid = false;
  // A required single select has no clear button unless `configs.clearable` says so.
  @Prop() required = false;
  @Prop() dataMap?: Record<string, unknown>;
  // The visible label lives in the brick's field wrapper, which a
  // role="combobox" div cannot be associated with — the name must be
  // carried explicitly.
  @Prop() accessibleLabel?: string;

  @Event() selectValueChange!: EventEmitter<string | string[] | undefined>;

  @State() open = false;
  @State() query = '';
  @State() activeIndex = 0;

  private instanceId = `fk-select-${++selectInstanceCounter}`;
  private triggerEl?: HTMLElement;

  private lastRemoteSignature?: string;
  private lastCatalogRef?: string;
  private searchTimer?: ReturnType<typeof setTimeout>;
  @State() remoteOptions: unknown[] = [];
  @State() remoteError?: string;
  @State() catalogOptions: unknown = [];
  @State() catalogError?: string;

  componentWillLoad() {
    return Promise.all([this.resolveRemote(), this.resolveCatalog()]);
  }

  disconnectedCallback() {
    this.unbindOutsideClick();
  }

  @Watch('configs')
  onConfigsChange() {
    this.resolveRemote();
    this.resolveCatalog();
  }

  @Watch('dataMap')
  onDataMapChange() {
    this.resolveRemote();
    this.resolveCatalog();
  }

  private searchParam(): string | undefined {
    return (this.configs?.searchParam as string) || undefined;
  }

  private remoteUrl(): string | undefined {
    const raw = this.configs?.optionsUrl as string | undefined;
    if (!raw) return undefined;

    let url = interpolateTemplate(raw, this.dataMap);
    const param = this.searchParam();
    if (param) url = appendSearchParam(url, param, this.query.trim());

    return url;
  }

  private outsideClick = (event: MouseEvent) => {
    // Inside a shadow root the document sees the shadow host as the target.
    if (!event.composedPath().includes(this.host)) this.close();
  };

  private bindOutsideClick() {
    document.addEventListener('mousedown', this.outsideClick);
  }

  private unbindOutsideClick() {
    document.removeEventListener('mousedown', this.outsideClick);
  }

  private toggleOpen() {
    if (this.disabled) return;
    if (this.open) this.close();
    else this.openDropdown();
  }

  private openDropdown() {
    if (this.disabled || this.open) return;

    this.open = true;
    this.query = '';
    // A list that could not be read is asked for again when somebody wants it.
    if (this.remoteError) void this.resolveRemote(true);
    if (this.catalogError) void this.resolveCatalog(true);

    const selected = this.selectedValues();
    const options = this.offered(this.resolve().options);
    const selectedIndex = options.findIndex((option) =>
      selected.includes(option.value)
    );
    this.activeIndex = selectedIndex >= 0 ? selectedIndex : 0;

    this.bindOutsideClick();
  }

  private close(refocusTrigger = false) {
    this.open = false;
    this.unbindOutsideClick();
    if (refocusTrigger) this.triggerEl?.focus();
  }

  private moveActive(delta: number, count: number) {
    if (!count) return;
    this.activeIndex = (this.activeIndex + delta + count) % count;
    this.scrollActiveIntoView();
  }

  private scrollActiveIntoView() {
    requestAnimationFrame(() => {
      const active = this.host.querySelector(
        `#${this.instanceId}-opt-${this.activeIndex}`
      ) as HTMLElement | null;
      active?.scrollIntoView?.({ block: 'nearest' });
    });
  }

  // `true`/`false` force the search box; `"auto"` (the default) shows it above
  // SEARCH_THRESHOLD options, and always when the server does the search.
  private isSearchable(options: SelectOption[]): boolean {
    const searchable = this.configs?.searchable;
    if (searchable === true || searchable === 'true') return true;
    if (searchable === false || searchable === 'false') return false;
    if (this.source() === 'remote' && this.searchParam()) return true;
    return options.length > SEARCH_THRESHOLD;
  }

  private isClearable(): boolean {
    const clearable = this.configs?.clearable;
    if (clearable === true || clearable === 'true') return true;
    if (clearable === false || clearable === 'false') return false;
    return !this.required;
  }

  private onTriggerKeyDown = (event: KeyboardEvent) => {
    if (this.disabled) return;

    // Without a search box the trigger keeps the focus and drives the list.
    if (this.open) {
      const options = this.offered(this.resolve().options);
      if (!this.isSearchable(options)) {
        this.onListKeyDown(event, options);
        return;
      }
    }

    if (['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      this.openDropdown();
    } else if (event.key === 'Escape' && this.open) {
      event.preventDefault();
      this.close();
    }
  };

  private onListKeyDown(event: KeyboardEvent, options: SelectOption[]) {
    if (event.key === ' ') {
      event.preventDefault();
      const option = options[this.activeIndex];
      if (option) this.pick(option);
      return;
    }

    // Typing a letter moves to the next option that starts with it.
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const letter = searchable(event.key);
      const count = options.length;
      for (let step = 1; step <= count; step++) {
        const index = (this.activeIndex + step) % count;
        if (searchable(options[index].label).startsWith(letter)) {
          this.activeIndex = index;
          this.scrollActiveIntoView();
          break;
        }
      }
      return;
    }

    this.onSearchKeyDown(event, options);
  }

  private onSearchKeyDown(event: KeyboardEvent, filtered: SelectOption[]) {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        this.moveActive(1, filtered.length);
        break;
      case 'ArrowUp':
        event.preventDefault();
        this.moveActive(-1, filtered.length);
        break;
      case 'Home':
        event.preventDefault();
        this.activeIndex = 0;
        this.scrollActiveIntoView();
        break;
      case 'End':
        event.preventDefault();
        this.activeIndex = Math.max(filtered.length - 1, 0);
        this.scrollActiveIntoView();
        break;
      case 'Enter': {
        event.preventDefault();
        const option = filtered[this.activeIndex] ?? filtered[0];
        if (option) this.pick(option);
        break;
      }
      case 'Escape':
        event.preventDefault();
        this.close(true);
        break;
      case 'Tab':
        this.close();
        break;
    }
  }

  private source(): string {
    return (this.configs?.optionsSource as string) ?? 'static';
  }

  private async resolveRemote(force = false) {
    if (this.source() !== 'remote') return;

    const url = this.remoteUrl();
    if (!url) {
      this.remoteOptions = [];
      return;
    }

    const headers = parseHeaderLines(this.configs?.optionsHeaders, this.dataMap);
    const signature = `${url}|${JSON.stringify(headers ?? {})}`;
    if (!force && signature === this.lastRemoteSignature) return;
    this.lastRemoteSignature = signature;

    try {
      this.remoteError = undefined;
      const path = this.configs?.optionsPath as string | undefined;
      const options = await services.dataSourceService.fetchOptions(
        url,
        headers || path ? { ...(headers ? { headers } : {}), ...(path ? { path } : {}) } : undefined
      );
      if (signature === this.lastRemoteSignature) this.remoteOptions = options;
    } catch (error) {
      if (signature !== this.lastRemoteSignature) return;
      this.remoteOptions = [];
      this.remoteError = error instanceof Error ? error.message : String(error);
    }
  }

  private async resolveCatalog(force = false) {
    if (this.source() !== 'catalog') return;

    // A ref may follow other answers: `towns?region={region}`.
    const raw = (this.configs?.optionsRef as string) || '';
    const ref = raw ? resolveOptionsRef(raw, this.dataMap) : '';
    if (!ref) {
      this.lastCatalogRef = undefined;
      this.catalogOptions = [];
      return;
    }

    if (!force && ref === this.lastCatalogRef) return;
    this.lastCatalogRef = ref;

    try {
      this.catalogError = undefined;
      const options = await services.optionSourceService.fetchOptions(ref);
      // The answers moved on meanwhile: the list of the present ones is on its way.
      if (ref === this.lastCatalogRef) this.catalogOptions = options;
    } catch (error) {
      if (ref !== this.lastCatalogRef) return;
      this.catalogOptions = [];
      this.catalogError =
        error instanceof Error ? error.message : String(error);
    }
  }

  private onSearchInput(value: string) {
    this.query = value;

    if (this.source() !== 'remote' || !this.searchParam()) return;

    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.resolveRemote(), 250);
  }

  private resolve(): { options: SelectOption[]; error?: string } {
    const labelKey = (this.configs?.labelKey as string) || undefined;
    const valueKey = (this.configs?.valueKey as string) || undefined;

    switch (this.source()) {
      case 'remote':
        return {
          options: normalizeOptions(this.remoteOptions, labelKey, valueKey),
          error: this.remoteError,
        };
      case 'catalog':
        return {
          options: normalizeOptions(this.catalogOptions, labelKey, valueKey),
          error: this.catalogError,
        };
      case 'dataMap': {
        const path = this.configs?.optionsPath as string | undefined;
        return {
          options: normalizeOptions(
            path ? this.dataMap?.[path] : [],
            labelKey,
            valueKey
          ),
        };
      }
      case 'js': {
        const code = this.configs?.optionsCode as string | undefined;
        if (!code) return { options: [] };

        const result = evalBrickCode(code, this.dataMap);
        if (result instanceof Error) {
          return { options: [], error: result.message };
        }

        return { options: normalizeOptions(result, labelKey, valueKey) };
      }
      default:
        return {
          options: normalizeOptions(this.configs?.options, labelKey, valueKey),
        };
    }
  }

  private selectedValues(): string[] {
    if (this.multiple) {
      return Array.isArray(this.value) ? this.value : [];
    }

    return typeof this.value === 'string' && this.value !== '' ? [this.value] : [];
  }

  /** The choices to pick from: one no longer offered stays only where it was chosen before. */
  private offered(options: SelectOption[]): SelectOption[] {
    const selected = this.selectedValues();
    return options.filter((option) => !option.retired || selected.includes(option.value));
  }

  private labelOf(value: string, options: SelectOption[]): string {
    return options.find((option) => option.value === value)?.label ?? value;
  }

  // A second choice can come before a render: it adds to what the form holds.
  private heldValues(): string[] {
    const value = this.currentValue ? this.currentValue() : this.value;
    return Array.isArray(value) ? (value as string[]) : [];
  }

  private pick(option: SelectOption) {
    if (this.multiple) {
      const selected = this.heldValues();
      const next = selected.includes(option.value)
        ? selected.filter((value) => value !== option.value)
        : [...selected, option.value];

      this.selectValueChange.emit(next.length ? next : undefined);
      return;
    }

    this.selectValueChange.emit(option.value);
    this.close(true);
  }

  private unpick(value: string) {
    const next = this.heldValues().filter((entry) => entry !== value);
    this.selectValueChange.emit(next.length ? next : undefined);
  }

  private filteredOptions(options: SelectOption[]): SelectOption[] {
    if (this.source() === 'remote' && this.searchParam()) return options;

    const query = searchable(this.query.trim());
    if (!query) return options;

    return options.filter((option) => searchable(option.label).includes(query));
  }

  render() {
    const { options, error } = this.resolve();
    const selected = this.selectedValues();
    const offered = this.offered(options);
    const searchable = this.isSearchable(offered);
    const filtered = searchable ? this.filteredOptions(offered) : offered;
    const activeId =
      this.open && filtered.length
        ? `${this.instanceId}-opt-${Math.min(this.activeIndex, filtered.length - 1)}`
        : undefined;

    return (
      <div class={{ 'fk-select': true, 'fk-select--disabled': this.disabled }}>
        <div
          class={{ 'fk-select__trigger': true, 'fk-select__trigger--open': this.open }}
          role="combobox"
          tabIndex={this.disabled ? undefined : 0}
          aria-label={this.accessibleLabel}
          aria-expanded={this.open ? 'true' : 'false'}
          aria-haspopup="listbox"
          aria-controls={`${this.instanceId}-listbox`}
          aria-disabled={this.disabled ? 'true' : undefined}
          aria-invalid={this.invalid ? 'true' : undefined}
          aria-required={this.required ? 'true' : undefined}
          aria-activedescendant={searchable ? undefined : activeId}
          ref={(element) => (this.triggerEl = element)}
          onKeyDown={this.onTriggerKeyDown}
          onClick={(event) => {
            event.preventDefault();
            this.toggleOpen();
          }}
        >
          <div class="fk-select__values">
            {selected.length === 0 ? (
              <span class="fk-select__placeholder">
                {String(this.configs?.placeholder ?? '')}
              </span>
            ) : this.multiple ? (
              selected.map((value) => (
                <span class="fk-select__chip" key={value}>
                  {this.labelOf(value, options)}
                  <button
                    type="button"
                    class="fk-select__chip-remove"
                    aria-label={`${fkT('select.clear')} — ${this.labelOf(value, options)}`}
                    disabled={this.disabled}
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      this.unpick(value);
                    }}
                  >
                    ✕
                  </button>
                </span>
              ))
            ) : (
              <span class="fk-select__value" title={this.labelOf(selected[0], options)}>
                {this.labelOf(selected[0], options)}
              </span>
            )}
          </div>
          {!this.multiple && selected.length > 0 && !this.disabled && this.isClearable() ? (
            <button
              type="button"
              class="fk-select__clear"
              title={fkT('select.clear')}
              aria-label={fkT('select.clear')}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                this.selectValueChange.emit(undefined);
              }}
            >
              ✕
            </button>
          ) : null}
          <span class="fk-select__caret" aria-hidden="true">
            {fkIcon('chevronDown')}
          </span>
        </div>

        {/* No tab stop in the list (a scrolling box is one in Chrome): Tab pressed while it closes would lose the focus in it. */}
        {this.open ? (
          <div class="fk-select__dropdown">
            {searchable ? (
              <input
                class="fk-select__search"
                tabIndex={-1}
                type="text"
                placeholder={fkT('select.search')}
                value={this.query}
                role="combobox"
                aria-label={this.accessibleLabel}
                aria-expanded="true"
                aria-autocomplete="list"
                aria-controls={`${this.instanceId}-listbox`}
                aria-activedescendant={activeId}
                ref={(element) => setTimeout(() => this.open && element?.focus(), 0)}
                onInput={(event) => {
                  this.activeIndex = 0;
                  this.onSearchInput((event.target as HTMLInputElement).value);
                }}
                onKeyDown={(event) => this.onSearchKeyDown(event, filtered)}
              />
            ) : null}
            <div
              class="fk-select__options"
              tabIndex={-1}
              role="listbox"
              id={`${this.instanceId}-listbox`}
              aria-multiselectable={this.multiple ? 'true' : undefined}
            >
              {filtered.map((option, index) => {
                const isSelected = selected.includes(option.value);
                const isActive = index === Math.min(this.activeIndex, filtered.length - 1);

                return (
                  <div
                    key={option.value}
                    id={`${this.instanceId}-opt-${index}`}
                    role="option"
                    aria-selected={isSelected ? 'true' : 'false'}
                    class={{
                      'fk-select__option': true,
                      'fk-select__option--selected': isSelected,
                      'fk-select__option--active': isActive,
                    }}
                    onMouseEnter={() => (this.activeIndex = index)}
                    onClick={(event) => {
                      event.preventDefault();
                      this.pick(option);
                    }}
                  >
                    <span class="fk-select__option-label">{option.label}</span>
                    {isSelected ? <span class="fk-select__check">✓</span> : null}
                  </div>
                );
              })}
              {filtered.length === 0 ? (
                <p class="fk-select__empty">{fkT('select.empty')}</p>
              ) : null}
            </div>
          </div>
        ) : null}

        {error ? <span class="fk-field__error">{error}</span> : null}
      </div>
    );
  }
}
