import { h } from '@stencil/core';
import type { VNode } from '@stencil/core';
import { MOMENT_BRICKS, dayName, daysFromCivil, daysInMonth } from '@streamline-pulse/formkrafter-core';
import type { ClosedDate, MomentBound, MomentKind } from '@streamline-pulse/formkrafter-core';
import { fkT } from '../../i18n/i18n';
import type { FormAnswer } from './fk-property-panel';

type Commit = (value: unknown) => void;

const DATE_UNITS = ['days', 'months', 'years'] as const;
const TIME_UNITS = ['hours', 'minutes'] as const;
type Unit = (typeof DATE_UNITS)[number] | (typeof TIME_UNITS)[number];

const FIXED_INPUT: Record<MomentKind, string> = { date: 'date', datetime: 'datetime-local', time: 'time' };

const valueOf = (event: globalThis.Event): string => (event.target as HTMLInputElement | HTMLSelectElement).value;

const isBound = (value: unknown): value is MomentBound =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && 'base' in value;

/** What a date brick holds; undefined for a brick that holds no date. */
export const momentKindOf = (id: string): MomentKind | undefined =>
  id === 'date-range' ? 'date' : Object.prototype.hasOwnProperty.call(MOMENT_BRICKS, id) ? MOMENT_BRICKS[id] : undefined;

/** The answers a limit can follow: those that hold a date, and those of the host, whose kind is unknown. */
const momentAnswers = (answers: FormAnswer[], kind: MomentKind, own?: string): FormAnswer[] =>
  answers.flatMap((answer) => {
    if (answer.key === own) return [];
    if (answer.brickId === undefined) return [answer];
    if (answer.brickId === 'date-range' && kind !== 'time') {
      return [
        { key: `${answer.key}.from`, label: `${answer.label} (${fkT('range.from')})` },
        { key: `${answer.key}.to`, label: `${answer.label} (${fkT('range.to')})` },
      ];
    }
    const held = momentKindOf(answer.brickId);
    return held && (kind === 'datetime' || held === 'datetime' || held === kind) ? [answer] : [];
  });

const gapField = (bound: MomentBound, unit: Unit, units: readonly Unit[], onCommit: Commit): VNode => {
  const amount = Number(bound[unit] ?? 0);
  const write = (next: number, nextUnit: Unit) => {
    const { [unit]: _former, ...rest } = bound;
    onCommit(next ? { ...rest, [nextUnit]: next } : rest);
  };
  return (
    <div class="fk-props__gap" key={unit}>
      <select
        class="fk-props__input"
        aria-label={fkT('panel.limit.side')}
        data-limit-side=""
        onChange={(event) => {
          const side = valueOf(event);
          write(side === 'same' ? 0 : (side === 'before' ? -1 : 1) * (Math.abs(amount) || 1), unit);
        }}
      >
        <option value="same" selected={!amount}>{fkT('panel.limit.same')}</option>
        <option value="after" selected={amount > 0}>{fkT('panel.limit.after')}</option>
        <option value="before" selected={amount < 0}>{fkT('panel.limit.before')}</option>
      </select>
      {amount ? [
        <input
          class="fk-props__input"
          type="number"
          min="1"
          step="1"
          aria-label={fkT('panel.limit.gap')}
          data-limit-gap=""
          value={String(Math.abs(amount))}
          onChange={(event) => write(Math.sign(amount) * Math.max(0, Math.round(Number(valueOf(event)))), unit)}
        />,
        <select
          class="fk-props__input"
          aria-label={fkT('panel.limit.unit')}
          data-limit-unit=""
          onChange={(event) => write(amount, valueOf(event) as Unit)}
        >
          {units.map((candidate) => (
            <option
              value={candidate}
              selected={candidate === unit}
              disabled={candidate !== unit && bound[candidate] !== undefined}
            >
              {fkT(`panel.limit.${candidate}`)}
            </option>
          ))}
        </select>,
      ] : null}
    </div>
  );
};

