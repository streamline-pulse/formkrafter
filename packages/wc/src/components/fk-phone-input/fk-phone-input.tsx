import { Component, Event, Prop, State, Watch, h } from '@stencil/core';
import type { EventEmitter } from '@stencil/core';
import { listCountries, parseCountryList, splitPhone, toE164 } from '@streamline-pulse/formkrafter-core';
import type { CountryOption } from '@streamline-pulse/formkrafter-core';
import { fkT } from '../../i18n/i18n';
import { applyMask } from '../../utils/mask';

/**
 * A phone number with its country code: a country select (flag, name, dial
 * code) beside the national number. The value is the international E.164
 * form (+2290197123456); the selected country is kept locally so countries
 * sharing a dial code (+1, +7…) stay as the user chose them.
 */
@Component({
  tag: 'fk-phone-input',
  styleUrl: 'fk-phone-input.css',
  scoped: true,
})
export class FkPhoneInput {
  @Prop() value?: string;
  @Prop() defaultCountry?: string;
  /** Countries offered, ISO codes (« BJ, TG ») or a list; empty = all. */
  @Prop() countries?: unknown;
  /** Countries listed first, in this order. */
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

  @State() country = '';
  @State() national = '';

  private emitted?: string;

  componentWillLoad() {
    this.read(this.value);
  }

  @Watch('value')
  onValueChange(next: unknown) {
    if (next === this.emitted) return;
    this.read(next);
  }

  private fallbackCountry(): string {
    const allowed = parseCountryList(this.countries);
    const preferred = parseCountryList(this.defaultCountry);
    if (preferred[0] && (!allowed.length || allowed.includes(preferred[0]))) return preferred[0];
    return allowed[0] ?? parseCountryList(this.preferredCountries)[0] ?? 'BJ';
  }

  private read(value: unknown) {
    const hint = this.country || this.fallbackCountry();
    const parts = splitPhone(value, hint);
    this.country = parts.country ?? hint;
    this.national = parts.national;
  }

  private commit(country: string, national: string) {
    this.country = country;
    this.national = national;
    this.emitted = toE164(country, national);
    this.phoneChange.emit(this.emitted);
  }

  private option(country: CountryOption) {
    return (
      <option value={country.code} selected={country.code === this.country}>
        {`${country.flag} ${country.name} (+${country.dial})`}
      </option>
    );
  }

  render() {
    const { preferred, others } = listCountries({
      locale: this.locale,
      only: this.countries,
      preferred: this.preferredCountries,
    });
    // A value from another country than those offered stays visible.
    const known = [...preferred, ...others].some((country) => country.code === this.country);
    const extra = known || !this.country ? [] : listCountries({ locale: this.locale, only: this.country }).others;

    return (
      <div class="fk-phone">
        <select
          class="fk-field__input fk-phone__country"
          aria-label={fkT('phone.country')}
          disabled={this.disabled || this.readOnly}
          aria-readonly={this.readOnly ? 'true' : undefined}
          onChange={(event) => this.commit((event.target as HTMLSelectElement).value, this.national)}
        >
          {extra.map((country) => this.option(country))}
          {preferred.map((country) => this.option(country))}
          {preferred.length && others.length ? <option disabled>──────────</option> : null}
          {others.map((country) => this.option(country))}
        </select>
        <input
          class="fk-field__input fk-phone__number"
          type="tel"
          inputmode="tel"
          autocomplete="tel-national"
          aria-label={this.accessibleLabel || fkT('phone.number')}
          aria-invalid={this.invalid ? 'true' : undefined}
          aria-required={this.required ? 'true' : undefined}
          value={this.national}
          placeholder={this.placeholder}
          disabled={this.disabled}
          readOnly={this.readOnly}
          onInput={(event) => {
            const input = event.target as HTMLInputElement;
            const next = this.mask ? applyMask(input.value, this.mask) : input.value;
            if (next !== input.value) input.value = next;
            this.commit(this.country, next);
          }}
        />
      </div>
    );
  }
}
