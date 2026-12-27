/**
 * Dates, times and their limits as forms hold them: ISO texts without an offset, on the
 * organisation's clock. Everything is computed on the calendar itself, never through `Date`,
 * so the browser, the phone and the servers find the same day.
 */

export type MomentKind = "date" | "datetime" | "time";

/** A limit that moves: from today, from now or from another answer, with a gap. */
export interface MomentBound {
    base: "today" | "now" | "field";
    /** The key of the other field when `base` is `field`; `stay.to` reads the end of a period. */
    field?: string;
    years?: number;
    months?: number;
    days?: number;
    hours?: number;
    minutes?: number;
}

/** A fixed date or time (`2026-12-31`, `2026-12-31T17:00`, `17:00`), or a limit that moves. */
export type MomentLimit = string | MomentBound;

/** What "today" and "now" mean for the form. */
export interface FormClock {
    /** The instant to read as now, or a local date and time (`2026-12-31T17:00`). Default: the system clock. */
    now?: Date | string;
    /** IANA name of the time zone (`Africa/Lome`). Default: what `setFkTimeZone` set, else the system's. */
    timeZone?: string;
}

/** Seconds on the local calendar since 1970-01-01T00:00; since midnight for a time. */
export interface Moment {
    kind: MomentKind;
    at: number;
}

const DAY = 86_400;
const UNITS = ["years", "months", "days", "hours", "minutes"] as const;
const MAX_GAP = 1_000_000;

const mod = (a: number, b: number) => ((a % b) + b) % b;

/** Days since 1970-01-01 of a proleptic Gregorian date. */
export function daysFromCivil(year: number, month: number, day: number): number {
    const y = month <= 2 ? year - 1 : year;
    const era = Math.floor(y / 400);
    const yoe = y - era * 400;
    const doy = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
    const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
    return era * 146_097 + doe - 719_468;
}

export function civilFromDays(days: number): { year: number; month: number; day: number } {
    const z = days + 719_468;
    const era = Math.floor(z / 146_097);
    const doe = z - era * 146_097;
    const yoe = Math.floor(
        (doe - Math.floor(doe / 1460) + Math.floor(doe / 36_524) - Math.floor(doe / 146_096)) / 365
    );
    const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
    const mp = Math.floor((5 * doy + 2) / 153);
    const month = mp + (mp < 10 ? 3 : -9);
    return {
        year: yoe + era * 400 + (month <= 2 ? 1 : 0),
        month,
        day: doy - Math.floor((153 * mp + 2) / 5) + 1,
    };
}

