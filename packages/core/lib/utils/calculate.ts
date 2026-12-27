import type { RulesLogic } from "json-logic-js";
import { applyLogic, logicProblem, logicScope, roundTo } from "./logic.js";
import type { FormClock } from "./moments.js";

/** `configs.calculate`: the value of the field, computed from the other answers. */
export interface Calculation {
    /** A JsonLogic expression; see `parseFormula` for the text authors write. */
    logic: RulesLogic;
    /** True lets the person write another value; the field is read-only otherwise. */
    manual?: boolean;
    /** Rounds a number to so many decimals. */
    decimals?: number;
}

type Configured = { configs?: Record<string, unknown> };

export function calculationOf(brick: Configured): Calculation | undefined {
    const calculate = brick.configs?.calculate as Calculation | undefined;
    return typeof calculate === "object" && calculate !== null && calculate.logic != null ? calculate : undefined;
}

/** True when the field always holds its calculation, so nobody writes in it. */
export const isCalculated = (brick: Configured): boolean => {
    const calculation = calculationOf(brick);
    return calculation !== undefined && calculation.manual !== true;
};

export const isEmptyValue = (value: unknown): boolean => value === undefined || value === null || value === "";

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

export const withoutEmpty = (data: Record<string, unknown>): Record<string, unknown> =>
    Object.fromEntries(Object.entries(data).filter(([, value]) => !isEmptyValue(value)));

const withoutEmptyCells = (value: unknown): unknown =>
    Array.isArray(value)
        ? value.map((row) =>
              isRecord(row)
                  ? Object.fromEntries(Object.entries(withoutEmpty(row)).map(([key, cell]) => [key, withoutEmptyCells(cell)]))
                  : row
          )
        : value;

const ARITHMETIC = new Set(["+", "-", "*", "/", "%", "min", "max", "round"]);

const plainVariable = (logic: unknown): unknown => {
    if (!isRecord(logic) || Object.keys(logic).join() !== "var") return undefined;
    const args = Array.isArray(logic.var) ? logic.var : [logic.var];
    return args.length === 1 ? args[0] : undefined;
};

/**
 * An unanswered question is null for JsonLogic, and null counts as 0 in a subtraction. Where a
 * number is expected it becomes "NaN", which spreads: the total stays empty until it can be known.
 */
const needingAnswers = (logic: unknown, numeric = false): unknown => {
    if (Array.isArray(logic)) return logic.map((item) => needingAnswers(item, numeric));
    if (!isRecord(logic) || Object.keys(logic).length !== 1) return logic;
    const [operation, raw] = Object.entries(logic)[0];
    const args = Array.isArray(raw) ? raw : [raw];
    if (operation === "var") return numeric && args.length === 1 ? { var: [args[0], "NaN"] } : logic;
    if (operation === "if" || operation === "?:")
        return {
            [operation]: args.map((arg, index) => needingAnswers(arg, numeric && (index % 2 === 1 || index === args.length - 1))),
        };
    const needed = { [operation]: args.map((arg) => needingAnswers(arg, ARITHMETIC.has(operation))) };
    if (operation !== "cat") return needed;
    // A text made of answers waits for them all.
    const names = args.map(plainVariable).filter((name) => name !== undefined);
    return names.length ? { if: [{ missing: names }, null, needed] } : needed;
};

const typed = (result: unknown, dataType: unknown, decimals: number | undefined): unknown => {
    if (isEmptyValue(result)) return undefined;
    let value = result;
    if ((dataType === "number" || dataType === "integer") && typeof value === "string") value = Number(value);
    if (typeof value === "number") {
        if (!Number.isFinite(value)) return undefined;
        if (typeof decimals === "number") value = roundTo(value, decimals);
    }
    switch (dataType) {
        case "number":
        case "integer":
            return typeof value === "number" ? value : undefined;
        case "string":
            return typeof value === "object" ? undefined : String(value);
        case "boolean":
            return typeof value === "boolean" ? value : undefined;
        case "array":
            return Array.isArray(value) ? value : undefined;
        case "object":
            return isRecord(value) ? value : undefined;
        default:
            return value;
    }
};

/** What the calculation gives on these answers, as the field holds it; undefined while an answer it needs is missing. */
export function calculate(
    { logic, decimals }: Pick<Calculation, "logic" | "decimals">,
    dataType: unknown,
    scope: Record<string, unknown> | undefined,
    clock?: FormClock
): unknown {
    if (logicProblem(logic) !== undefined) return undefined;
    const answers = Object.fromEntries(Object.entries(scope ?? {}).map(([key, value]) => [key, withoutEmptyCells(value)]));
    return typed(applyLogic(needingAnswers(logic), logicScope(answers, clock)), dataType, decimals);
}

/** Two values of a field that say the same thing; decimals that differ by the way they were added up do. */
export function sameValue(a: unknown, b: unknown): boolean {
    if (typeof a === "number" && typeof b === "number")
        return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
    if (isEmptyValue(a) || isEmptyValue(b)) return isEmptyValue(a) && isEmptyValue(b);
    if (Array.isArray(a) || Array.isArray(b))
        return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, index) => sameValue(item, b[index]));
    if (isRecord(a) && isRecord(b))
        return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((key) => sameValue(a[key], b[key]));
    return a === b;
}
