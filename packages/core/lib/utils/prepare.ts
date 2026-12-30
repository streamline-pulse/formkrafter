import { getAffectedProperties, requireJsRuntime } from "../brick/utils.js";
import { rowScope, startingValue, type BrickSpec } from "./brick-spec.js";
import { calculate, calculationOf, isEmptyValue, sameValue, withoutEmpty } from "./calculate.js";
import type { FormClock } from "./moments.js";

type Data = Record<string, unknown>;

export interface PrepareOptions {
    /** Answers the host gives beside the form, read by its rules and its calculations. */
    context?: Data;
    clock?: FormClock;
    /** Given by a form being filled, never by a server. */
    filling?: {
        /** The answers before this change; absent when the form opens. */
        before?: Data;
        /** The fields this function emptied, kept from one change to the next: shown again, they start again. */
        cleared: Set<string>;
        /** True when a field is left or the form is sent: spaces and case wait for the end of the typing. */
        tidy?: boolean;
    };
}

type Level = {
    host?: Data;
    /** The answers around a row. */
    outer?: { collection: BrickSpec; scope: Data };
    clock?: FormClock;
    filling: boolean;
    clears?: boolean;
    /** The answers this change came with, and those before it. */
    given: Data;
    before?: Data;
    cleared?: Set<string>;
    tidy: boolean;
};

/** The text as `configs.trim` and `configs.textCase` (`upper`, `lower`) want it. */
export const tidyText = (brick: Pick<BrickSpec, "configs">, value: unknown): unknown => {
    if (typeof value !== "string") return value;
    const { trim, textCase } = brick.configs ?? {};
    const text = trim === true ? value.trim() : value;
    return textCase === "upper" ? text.toUpperCase() : textCase === "lower" ? text.toLowerCase() : text;
};

const isTidied = (brick: BrickSpec): boolean =>
    brick.configs?.trim === true || brick.configs?.textCase === "upper" || brick.configs?.textCase === "lower";

const isRow = (value: unknown): value is Data => typeof value === "object" && value !== null && !Array.isArray(value);

const scopeOf = (data: Data, level: Level): Data => {
    const present = withoutEmpty(data);
    return level.outer ? rowScope(level.outer.collection, level.outer.scope, present) : { ...present, ...level.host };
};

function settle(root: BrickSpec, start: Data, level: Level): Data {
    let data = start;
    let scope: Data | undefined;
    const answers = () => (scope ??= scopeOf(data, level));
    const write = (key: string, value: unknown) => {
        if (value === undefined) {
            if (!(key in data)) return;
            data = Object.fromEntries(Object.entries(data).filter(([name]) => name !== key));
        } else data = { ...data, [key]: value };
        scope = undefined;
    };

    const rows = (brick: BrickSpec, key: string, clears: boolean) => {
        const list = data[key];
        if (!Array.isArray(list)) return;
        const at = (source: Data | undefined, index: number): Data | undefined => {
            const row = Array.isArray(source?.[key]) ? (source[key] as unknown[])[index] : undefined;
            return isRow(row) ? row : undefined;
        };
        const outer = { collection: brick, scope: answers() };
        const settled = list.map((row, index) =>
            isRow(row)
                ? settle({ ...brick, type: "panel", rules: undefined, configs: undefined }, row, {
                      outer,
                      clock: level.clock,
                      filling: level.filling,
                      tidy: level.tidy,
                      clears,
                      given: at(level.given, index) ?? row,
                      before: at(level.before, index),
                  })
                : row
        );
        if (settled.some((row, index) => row !== list[index])) write(key, settled);
    };

    const walk = (brick: BrickSpec, parentHidden: boolean, parentClears: boolean) => {
        const affected = brick.rules?.length ? getAffectedProperties(brick.rules, answers()) : undefined;
        const hidden = parentHidden || affected?.hidden === true;
        const clears = typeof brick.configs?.clearWhenHidden === "boolean" ? brick.configs.clearWhenHidden : parentClears;
        const key = brick.configs?.key;

        if (key && brick.type !== "panel") {
            if (hidden && clears) {
                if (!isEmptyValue(data[key])) level.cleared?.add(key);
                write(key, undefined);
                return;
            }
            if (!hidden && level.cleared?.delete(key) && isEmptyValue(data[key])) {
                const value = startingValue(brick, level.clock);
                if (value !== undefined) write(key, value);
            }
            if (level.before && affected?.value !== undefined && !sameValue(data[key], affected.value)) write(key, affected.value);

            if (level.tidy && brick.type === "input") {
                const text = tidyText(brick, data[key]);
                if (text !== data[key]) write(key, text === "" ? undefined : text);
            }

            const calculation = calculationOf(brick);
            if (calculation && brick.type === "input") {
                const result = () => calculate(calculation, brick.dataType, answers(), level.clock);
                if (calculation.manual !== true) {
                    const value = result();
                    if (!sameValue(data[key], value)) write(key, value);
                } else if (level.filling && !(level.before && level.given[key] !== level.before[key])) {
                    // What the person wrote stays; what the calculation wrote follows the other answers.
                    const former = level.before && calculate(calculation, brick.dataType, scopeOf(level.before, level), level.clock);
                    if (isEmptyValue(data[key]) || (level.before && sameValue(level.given[key], former))) {
                        const value = result();
                        if (!sameValue(data[key], value)) write(key, value);
                    }
                }
            }
            if (brick.type === "collection") return rows(brick, key, clears);
        }
        if (brick.type === "collection") return;
        for (const child of brick.children ?? []) walk(child, hidden, clears);
    };

    walk(root, false, level.clears === true);
    return data;
}

const MAX_PASSES = 50;

/** How many fields can change another one; 0 when there is nothing to prepare. */
const movingParts = (brick: BrickSpec): number =>
    (brick.configs?.clearWhenHidden === true ? 1 : 0) +
    (calculationOf(brick) ? 1 : 0) +
    (isTidied(brick) ? 1 : 0) +
    (brick.rules ?? []).filter((rule) => rule.effects?.some((effect) => effect.property?.target === "value")).length +
    (brick.children ?? []).reduce((total, child) => total + movingParts(child), 0);

/**
 * The answers as the form's settings leave them: hidden fields emptied (`configs.clearWhenHidden`),
 * texts tidied (`configs.trim`, `configs.textCase`) and calculated ones computed (`configs.calculate`),
 * rows of collections included. Forms run it on every change; a server runs it on what it receives,
 * before `validateFormData`. Returns the same object when nothing changes.
 */
export function prepareFormData(spec: BrickSpec, data: Data, options: PrepareOptions = {}): Data {
    const parts = movingParts(spec);
    if (!parts) return data;
    requireJsRuntime(spec, "prepareFormData");
    const { context, clock, filling } = options;
    const level: Level = {
        host: context,
        clock: clock?.now === undefined ? { ...clock, now: new Date() } : clock,
        filling: filling !== undefined,
        tidy: filling === undefined || filling.tidy === true,
        given: data,
        before: filling?.before,
        cleared: filling?.cleared,
    };
    let current = data;
    for (let pass = 0; pass <= Math.min(parts, MAX_PASSES); pass++) {
        const next = settle(spec, current, level);
        if (next === current) break;
        current = next;
    }
    return current;
}
