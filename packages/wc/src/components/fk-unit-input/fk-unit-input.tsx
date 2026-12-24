import { Component, Event, Host, Prop, State, Watch, h } from '@stencil/core';
import type { EventEmitter } from '@stencil/core';

export interface UnitOption {
  id: string;
  label: string;
}

export interface UnitAmount {
  amount: number;
  unit: string;
}

/**
 * A number and its unit: an amount and its currency, a measure and its unit.
 * The value exists once the number is typed; a unit chosen before that, or left
 * when the number is cleared, is kept here, so the unit on screen is always the
 * one that will be stored.
 */
@Component({
  tag: 'fk-unit-input',
  shadow: false,
})
export class FkUnitInput {
  /** `measure` adds the class names of a measure to those shared with an amount of money. */
  @Prop() kind: 'money' | 'measure' = 'money';
  @Prop() value?: UnitAmount;
  /** Reads the value the form holds now, ahead of `value` until the next render. */
  @Prop() currentValue?: () => UnitAmount | undefined;
  @Prop() units: UnitOption[] = [];
  /** The unit offered first, as long as none was chosen. */
  @Prop() defaultUnit!: string;
  @Prop() amountLabel?: string;
  @Prop() unitLabel?: string;
  @Prop() placeholder?: string;
  @Prop() disabled = false;
  @Prop() readOnly = false;
  @Prop() invalid = false;
  @Prop() required = false;

  @Event() unitAmountChange!: EventEmitter<UnitAmount | undefined>;

  @State() chosen?: string;

  private select?: HTMLSelectElement;
  private cleared = false;

  @Watch('value')
  onValueChange(next?: UnitAmount, previous?: UnitAmount) {
    // A value the host took away takes its unit with it; one the person cleared leaves it.
    if (previous && !next && !this.cleared) this.chosen = undefined;
  }

  private held(): UnitAmount | undefined {
    return this.currentValue ? this.currentValue() : this.value;
  }

  private unit(): string {
    const offered = this.units.some((item) => item.id === this.chosen);
    return this.held()?.unit ?? (offered ? this.chosen : undefined) ?? this.defaultUnit;
  }

  private emit(next?: UnitAmount) {
    this.cleared = !next;
    this.unitAmountChange.emit(next);
  }

  private onAmount = (event: globalThis.Event) => {
    const raw = (event.target as HTMLInputElement).value;
    const unit = this.unit();
    if (raw.trim() === '') {
      this.chosen = unit;
      this.emit(undefined);
      return;
    }
    const amount = Number(raw);
    if (!Number.isNaN(amount)) this.emit({ amount, unit });
  };

  private onUnit = (event: globalThis.Event) => {
    const unit = (event.target as HTMLSelectElement).value;
    const held = this.held();
    this.chosen = unit;
    if (held) this.emit({ amount: held.amount, unit });
  };

  // An option marked `selected` does not move a choice already made in the page.
  componentDidRender() {
    if (this.select) this.select.value = this.unit();
  }

  render() {
    const unit = this.unit();
    const units = this.units.some((item) => item.id === unit)
      ? this.units
      : [...this.units, { id: unit, label: unit }];
    const measure = this.kind === 'measure';
    return (
      <Host class={{ 'fk-money': true, 'fk-measure': measure }}>
        <input
          class={{ 'fk-field__input': true, 'fk-money__amount': true, 'fk-measure__value': measure }}
          type="number"
          step="any"
          inputmode="decimal"
          aria-label={this.amountLabel}
          aria-invalid={this.invalid ? 'true' : undefined}
          aria-required={this.required ? 'true' : undefined}
          aria-readonly={this.readOnly ? 'true' : undefined}
          value={this.value?.amount ?? ''}
          placeholder={this.placeholder}
          disabled={this.disabled}
          readOnly={this.readOnly}
          onInput={this.onAmount}
        />
        <select
          class={{ 'fk-field__input': true, 'fk-money__currency': true, 'fk-measure__unit': measure }}
          aria-label={this.unitLabel}
          aria-readonly={this.readOnly ? 'true' : undefined}
          disabled={this.disabled || this.readOnly}
          ref={(element) => {
            this.select = element as HTMLSelectElement;
          }}
          onChange={this.onUnit}
        >
          {units.map((item) => (
            <option value={item.id} key={item.id} selected={item.id === unit}>
              {item.label}
            </option>
          ))}
        </select>
      </Host>
    );
  }
}
