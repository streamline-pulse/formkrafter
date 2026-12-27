import { fkLocale } from "../i18n.js";
import type { DayRules } from "../validators/checks.js";
import { civilFromDays, dayNumber, daysFromCivil, daysInMonth, isoWeekday, parseMoment } from "./moments.js";

/** How far the list of years goes when no limit says it. */
const YEARS_BACK = 120;
const YEARS_AHEAD = 30;

/** The month a day number is in, as whole weeks from Monday; the days of the months around it are null. */
export type CalendarMonth = {
    year: number;
    month: number;
    first: number;
    last: number;
    weeks: (number | null)[][];
};

export function calendarMonth(day: number): CalendarMonth {
    const { year, month } = civilFromDays(day);
    const first = daysFromCivil(year, month, 1);
    const last = first + daysInMonth(year, month) - 1;
    const start = first - isoWeekday(first) + 1;
    const weeks = Array.from({ length: Math.ceil((last - start + 1) / 7) }, (_, week) =>
        Array.from({ length: 7 }, (_, index) => {
            const at = start + week * 7 + index;
            return at < first || at > last ? null : at;
        })
    );
    return { year, month, first, last, weeks };
}

/** The day number of a date or of a date and time; undefined for anything else. */
export function dayOf(text?: unknown): number | undefined {
    const moment = parseMoment(text);
    return moment && moment.kind !== "time" ? dayNumber(moment) : undefined;
}

/** The first and the last day the limits leave, as day numbers. */
export const dayBounds = (rules: DayRules): { min: number; max: number } => ({
    min: dayOf(rules.min) ?? -Infinity,
    max: dayOf(rules.max) ?? Infinity,
});

/** The years a calendar offers: those the limits leave, and the one it shows. */
export function calendarYears(rules: DayRules, shown: number, today: number): number[] {
    const { min, max } = dayBounds(rules);
    const thisYear = civilFromDays(today).year;
    const from = Math.min(shown, Number.isFinite(min) ? civilFromDays(min).year : thisYear - YEARS_BACK);
    const to = Math.max(shown, Number.isFinite(max) ? civilFromDays(max).year : Math.max(thisYear, from) + YEARS_AHEAD);
    return Array.from({ length: to - from + 1 }, (_, index) => from + index);
}

/** The words of a day in the language of the form: `{ weekday: "long" }`, `{ month: "long", year: "numeric" }`… */
export function dayName(day: number, options: Intl.DateTimeFormatOptions, locale?: string): string {
    const format = (language: string) =>
        new Intl.DateTimeFormat(language, { ...options, timeZone: "UTC" }).format(day * 86_400_000);
    try {
        return format(locale ?? fkLocale() ?? "en");
    } catch {
        return format("en");
    }
}
