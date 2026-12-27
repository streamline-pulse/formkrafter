import { Component, Element, Event, Listen, Prop, State, h } from '@stencil/core';
import type { EventEmitter } from '@stencil/core';
import {
  addMonths,
  calendarMonth,
  calendarYears,
  civilFromDays,
  dayBounds,
  dayName,
  dayNumber,
  dayOf,
  dayRules,
  daysFromCivil,
  daysInMonth,
  defaultValidationMessage,
  formatMoment,
  isoDay,
  isoWeekday,
  localNow,
  parseMoment,
  parseTypedDate,
} from '@streamline-pulse/formkrafter-core';
import type { DayRules, Validation } from '@streamline-pulse/formkrafter-core';
import { fkT } from '../../i18n/i18n';
import { fkIcon } from '../../utils/icons';

let dateInstanceCounter = 0;

/** One week of day numbers, from Monday 5 January 1970. */
const MONDAY_TO_SUNDAY = [4, 5, 6, 7, 8, 9, 10];
const GAP = 4;
const MARGIN = 8;

/**
 * A date to type or to pick, and its hour for a date and time. The calendar greys out what the
 * checks of the field refuse and says why; it works with the keyboard and by touch.
 */
@Component({
  tag: 'fk-date-input',
  styleUrl: 'fk-date-input.css',
  scoped: true,
})
export class FkDateInput {
  @Element() host!: HTMLElement;

  @Prop() kind: 'date' | 'datetime' = 'date';
  @Prop() value?: string;
  /** The checks of the field: its limits and its closed days. */
  @Prop() validations?: Validation[];
  /** The answers its limits follow. */
  @Prop() dataMap?: Record<string, unknown>;
  @Prop() disabled = false;
  @Prop() readOnly = false;
  @Prop() invalid = false;
  @Prop() required = false;
  @Prop() locale?: string;
  @Prop() placeholder?: string;
  @Prop() accessibleLabel?: string;

  @Event() dateValueChange!: EventEmitter<string | undefined>;

  @State() open = false;
  /** The day the keyboard is on, as a day number. */
  @State() cursor = 0;
  /** What is being typed, until it reads as a date or the field is left. */
  @State() draft?: string;
  /** The half of a date and time given while the other is missing. */
  @State() half?: { date: string; time: string };

  private instanceId = `fk-date-${++dateInstanceCounter}`;
  private textEl?: HTMLInputElement;
  private timeEl?: HTMLInputElement;
  private boxEl?: HTMLElement;
  private popEl?: HTMLElement;
  private focusDay = false;

  private pattern(): string {
    return defaultValidationMessage('dateFormat', this.locale);
  }

  private parts(): { date: string; time: string } {
    if (this.half) return this.half;
    const value = typeof this.value === 'string' ? this.value : '';
    if (this.kind === 'date') return { date: value, time: '' };
    if (parseMoment(value)?.kind === 'time') return { date: '', time: value };
    const at = value.indexOf('T');
    return at < 0 ? { date: value, time: '' } : { date: value.slice(0, at), time: value.slice(at + 1) };
  }

  private rules(): DayRules {
    return dayRules(this.validations, this.kind, { scope: this.dataMap }, this.locale);
  }

  private shownText(): string {
    if (this.draft !== undefined) return this.draft;
    const { date } = this.parts();
    const moment = parseMoment(date);
    return moment?.kind === 'date' ? formatMoment(moment, this.pattern()) : date;
  }

  private commit(patch: Partial<{ date: string; time: string }>) {
    const next = { ...this.parts(), ...patch };
    if (this.kind === 'date') {
      this.dateValueChange.emit(next.date || undefined);
      return;
    }
    if (!next.date || !next.time) {
      this.half = next.date || next.time ? next : undefined;
      if (this.value !== undefined && this.value !== '') this.dateValueChange.emit(undefined);
      return;
    }
    this.half = undefined;
    this.dateValueChange.emit(`${next.date}T${next.time}`);
  }

