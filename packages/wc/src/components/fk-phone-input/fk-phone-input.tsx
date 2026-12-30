import { Component, Event, Host, Prop, State, Watch, h } from '@stencil/core';
import type { EventEmitter } from '@stencil/core';
import { listCountries, readPhone, splitPhone } from '@streamline-pulse/formkrafter-core';
import type { CountryOption } from '@streamline-pulse/formkrafter-core';
import { fkT } from '../../i18n/i18n';
import { applyMask } from '../../utils/mask';

const isInternational = (text: string): boolean => /^\s*(\+|00)/.test(text);

/**
 * A phone number: its country, then the number as it is dialled there. The value is both,
 * in E.164 (+2290197123456). The country chosen is kept here, for the value alone cannot
 * tell apart those that share a dial code (+1, +7…).
 */
@Component({
  tag: 'fk-phone-input',
  shadow: false,
})
export class FkPhoneInput {
  @Prop() value?: string;
  /** The country offered first, as long as neither the value nor the person gives one. */
  @Prop() startingCountry?: string;
  /** The countries offered: ISO codes, `"BJ, TG"` or a list; all of them when empty. */
  @Prop() countries?: unknown;
  @Prop() preferredCountries?: unknown;
  @Prop() locale?: string;
  @Prop() mask?: string;
  @Prop() placeholder?: string;
  @Prop() accessibleLabel?: string;
  @Prop() disabled = false;
  @Prop() readOnly = false;
  @Prop() invalid = false;
  @Prop() required = false;

  @Event() phoneChange!: EventEmitter<string | undefined>;

  @State() chosen?: string;
  @State() text = '';

  private select?: HTMLSelectElement;
  private emitted?: string;

  componentWillLoad() {
    this.read(this.value);
  }

  @Watch('value')
  onValueChange(next?: string) {
    if (next !== this.emitted) this.read(next);
  }

  private country(): string | undefined {
    return this.chosen ?? this.startingCountry;
  }

  private read(value?: string) {
    this.emitted = value;
    const { country, national } = splitPhone(value, this.country());
    this.text = national;
    if (value) this.chosen = country;
  }

  private write(text: string, country?: string) {
    const read = readPhone(text, country);
    this.text = text;
    this.chosen = read.country;
    this.emitted = read.value;
    this.phoneChange.emit(read.value);
  }

  private onNumber = (event: globalThis.Event) => {
    const input = event.target as HTMLInputElement;
    const text = this.mask && !isInternational(input.value) ? applyMask(input.value, this.mask) : input.value;
    if (text !== input.value) input.value = text;
    this.write(text, this.country());
  };

  // A number pasted with its dial code: once its country is chosen beside it, the code is said twice.
  private onLeave = () => {
    if (isInternational(this.text) && this.emitted) this.read(this.emitted);
  };

  private onCountry = (event: globalThis.Event) => {
    const country = (event.target as HTMLSelectElement).value || undefined;
    this.write(isInternational(this.text) ? splitPhone(this.emitted).national : this.text, country);
  };

  // An option marked `selected` does not move a choice already made in the page.
  componentDidRender() {
    if (this.select) this.select.value = this.country() ?? '';
  }

  render() {
    const country = this.country();
    const { preferred, others } = listCountries({ locale: this.locale, only: this.countries, preferred: this.preferredCountries });
    const offered = [...preferred, ...others].some(({ code }) => code === country);
    const missing = country && !offered ? listCountries({ locale: this.locale, only: country }).others : [];
    const option = ({ code, name, dial }: CountryOption) => (
      <option value={code} key={code} selected={code === country}>
        {`${name} (+${dial})`}
      </option>
    );
    return (
      <Host class="fk-phone">
        <select
          class="fk-field__input fk-phone__country"
          aria-label={`${this.accessibleLabel ? `${this.accessibleLabel}, ` : ''}${fkT('phone.country')}`}
          aria-readonly={this.readOnly ? 'true' : undefined}
          disabled={this.disabled || this.readOnly}
          autocomplete="tel-country-code"
          ref={(element) => {
            this.select = element as HTMLSelectElement;
          }}
          onChange={this.onCountry}
        >
          <option value="" key="" selected={!country}>
            {fkT('phone.choose')}
          </option>
          {[...missing, ...preferred].map(option)}
          {preferred.length && others.length ? <hr key="rule" /> : null}
          {others.map(option)}
        </select>
        <input
          class="fk-field__input fk-phone__number"
          type="tel"
          autocomplete="tel-national"
          aria-label={this.accessibleLabel || fkT('phone.number')}
          aria-invalid={this.invalid ? 'true' : undefined}
          aria-required={this.required ? 'true' : undefined}
          aria-readonly={this.readOnly ? 'true' : undefined}
          value={this.text}
          placeholder={this.placeholder}
          disabled={this.disabled}
          readOnly={this.readOnly}
          onInput={this.onNumber}
          onBlur={this.onLeave}
        />
      </Host>
    );
  }
}