/** A limit: today or now, the answer to another field, each with a gap, or a fixed date. */
export const limitField = (
  value: unknown,
  kind: MomentKind,
  answers: FormAnswer[],
  own: string | undefined,
  onCommit: Commit
): VNode[] => {
  const bound = isBound(value) ? value : undefined;
  const fixed = typeof value === 'string' ? value : '';
  const hour = kind === 'datetime' && /^\d{2}:/.test(fixed);
  const followed = momentAnswers(answers, kind, own);
  if (bound?.base === 'field' && bound.field && !followed.some(({ key }) => key === bound.field)) {
    followed.push({ key: bound.field, label: bound.field });
  }
  const { base: _base, field: _field, ...gap } = bound ?? {};
  const units: readonly Unit[] = kind === 'date' ? DATE_UNITS : kind === 'time' ? TIME_UNITS : [...DATE_UNITS, ...TIME_UNITS];
  const written = units.filter((unit) => bound?.[unit]);

  const choose = (choice: string) => {
    if (choice === 'fixed') onCommit(hour ? undefined : fixed || undefined);
    else if (choice === 'hour') onCommit('08:00');
    else if (choice.startsWith('field:')) onCommit({ ...gap, base: 'field', field: choice.slice(6) });
    else onCommit({ ...gap, base: choice });
  };

  return [
    <select
      class="fk-props__input"
      aria-label={fkT('panel.limit.base')}
      data-limit-base=""
      onChange={(event) => choose(valueOf(event))}
    >
      {kind === 'time' ? null : <option value="today" selected={bound?.base === 'today'}>{fkT('date.today')}</option>}
      {kind === 'date' ? null : <option value="now" selected={bound?.base === 'now'}>{fkT('panel.limit.now')}</option>}
      <option value="fixed" selected={!bound && !hour}>
        {fkT(`panel.limit.fixed.${kind}`)}
      </option>
      {kind === 'datetime' ? <option value="hour" selected={hour}>{fkT('panel.limit.fixed.time')}</option> : null}
      {followed.length ? (
        <optgroup label={fkT('panel.filter.answer')}>
          {followed.map((answer) => (
            <option value={`field:${answer.key}`} selected={bound?.base === 'field' && answer.key === bound.field}>
              {answer.label}
            </option>
          ))}
        </optgroup>
      ) : null}
    </select>,
    ...(bound
      ? (written.length ? written : [units[0]]).map((unit) => gapField(bound, unit, units, onCommit))
      : [
          <input
            class="fk-props__input"
            type={hour ? 'time' : FIXED_INPUT[kind]}
            aria-label={fkT(`panel.limit.fixed.${hour ? 'time' : kind}`)}
            data-limit-fixed=""
            value={kind === 'datetime' && !hour && fixed.length === 10 ? `${fixed}T00:00` : fixed}
            onChange={(event) => onCommit(valueOf(event) || undefined)}
          />,
        ]),
  ];
};

/** The days of the week that cannot be chosen, 1 for Monday to 7 for Sunday. */
export const weekdaysField = (value: unknown, locale: string | undefined, onCommit: Commit): VNode => {
  const days = Array.isArray(value) ? (value as number[]) : [];
  // 5 January 1970 was a Monday.
  const nameOf = (day: number, weekday: 'long' | 'short') => dayName(day + 3, { weekday }, locale);
  return (
    <div class="fk-props__days" role="group" aria-label={fkT('panel.closedWeekdays')}>
      {[1, 2, 3, 4, 5, 6, 7].map((day) => (
        <label class="fk-props__day" title={nameOf(day, 'long')}>
          <input
            type="checkbox"
            data-weekday={day}
            aria-label={nameOf(day, 'long')}
            checked={days.includes(day)}
            onChange={(event) =>
              onCommit(
                [...days.filter((other) => other !== day), ...((event.target as HTMLInputElement).checked ? [day] : [])].sort()
              )
            }
          />
          <span>{nameOf(day, 'short').replace('.', '')}</span>
        </label>
      ))}
    </div>
  );
};

