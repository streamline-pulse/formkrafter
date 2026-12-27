import { Component, Event, Prop, State, h } from '@stencil/core';
import type { EventEmitter } from '@stencil/core';
import { editNumberText, formatNumberText, parseNumberText } from '@streamline-pulse/formkrafter-core';

/** A number written the way of the language, its thousands apart once the field is left. */
@Component({
  tag: 'fk-number-input',
  shadow: false,
})
export class FkNumberInput {
  @Prop() value?: number;
  @Prop() locale?: string;
  @Prop() placeholder?: string;
  @Prop() disabled = false;
  @Prop() readOnly = false;
  @Prop() invalid = false;
  @Prop() required = false;

  @Event() numberValueChange!: EventEmitter<number | undefined>;

  /** What is being typed; undefined once it is a number and the field is left. */
  @State() draft?: string;

  private handleInput = (event: globalThis.Event) => {
    this.draft = (event.target as HTMLInputElement).value;
    this.numberValueChange.emit(parseNumberText(this.draft, this.locale));
  };

  private handleBlur = () => {
    // A text that is not a number stays, for the person to see what was not read.
    const text = this.draft?.trim();
    if (!text || parseNumberText(text, this.locale) !== undefined) this.draft = undefined;
  };

  render() {
    const unread = !!this.draft?.trim() && parseNumberText(this.draft, this.locale) === undefined;
    return (
      <input
        class="fk-field__input fk-adorned__input"
        type="text"
        inputMode="decimal"
        autocomplete="off"
        value={this.draft ?? formatNumberText(this.value, this.locale)}
        placeholder={this.placeholder}
        disabled={this.disabled}
        readOnly={this.readOnly}
        aria-readonly={this.readOnly ? 'true' : undefined}
        aria-invalid={this.invalid || unread ? 'true' : undefined}
        aria-required={this.required ? 'true' : undefined}
        onFocus={() => {
          if (!this.readOnly && !this.disabled) this.draft ??= editNumberText(this.value, this.locale);
        }}
        onInput={this.handleInput}
        onBlur={this.handleBlur}
      />
    );
  }
}
