import jsonLogic from "json-logic-js";
import type { RulesLogic } from "json-logic-js";
import { addMonths, dayNumber, formatIsoMoment, localNow, parseMoment, type FormClock } from "./moments.js";

/** `null` stands for nothing in JsonLogic arithmetic (null - 5 is -5): what cannot be computed is NaN. */
const NOTHING = Number.NaN;

const daysOf = (value: unknown): number | undefined => {
    const moment = parseMoment(value);
    return moment && moment.kind !== "time" ? dayNumber(moment) : undefined;
};

const between = (from: unknown, to: unknown, count: (start: number, end: number) => number): number => {
    const [start, end] = [daysOf(from), daysOf(to)];
    if (start === undefined || end === undefined) return NOTHING;
    return start <= end ? count(start, end) : -count(end, start) + 0;
};

const wholeMonths = (start: number, end: number): number => {
    // No month is longer than 31 days, so this never counts one too many.
    let months = Math.floor((end - start) / 31);
    while (addMonths(start, months + 1) <= end) months++;
    return months;
};

const MAX_DECIMALS = 10;

/** Half away from zero, the way amounts are rounded: 1.005 gives 1.01, which its binary form alone would not. */
export function roundTo(value: number, decimals = 0): number {
    let factor = 1;
    for (let i = 0; i < Math.min(Math.max(Math.trunc(decimals) || 0, 0), MAX_DECIMALS); i++) factor *= 10;
    const scaled = Math.abs(value) * factor;
    // A number this large has no decimal left to round.
    if (!(scaled < 1e15)) return value;
    const rounded = Math.floor(scaled + scaled * 4.4e-16 + 0.5) / factor;
    return value < 0 ? 0 - rounded : rounded;
}

/** What forms compute beyond JsonLogic; the Python and Rust validators know them too. */
const OPERATIONS: Record<string, (...args: never[]) => unknown> = {
    round: (value: unknown, decimals?: unknown) => roundTo(Number(value ?? NOTHING), Number(decimals ?? 0)),
    daysBetween: (from: unknown, to: unknown) => between(from, to, (start, end) => end - start),
    monthsBetween: (from: unknown, to: unknown) => between(from, to, wholeMonths),
    yearsBetween: (from: unknown, to: unknown) =>
        between(from, to, (start, end) => Math.floor(wholeMonths(start, end) / 12)),
};
for (const [name, operation] of Object.entries(OPERATIONS)) jsonLogic.add_operation(name, operation as never);

export { jsonLogic };

const KNOWN = new Set([
    ...Object.keys(OPERATIONS),
    ..."== === != !== > >= < <= !! ! % in cat substr + * - / min max merge if ?: and or var missing missing_some filter map reduce all none some".split(" "),
]);

const isLogic = (logic: unknown): logic is Record<string, unknown> =>
    typeof logic === "object" && logic !== null && !Array.isArray(logic) && Object.keys(logic).length === 1;

const argumentsOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : [value]);

const unknownOperation = (logic: unknown): string | undefined => {
    if (Array.isArray(logic)) return logic.map(unknownOperation).find((name) => name !== undefined);
    if (!isLogic(logic)) return undefined;
    const [name, args] = Object.entries(logic)[0];
    return KNOWN.has(name) ? unknownOperation(argumentsOf(args)) : name;
};

/** What is wrong with a formula, whatever the answers; undefined when it can be evaluated. */
export function logicProblem(logic: unknown): string | undefined {
    if (!isLogic(logic)) return "must be a JsonLogic expression";
    const name = unknownOperation(logic);
    return name === undefined ? undefined : `unknown operation "${name}"`;
}

/** The answers, with what a formula reads beside them. */
export function logicScope(scope: Record<string, unknown> | undefined, clock?: FormClock): Record<string, unknown> {
    const now = formatIsoMoment(localNow(clock));
    return { ...scope, _today: now.slice(0, 10), _now: now };
}

/** The result, or undefined when the expression cannot be evaluated on these answers. */
export function applyLogic(logic: unknown, scope: Record<string, unknown>): unknown {
    try {
        return jsonLogic.apply(logic as RulesLogic, scope);
    } catch {
        return undefined;
    }
}
