import {
    closedDateProblem,
    dayNumber,
    formatIsoMoment,
    formatMoment,
    alignLimit,
    isClosedDate,
    isoWeekday,
    limitProblem,
    parseMoment,
    resolveMoment,
    withinLimit,
    type ClosedDate,
    type FormClock,
    type Moment,
    type MomentKind,
    type MomentLimit,
} from "../utils/moments.js";
import { labelled, type BrickSpec } from "../utils/brick-spec.js";
import { calculate, calculationOf, isCalculated, sameValue, type Calculation } from "../utils/calculate.js";
import { applyLogic, logicProblem, logicScope } from "../utils/logic.js";
import type { Validation } from "./validation.js";
import { defaultValidationMessage } from "./default-messages.js";
import { resolveLocalizedText } from "../utils/localized-text.js";
import { VALUE_CHECKS, listedOptions } from "./value-checks.js";

/**
 * The checks that depend on more than the value: the clock, the other answers. The validation
 * schema lists them under `checks`, in the order the author wrote them, and the first one that
 * fails gives the message.
 */
export type SchemaCheck = {
    validator: string;
    value?: unknown;
    message: string;
    /** How a date is written in `{value}`. */
    dateFormat?: string;
};

export type CheckContext = {
    scope?: Record<string, unknown>;
    clock?: FormClock;
    /** The fields the rules require now, with their message, or free (`false`). */
    required?: ReadonlyMap<string, string | false>;
};

const DATE_LIMITS = new Set(["earliest", "latest"]);
const DATE_CHECKS = new Set([...DATE_LIMITS, "closedWeekdays", "closedDates"]);

const CHECKS = new Set([...DATE_CHECKS, "check", "pattern", ...Object.keys(VALUE_CHECKS)]);

/** The checks a brick asks for, as the schema carries them. The schema has a keyword for its first pattern. */
export function schemaChecks(
    brick: Pick<BrickSpec, "validations" | "configs">,
    dataType: unknown,
    locale?: string
): SchemaCheck[] {
    const checks: SchemaCheck[] = [];
    let patterns = 0;
    for (const { validator, value: written, message } of brick.validations ?? []) {
        const value = validator === "inOptions" ? listedOptions(brick, locale) : written;
        if (value === undefined || value === null || value === "" || !CHECKS.has(validator)) continue;
        if (validator === "pattern" && (typeof value !== "string" || patterns++ === 0)) continue;
        const resolved = resolveLocalizedText(message, locale);
        checks.push({
            validator,
            value,
            message: typeof resolved === "string" ? resolved : defaultValidationMessage(validator, locale, DATE_LIMITS.has(validator) ? "{value}" : value),
            ...(DATE_LIMITS.has(validator) ? { dateFormat: defaultValidationMessage("dateFormat", locale) } : {}),
        });
    }
    const calculation = calculationOf(brick);
    if (calculation && isCalculated(brick)) {
        const { logic, decimals } = calculation;
        checks.push({
            validator: "calculated",
            value: { logic, ...(typeof decimals === "number" ? { decimals } : {}), dataType },
            message: defaultValidationMessage("calculated", locale),
        });
    }
    return checks;
}

/** What is wrong with a check, whatever the data; undefined when it can run. */
export function checkProblem({ validator, value }: SchemaCheck): string | undefined {
    if (validator in VALUE_CHECKS) return VALUE_CHECKS[validator].problem(value);
    if (DATE_LIMITS.has(validator)) return limitProblem(value);
    if (validator === "pattern") return undefined;
    if (validator === "check") return logicProblem(value);
    if (validator === "calculated") return logicProblem((value as Calculation).logic);
    if (!Array.isArray(value)) return "must be a list";
    if (validator === "closedWeekdays")
        return value.every((day) => Number.isInteger(day) && day >= 1 && day <= 7)
            ? undefined
            : "must list days from 1 (Monday) to 7 (Sunday)";
    return value.map(closedDateProblem).find((problem) => problem !== undefined);
}