  // A date without its hour, or a text that is no date, reaches the form once the field is
  // left: its checks then say what is missing instead of losing it without a word.
  private settle() {
    if (this.draft !== undefined) {
      const text = this.draft.trim();
      this.draft = undefined;
      this.commit({ date: parseTypedDate(text, this.pattern()) ?? text });
    }
    if (this.half) {
      const { date, time } = this.half;
      this.dateValueChange.emit(date || time);
    }
  }

  private onType = (event: globalThis.Event) => {
    const text = (event.target as HTMLInputElement).value;
    const date = parseTypedDate(text, this.pattern());
    this.draft = text;
    if (date !== undefined || text.trim() === '') this.commit({ date: date ?? '' });
  };

  private leave = (event: FocusEvent) => {
    const next = event.relatedTarget as Node | null;
    if (next && this.host.contains(next)) return;
    this.settle();
    // Safari focuses no button on a click: without a target, the pointer decides.
    if (next) this.open = false;
  };

  @Listen('pointerdown', { target: 'document' })
  onOutside(event: globalThis.Event) {
    if (this.open && !event.composedPath().includes(this.host)) this.open = false;
  }

  @Listen('scroll', { target: 'window', capture: true, passive: true })
  @Listen('resize', { target: 'window', passive: true })
  onMove() {
    if (this.open) this.place();
  }

  private show(focusDay = true) {
    if (this.disabled || this.readOnly) return;
    const { min, max } = dayBounds(this.rules());
    const today = dayNumber(localNow());
    this.cursor = dayOf(this.parts().date) ?? Math.max(min, Math.min(today, max));
    this.focusDay = focusDay;
    this.open = true;
  }

  private close(focus: HTMLElement | undefined = this.textEl) {
    this.open = false;
    focus?.focus();
  }

  private pick(day: number) {
    if (this.rules().refusal(isoDay(day))) {
      this.cursor = day;
      return;
    }
    this.draft = undefined;
    this.commit({ date: isoDay(day) });
    this.close(this.kind === 'datetime' && !this.parts().time ? this.timeEl : this.textEl);
  }

  private move(day: number, focusDay = true) {
    this.cursor = day;
    this.focusDay = focusDay;
  }