export function daysInMonth(year: number, month: number): number {
    if (month === 2) return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
    return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** 1 = Monday … 7 = Sunday. */
export const isoWeekday = (days: number): number => mod(days + 3, 7) + 1;

const MOMENT = /^(?:([0-9]{4})-([0-9]{2})-([0-9]{2}))?(?:(T)?([0-9]{2}):([0-9]{2})(?::([0-9]{2})(?:\.[0-9]{1,9})?)?)?$/;

/** Reads `2026-12-31`, `2026-12-31T17:00[:00]` or `17:00[:00]`; undefined for a day or an hour that does not exist. */
export function parseMoment(text: unknown): Moment | undefined {
    if (typeof text !== "string" || !text) return undefined;
    const match = MOMENT.exec(text);
    if (!match) return undefined;
    const [, y, mo, d, separator, h, mi, s] = match;
    // The T stands between a date and a time, and only there.
    if ((y !== undefined && h !== undefined) !== (separator !== undefined)) return undefined;

    let seconds = 0;
    if (h !== undefined) {
        const [hour, minute, second] = [Number(h), Number(mi), Number(s ?? 0)];
        if (hour > 23 || minute > 59 || second > 59) return undefined;
        seconds = hour * 3600 + minute * 60 + second;
        if (y === undefined) return { kind: "time", at: seconds };
    }
    const [year, month, day] = [Number(y), Number(mo), Number(d)];
    if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return undefined;
    return { kind: h === undefined ? "date" : "datetime", at: daysFromCivil(year, month, day) * DAY + seconds };
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

const clockText = (seconds: number): string =>
    `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor(seconds / 60) % 60)}`;

// An hour pushed past midnight by its gap reads 24:20: no hour of the day reaches it.
const hourText = (at: number): string => clockText(Math.max(0, at));

export const dayNumber = (moment: Moment): number => Math.floor(moment.at / DAY);

/** `2026-12-31` of a day number. */
export function isoDay(days: number): string {
    const { year, month, day } = civilFromDays(days);
    return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

/** The moment as forms hold it, to the minute. */
export function formatIsoMoment(moment: Moment): string {
    if (moment.kind === "time") return hourText(moment.at);
    const day = isoDay(dayNumber(moment));
    return moment.kind === "date" ? day : `${day}T${clockText(mod(moment.at, DAY))}`;
}

/** The moment as people read it, the date in the order of `pattern` (`DD/MM/YYYY`). */
export function formatMoment(moment: Moment, pattern: string): string {
    if (moment.kind === "time") return hourText(moment.at);
    const { year, month, day } = civilFromDays(dayNumber(moment));
    const date = pattern.replace("YYYY", pad(year, 4)).replace("MM", pad(month)).replace("DD", pad(day));
    return moment.kind === "date" ? date : `${date} ${clockText(mod(moment.at, DAY))}`;
}

const TIME_ZONE_KEY = Symbol.for("formkrafter.timeZone");
const globalStore = globalThis as unknown as Record<symbol, string | undefined>;

const formatters = new Map<string, Intl.DateTimeFormat>();

const partsIn = (timeZone: string, instant: Date): Record<string, string> => {
    let formatter = formatters.get(timeZone);
    if (!formatter) {
        formatter = new Intl.DateTimeFormat("en-US", {
            timeZone,
            hourCycle: "h23",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
        });
        formatters.set(timeZone, formatter);
    }
    return Object.fromEntries(formatter.formatToParts(instant).map((part) => [part.type, part.value]));
};

/**
 * The time zone "today" and "now" are read in, by every form of the page. Give the servers the
 * same one. Without an argument, back to the system's. Throws on a name that does not exist.
 */
export function setFkTimeZone(timeZone?: string): void {
    if (timeZone) partsIn(timeZone, new Date(0));
    globalStore[TIME_ZONE_KEY] = timeZone || undefined;
}

export const fkTimeZone = (): string | undefined => globalStore[TIME_ZONE_KEY];

/** Now on the form's clock, to the minute. */
export function localNow(clock?: FormClock): Moment {
    if (typeof clock?.now === "string") {
        const given = parseMoment(clock.now);
        if (!given || given.kind === "time") throw new Error(`"${clock.now}" is not a local date and time`);
        return { kind: "datetime", at: given.at - mod(given.at, 60) };
    }
    const instant = clock?.now ?? new Date();
    const timeZone = clock?.timeZone ?? fkTimeZone();
    const [year, month, day, hour, minute] = timeZone
        ? (({ year, month, day, hour, minute }) => [year, month, day, hour, minute].map(Number))(partsIn(timeZone, instant))
        : [instant.getFullYear(), instant.getMonth() + 1, instant.getDate(), instant.getHours(), instant.getMinutes()];
    return { kind: "datetime", at: daysFromCivil(year, month, day) * DAY + hour * 3600 + minute * 60 };
}

/** An answer by its key, or inside one: `stay.to`. */
export function answerAt(scope: Record<string, unknown> | undefined, path: string): unknown {
    if (!scope) return undefined;
    if (Object.prototype.hasOwnProperty.call(scope, path)) return scope[path];
    let current: unknown = scope;
    for (const part of path.split(".")) {
        if (typeof current !== "object" || current === null || Array.isArray(current) || !Object.prototype.hasOwnProperty.call(current, part))
            return undefined;
        current = (current as Record<string, unknown>)[part];
    }
    return current;
}

const isBound = (limit: unknown): limit is MomentBound =>
    typeof limit === "object" && limit !== null && !Array.isArray(limit) && "base" in limit;

/** What is wrong with a limit, whatever the answers; undefined when it can be used. */
export function limitProblem(limit: unknown): string | undefined {
    if (typeof limit === "string") return parseMoment(limit) ? undefined : "must be a date or a time that exists";
    if (!isBound(limit)) return "must be a date, a time or a limit with a base";
    if (limit.base !== "today" && limit.base !== "now" && limit.base !== "field") return "base must be today, now or field";
    if (limit.base === "field" && (typeof limit.field !== "string" || !limit.field)) return "field must be the key of a field";
    for (const unit of UNITS) {
        const gap = limit[unit] as unknown;
        if (gap === undefined || gap === null) continue;
        if (typeof gap !== "number" || !Number.isInteger(gap) || Math.abs(gap) > MAX_GAP) return `${unit} must be a whole number`;
    }
    return undefined;
}

/** The day number `months` later; the 31st plus one month is the last day of a shorter month. */
export function addMonths(day: number, months: number): number {
    const civil = civilFromDays(day);
    const index = civil.year * 12 + civil.month - 1 + months;
    const [year, month] = [Math.floor(index / 12), mod(index, 12) + 1];
    return daysFromCivil(year, month, Math.min(civil.day, daysInMonth(year, month)));
}

function shifted(moment: Moment, bound: MomentBound): Moment {
    const gap = (unit: (typeof UNITS)[number]) => bound[unit] ?? 0;
    const clock = gap("hours") * 3600 + gap("minutes") * 60;
    if (moment.kind === "time") return { kind: "time", at: moment.at + clock };

    const day = addMonths(dayNumber(moment), gap("years") * 12 + gap("months"));
    return {
        kind: moment.kind === "date" && clock ? "datetime" : moment.kind,
        at: (day + gap("days")) * DAY + mod(moment.at, DAY) + clock,
    };
}

const FIRST_DAY = daysFromCivil(1, 1, 1);
const LAST_DAY = daysFromCivil(9999, 12, 31);

/** The moment a limit stands for on these answers; undefined while the field it follows is empty or unreadable. */
export function resolveMoment(
    limit: MomentLimit,
    scope?: Record<string, unknown>,
    clock?: FormClock
): Moment | undefined {
    if (typeof limit === "string") return parseMoment(limit);
    if (!isBound(limit)) return undefined;
    const now = limit.base === "field" ? undefined : localNow(clock);
    const base = !now
        ? parseMoment(answerAt(scope, limit.field ?? ""))
        : limit.base === "today"
          ? ({ kind: "date", at: now.at - mod(now.at, DAY) } as const)
          : now;
    if (!base) return undefined;
    const moment = shifted(base, limit);
    if (moment.kind === "time") return moment;
    // Past the years a date can be written in, the limit says nothing.
    const day = dayNumber(moment);
    return day >= FIRST_DAY && day <= LAST_DAY ? moment : undefined;
}

/**
 * The limit read as the value is: its day for a date, its hour for a time or when only an hour
 * is given. `undefined` when they cannot be compared (a date with an hour).
 */
export function alignLimit(value: MomentKind, limit: Moment): Moment | undefined {
    if (value === "date") return limit.kind === "time" ? undefined : { kind: "date", at: dayNumber(limit) * DAY };
    if (value === "time") {
        if (limit.kind === "date") return undefined;
        return { kind: "time", at: limit.kind === "time" ? limit.at : mod(limit.at, DAY) };
    }
    return limit;
}

/** True when the value respects the limit; a limit that cannot be compared refuses nothing. */
export function withinLimit(value: Moment, limit: Moment, side: "earliest" | "latest"): boolean {
    const bound = alignLimit(value.kind, limit);
    if (!bound) return true;
    const at = value.kind === "datetime" && bound.kind === "time" ? mod(value.at, DAY) : value.at;
    if (side === "earliest") return at >= bound.at;
    // A last day includes all its hours.
    return at <= bound.at + (value.kind === "datetime" && bound.kind === "date" ? DAY - 1 : 0);
}

/** A closed day: `2026-12-25`, `12-25` every year, or a period, both ends included. */
export type ClosedDate = string | { from: string; to: string };

const yearly = (entry: string): { month: number; day: number } | undefined => {
    const match = /^([0-9]{2})-([0-9]{2})$/.exec(entry);
    if (!match) return undefined;
    const [month, day] = [Number(match[1]), Number(match[2])];
    return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(2000, month) ? { month, day } : undefined;
};

const fixedDay = (text: unknown): number | undefined => {
    const moment = parseMoment(text);
    return moment?.kind === "date" ? dayNumber(moment) : undefined;
};

export function closedDateProblem(entry: unknown): string | undefined {
    if (typeof entry === "string")
        return fixedDay(entry) === undefined && !yearly(entry) ? "must be a date, or MM-DD for every year" : undefined;
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) return "must be a date or a period";
    const { from, to } = entry as { from?: unknown; to?: unknown };
    const [start, end] = [fixedDay(from), fixedDay(to)];
    if (start === undefined || end === undefined) return "must have a date in from and to";
    return start > end ? "must end after it starts" : undefined;
}

export function isClosedDate(day: number, entries: readonly ClosedDate[]): boolean {
    return entries.some((entry) => {
        if (typeof entry !== "string") {
            const [start, end] = [fixedDay(entry.from), fixedDay(entry.to)];
            return start !== undefined && end !== undefined && day >= start && day <= end;
        }
        const every = yearly(entry);
        if (!every) return fixedDay(entry) === day;
        const civil = civilFromDays(day);
        return civil.month === every.month && civil.day === every.day;
    });
}

/**
 * The date (`2026-12-31`) a person typed in the order of `pattern` (`DD/MM/YYYY`): with any
 * separator or none, one digit or two for the day and the month, four for the year. A date typed
 * year first is read whatever the pattern. Undefined while it is incomplete or does not exist.
 */
export function parseTypedDate(text: string, pattern: string): string | undefined {
    const groups: string[] = text.trim().match(/[0-9]+/g) ?? [];
    const order = [...pattern.matchAll(/YYYY|MM|DD/g)].map(([part]) => part);
    let parts = groups;
    if (groups.length === 1 && groups[0].length === 8) {
        let at = 0;
        parts = order.map((part) => groups[0].slice(at, (at += part.length)));
    }
    if (parts.length !== 3) return undefined;
    const read = parts[0].length === 4 ? ["YYYY", "MM", "DD"] : order;
    const of = (part: string) => parts[read.indexOf(part)] ?? "";
    if (of("YYYY").length !== 4 || of("MM").length > 2 || of("DD").length > 2) return undefined;
    const iso = `${of("YYYY")}-${of("MM").padStart(2, "0")}-${of("DD").padStart(2, "0")}`;
    return parseMoment(iso) ? iso : undefined;
}