/** The moments a value holds: itself, or the two ends of a period. */
const momentsOf = (value: unknown): Moment[] => {
    const texts =
        typeof value === "object" && value !== null && !Array.isArray(value)
            ? [(value as { from?: unknown }).from, (value as { to?: unknown }).to]
            : [value];
    return texts.map(parseMoment).filter((moment): moment is Moment => moment !== undefined);
};

const momentFailure = (check: SchemaCheck, moment: Moment, context: CheckContext): string | undefined => {
    if (check.validator === "earliest" || check.validator === "latest") {
        const limit = resolveMoment(check.value as MomentLimit, context.scope, context.clock);
        if (!limit || withinLimit(moment, limit, check.validator)) return undefined;
        const shown = alignLimit(moment.kind, limit) ?? limit;
        return check.message.replace("{value}", () => formatMoment(shown, check.dateFormat ?? "YYYY-MM-DD"));
    }
    if (moment.kind === "time") return undefined;
    const day = dayNumber(moment);
    const closed =
        check.validator === "closedWeekdays"
            ? (check.value as number[]).includes(isoWeekday(day))
            : isClosedDate(day, check.value as ClosedDate[]);
    return closed ? check.message : undefined;
};

/** The message of the check when the value fails it; undefined when it passes. */
export function checkFailure(check: SchemaCheck, value: unknown, context: CheckContext): string | undefined {
    if (check.validator in VALUE_CHECKS)
        return VALUE_CHECKS[check.validator].passes(check.value, value) ? undefined : check.message;
    if (check.validator === "check")
        return applyLogic(check.value, { ...logicScope(context.scope, context.clock), _value: value }) === true
            ? undefined
            : check.message;
    if (check.validator === "calculated") {
        const { dataType, ...calculation } = check.value as Calculation & { dataType?: unknown };
        return sameValue(calculate(calculation, dataType, context.scope, context.clock), value) ? undefined : check.message;
    }
    for (const moment of momentsOf(value)) {
        const message = momentFailure(check, moment, context);
        if (message !== undefined) return message;
    }
    return undefined;
}

export type DayRules = {
    /** The first and the last moments the limits leave, as the field holds them. */
    min?: string;
    max?: string;
    /** Why this day (`2026-12-31`) cannot be chosen, in the words of the check; undefined when it can. */
    refusal: (day: string) => string | undefined;
};

/** What a date picker greys out, from the same checks as the validation. */
export function dayRules(
    validations: readonly Validation[] | undefined,
    kind: MomentKind,
    context: CheckContext = {},
    locale?: string
): DayRules {
    const checks = schemaChecks({ validations: validations && [...validations] }, undefined, locale).filter(
        (check) => DATE_CHECKS.has(check.validator) && checkProblem(check) === undefined
    );
    const limitOf = (side: "earliest" | "latest"): string | undefined => {
        const moments = checks
            .filter((check) => check.validator === side)
            .map((check) => resolveMoment(check.value as MomentLimit, context.scope, context.clock))
            .map((limit) => limit && alignLimit(kind, limit))
            .filter((limit): limit is Moment => limit !== undefined && (kind === "time" || limit.kind !== "time"));
        if (!moments.length) return undefined;
        const at = moments.map((moment) => moment.at);
        return formatIsoMoment(moments[at.indexOf(side === "earliest" ? Math.max(...at) : Math.min(...at))]);
    };
    return {
        min: limitOf("earliest"),
        max: limitOf("latest"),
        refusal: (day) => {
            const moment = parseMoment(day);
            if (!moment) return undefined;
            for (const check of checks) {
                const message = momentFailure(check, moment, context);
                if (message !== undefined) return message;
            }
            return undefined;
        },
    };
}

/** Why the validations named refuse this value, in their words; undefined when they accept it. For a file, before it is sent. */
export function valueRefusal(
    brick: Pick<BrickSpec, "validations" | "configs">,
    validators: readonly string[],
    value: unknown,
    locale?: string
): string | undefined {
    for (const check of schemaChecks({ ...brick, configs: undefined }, undefined, locale)) {
        if (!validators.includes(check.validator) || checkProblem(check) !== undefined) continue;
        const message = checkFailure(check, value, {});
        if (message !== undefined) return labelled(message, brick, locale);
    }
    return undefined;
}