  private onTextKey = (event: KeyboardEvent) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.show();
    } else if (event.key === 'Enter') {
      this.settle();
    } else if (event.key === 'Escape' && this.open) {
      event.stopPropagation();
      this.close();
    }
  };

  private onGridKey = (event: KeyboardEvent) => {
    const rtl = getComputedStyle(this.host).direction === 'rtl' ? -1 : 1;
    const weekday = isoWeekday(this.cursor);
    const moves: Record<string, () => number> = {
      ArrowLeft: () => this.cursor - rtl,
      ArrowRight: () => this.cursor + rtl,
      ArrowUp: () => this.cursor - 7,
      ArrowDown: () => this.cursor + 7,
      Home: () => this.cursor - weekday + 1,
      End: () => this.cursor + 7 - weekday,
      PageUp: () => addMonths(this.cursor, event.shiftKey ? -12 : -1),
      PageDown: () => addMonths(this.cursor, event.shiftKey ? 12 : 1),
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      this.move(move());
    }
  };

  private onPopKey = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    this.close();
  };

  componentDidRender() {
    if (!this.open || !this.popEl) return;
    const pop = this.popEl as HTMLElement & { showPopover?: () => void };
    // The top layer: no scrolling container of the page cuts the calendar.
    if (pop.showPopover && !pop.matches(':popover-open')) pop.showPopover();
    this.place();
    if (this.focusDay) {
      this.focusDay = false;
      pop.querySelector<HTMLElement>('[data-day][tabindex="0"]')?.focus({ preventScroll: true });
    }
  }

  private place() {
    const [box, pop] = [this.boxEl?.getBoundingClientRect(), this.popEl];
    if (!box || !pop) return;
    const { offsetWidth: width, offsetHeight: height } = pop;
    const [pageWidth, pageHeight] = [window.innerWidth, window.innerHeight];
    const below = box.bottom + GAP;
    const above = box.top - GAP - height;
    const top = below + height <= pageHeight - MARGIN || above < MARGIN ? below : above;
    const start = getComputedStyle(this.host).direction === 'rtl' ? box.right - width : box.left;
    pop.style.top = `${Math.max(MARGIN, Math.min(top, pageHeight - height - MARGIN))}px`;
    pop.style.left = `${Math.max(MARGIN, Math.min(start, pageWidth - width - MARGIN))}px`;
  }

  private named(day: number, options: Intl.DateTimeFormatOptions): string {
    return dayName(day, options, this.locale);
  }

  private calendar() {
    const rules = this.rules();
    const { year, month, first, last, weeks } = calendarMonth(this.cursor);
    const chosen = dayOf(this.parts().date);
    const today = dayNumber(localNow());
    const { min, max } = dayBounds(rules);
    const goTo = (y: number, m: number) =>
      this.move(daysFromCivil(y, m, Math.min(civilFromDays(this.cursor).day, daysInMonth(y, m))), false);
    const refusal = rules.refusal(isoDay(this.cursor));

    return (
      <div
        class="fk-date__pop"
        {...{ popover: 'manual' }}
        id={`${this.instanceId}-pop`}
        role="dialog"
        aria-label={this.accessibleLabel ? `${this.accessibleLabel}, ${fkT('date.calendar')}` : fkT('date.calendar')}
        ref={(el) => (this.popEl = el)}
        onKeyDown={this.onPopKey}
      >
        <div class="fk-date__head">
          <button
            type="button"
            class="fk-date__step"
            aria-label={fkT('date.previousMonth')}
            disabled={first - 1 < min}
            onClick={() => this.move(addMonths(this.cursor, -1), false)}
          >
            {fkIcon('chevronLeft')}
          </button>
          <select
            class="fk-date__select"
            aria-label={fkT('date.month')}
            onChange={(event) => goTo(year, Number((event.target as HTMLSelectElement).value))}
          >
            {Array.from({ length: 12 }, (_, index) => index + 1).map((m) => (
              <option
                value={m}
                selected={m === month}
                disabled={
                  daysFromCivil(year, m, daysInMonth(year, m)) < min || daysFromCivil(year, m, 1) > max
                }
              >
                {this.named(daysFromCivil(2024, m, 1), { month: 'long' })}
              </option>
            ))}
          </select>
          <select
            class="fk-date__select"
            aria-label={fkT('date.year')}
            onChange={(event) => goTo(Number((event.target as HTMLSelectElement).value), month)}
          >
            {calendarYears(rules, year, today).map((y) => (
              <option value={y} selected={y === year}>
                {y}
              </option>
            ))}
          </select>
          <button
            type="button"
            class="fk-date__step"
            aria-label={fkT('date.nextMonth')}
            disabled={last + 1 > max}
            onClick={() => this.move(addMonths(this.cursor, 1), false)}
          >
            {fkIcon('chevronRight')}
          </button>
        </div>

        <div
          class="fk-date__grid"
          role="grid"
          aria-label={this.named(this.cursor, { month: 'long', year: 'numeric' })}
          onKeyDown={this.onGridKey}
        >
          <div class="fk-date__week" role="row">
            {MONDAY_TO_SUNDAY.map((day) => (
              <span class="fk-date__weekday" role="columnheader" aria-label={this.named(day, { weekday: 'long' })}>
                {this.named(day, { weekday: 'short' }).slice(0, 2)}
              </span>
            ))}
          </div>
          {weeks.map((week, row) => (
            <div class="fk-date__week" role="row" key={first + row}>
              {week.map((day, column) => {
                if (day === null) return <span role="gridcell" key={-column - 1}></span>;
                const reason = rules.refusal(isoDay(day));
                return (
                  <button
                    key={day}
                    type="button"
                    role="gridcell"
                    class={{
                      'fk-date__day': true,
                      'fk-date__day--today': day === today,
                      'fk-date__day--chosen': day === chosen,
                      'fk-date__day--refused': reason !== undefined,
                    }}
                    data-day={isoDay(day)}
                    tabindex={day === this.cursor ? 0 : -1}
                    aria-selected={day === chosen ? 'true' : 'false'}
                    aria-current={day === today ? 'date' : undefined}
                    aria-disabled={reason !== undefined ? 'true' : undefined}
                    aria-label={this.named(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                    title={reason}
                    onClick={() => this.pick(day)}
                  >
                    {civilFromDays(day).day}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        <p class="fk-date__reason" role="status">
          {refusal ?? ''}
        </p>
        <div class="fk-date__foot">
          <button
            type="button"
            class="fk-date__action"
            disabled={rules.refusal(isoDay(today)) !== undefined}
            onClick={() => this.pick(today)}
          >
            {fkT('date.today')}
          </button>
          {chosen !== undefined && !this.required ? (
            <button
              type="button"
              class="fk-date__action"
              onClick={() => {
                this.draft = undefined;
                this.commit({ date: '' });
                this.close();
              }}
            >
              {fkT('date.clear')}
            </button>
          ) : null}
          <button type="button" class="fk-date__action fk-date__action--end" onClick={() => this.close()}>
            {fkT('date.close')}
          </button>
        </div>
      </div>
    );
  }

  private timeLimits(date: string): { min?: string; max?: string } {
    const { min, max } = this.rules();
    // Only the hours of the first and the last day are cut.
    const hour = (limit?: string) => (limit?.startsWith(`${date}T`) ? limit.slice(date.length + 1) : undefined);
    return date ? { min: hour(min), max: hour(max) } : {};
  }

  render() {
    const { date, time } = this.parts();
    const pattern = this.pattern()
      .replace('DD', fkT('date.pattern.day'))
      .replace('MM', fkT('date.pattern.month'))
      .replace('YYYY', fkT('date.pattern.year'));
    const state = {
      'disabled': this.disabled,
      'readOnly': this.readOnly,
      'aria-readonly': this.readOnly ? 'true' : undefined,
      'aria-invalid': this.invalid ? 'true' : undefined,
      'aria-required': this.required ? 'true' : undefined,
    };

    return (
      <div class="fk-date" onFocusout={this.leave}>
        <div class="fk-date__box" ref={(el) => (this.boxEl = el)}>
          <input
            {...state}
            class="fk-field__input fk-date__text"
            type="text"
            inputMode="numeric"
            autocomplete="off"
            ref={(el) => (this.textEl = el)}
            value={this.shownText()}
            placeholder={this.placeholder || pattern}
            aria-label={this.accessibleLabel}
            onInput={this.onType}
            onKeyDown={this.onTextKey}
          />
          {this.readOnly ? null : (
            <button
              type="button"
              class="fk-date__toggle"
              disabled={this.disabled}
              aria-label={fkT('date.open')}
              aria-haspopup="dialog"
              aria-expanded={this.open ? 'true' : 'false'}
              onClick={() => (this.open ? this.close() : this.show())}
            >
              {fkIcon('calendar')}
            </button>
          )}
        </div>
        {this.kind === 'datetime' ? (
          <input
            {...state}
            {...this.timeLimits(date)}
            class="fk-field__input fk-date__time"
            type="time"
            ref={(el) => (this.timeEl = el)}
            value={time}
            aria-label={[this.accessibleLabel, fkT('date.time')].filter(Boolean).join(', ')}
            onInput={(event) => this.commit({ time: (event.target as HTMLInputElement).value })}
          />
        ) : null}
        {this.open ? this.calendar() : null}
      </div>
    );
  }
}