/** The closed dates: one day, the same day every year, or a period. */
export const closedDatesField = (value: unknown, locale: string | undefined, onCommit: Commit): VNode[] => {
  const dates = Array.isArray(value) ? (value as ClosedDate[]) : [];
  const replace = (index: number, next?: ClosedDate) =>
    onCommit(dates.flatMap((date, at) => (at !== index ? [date] : next === undefined ? [] : [next])));
  // A day of every year has no year to show: its day and its month are asked for.
  const yearlyInputs = (date: string, onDate: (date: string) => void) => {
    const [month, day] = date.split('-').map(Number);
    const write = (m: number, d: number) => {
      // A leap year: 29 February comes back every four years.
      const last = daysInMonth(2024, m);
      onDate(`${String(m).padStart(2, '0')}-${String(Math.min(Math.max(1, d || 1), last)).padStart(2, '0')}`);
    };
    return [
      <input
        class="fk-props__input fk-props__input--day"
        type="number"
        min="1"
        max="31"
        aria-label={fkT('panel.closedDates.dayOfMonth')}
        value={String(day)}
        onChange={(event) => write(month, Math.round(Number(valueOf(event))))}
      />,
      <select
        class="fk-props__input fk-props__input--grow"
        aria-label={fkT('date.month')}
        onChange={(event) => write(Number(valueOf(event)), day)}
      >
        {Array.from({ length: 12 }, (_, index) => index + 1).map((m) => (
          <option value={m} selected={m === month}>
            {dayName(daysFromCivil(2024, m, 1), { month: 'long' }, locale)}
          </option>
        ))}
      </select>,
    ];
  };

  const dateInput = (label: string, date: string, onDate: (date: string) => void) => (
    <input
      class="fk-props__input fk-props__input--grow"
      type="date"
      aria-label={label}
      value={date}
      onChange={(event) => valueOf(event) && onDate(valueOf(event))}
    />
  );

  return [
    ...dates.map((date, index) => {
      const period = typeof date === 'object';
      const yearly = !period && date.length === 5;
      return (
        <div class="fk-props__closed" data-closed={index} key={index}>
          {period
            ? [
                dateInput(fkT('range.from'), date.from, (from) => replace(index, { from, to: date.to < from ? from : date.to })),
                dateInput(fkT('range.to'), date.to, (to) => replace(index, { from: date.from > to ? to : date.from, to })),
              ]
            : [
                yearly
                  ? yearlyInputs(date, (day) => replace(index, day))
                  : dateInput(fkT('panel.closedDates.day'), date, (day) => replace(index, day)),
                <label class="fk-props__day" title={fkT('panel.closedDates.yearly')}>
                  <input
                    type="checkbox"
                    data-yearly=""
                    checked={yearly}
                    onChange={(event) =>
                      replace(
                        index,
                        (event.target as HTMLInputElement).checked
                          ? date.slice(-5)
                          : `${new Date().getFullYear()}-${date.slice(-5)}`
                      )
                    }
                  />
                  <span>{fkT('panel.closedDates.yearly')}</span>
                </label>,
              ]}
          <button
            type="button"
            class="fk-props__remove"
            aria-label={fkT('panel.remove')}
            title={fkT('panel.remove')}
            onClick={() => replace(index)}
          >
            ✕
          </button>
        </div>
      );
    }),
    <div class="fk-props__adds">
      <button
        type="button"
        class="fk-props__add"
        data-add-closed="day"
        onClick={() => onCommit([...dates, new Date().toISOString().slice(0, 10)])}
      >
        {fkT('panel.closedDates.addDay')}
      </button>
      <button
        type="button"
        class="fk-props__add"
        data-add-closed="period"
        onClick={() => {
          const today = new Date().toISOString().slice(0, 10);
          onCommit([...dates, { from: today, to: today }]);
        }}
      >
        {fkT('panel.closedDates.addPeriod')}
      </button>
    </div>,
  ];
};
