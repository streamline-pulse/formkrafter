import type { BrickSpec } from "../utils/brick-spec.js";
import { buildValidationSchema, iterateSchemaBricks, labelled, requiredMessage } from "../utils/brick-spec.js";
import { resolveLocalizedText } from "../utils/localized-text.js";
import { validationWarnings } from "../utils/lint-spec.js";
import { defaultValidationMessage } from "./default-messages.js";
import { awaitsJsRuntime, evalBrickCode, getAffectedProperties } from "../brick/utils.js";
import { compileSchema, type CompiledSchema, type FormSchema } from "./schema-check.js";
import type { FormClock } from "../utils/moments.js";
import { rowScope } from "../utils/brick-spec.js";
import { collectUniqueChecks, repeatedAnswers } from "../utils/unique.js";

const validatorCache = new WeakMap<BrickSpec, Map<string, Compiled>>();

export type Validator =
    | "required"
    | "minLength"
    | "maxLength"
    | "min"
    | "max"
    | "pattern"
    | "minItems"
    | "maxItems"
    | "step"
    | "decimals"
    | "minWords"
    | "maxWords"
    | "inOptions"
    | "maxFileSize"
    | "fileTypes"
    | "email"
    | "url"
    | "earliest"
    | "latest"
    | "closedWeekdays"
    | "closedDates"
    | "check"
    | "unique"
    | "custom";

export type ValidationResult = {
    valid: boolean;
    errors: Record<string, string>;
    warnings?: string[];
};

/** Key of the error a result carries when the spec's validation schema does not compile. */
export const SCHEMA_ERROR_KEY = "$schema";
export const COMPILE_FAILURE_PREFIX = "the validation schema failed to compile, so the data was refused: ";

// A rule that cannot run neither hides nor requires anything: the verdict would be wrong, not late.
const JS_NOT_READY = "the form contains JavaScript and its parser is not loaded, so the data was refused: await loadJsRuntime() first";

type Compiled = { validate?: CompiledSchema; failure?: string };

const compiledValidator = (brickSpec: BrickSpec, locale?: string): Compiled => {
    let byLocale = validatorCache.get(brickSpec);
    if (!byLocale) {
        byLocale = new Map();
        validatorCache.set(brickSpec, byLocale);
    }

    const cacheKey = locale ?? "";
    let compiled = byLocale.get(cacheKey);

    if (!compiled) {
        const schema = buildValidationSchema(brickSpec, locale);
        try {
            compiled = schema ? { validate: compileSchema(schema as FormSchema) } : {};
        } catch (error) {
            const reason = error instanceof Error ? error.message : String(error);
            compiled = { failure: `${COMPILE_FAILURE_PREFIX}${reason}` };
        }
        byLocale.set(cacheKey, compiled);
    }

    return compiled;
};

const refused = (failure: string, locale?: string): ValidationResult => ({
    valid: false,
    errors: { [SCHEMA_ERROR_KEY]: defaultValidationMessage("schema", locale) },
    warnings: [failure],
});

/** The reason the spec, or the row template of one of its collections, cannot be validated; undefined when it can. */
export const validationSchemaFailure = (
    brickSpec: BrickSpec,
    locale?: string
): string | undefined => {
    const failure = compiledValidator(brickSpec, locale).failure;
    if (failure) return failure;
    for (const brick of iterateSchemaBricks(brickSpec)) {
        if (brick.type !== "collection") continue;
        const rowFailure = validationSchemaFailure(rowSpecOf(brick), locale);
        if (rowFailure) return rowFailure;
    }
    return undefined;
};

const customErrors = (
    brickSpec: BrickSpec,
    data: unknown,
    locale?: string
): Record<string, string> => {
    const errors: Record<string, string> = {};
    const dataMap = (data ?? {}) as Record<string, unknown>;

    for (const brick of iterateSchemaBricks(brickSpec)) {
        const key = brick.configs?.key;
        if (!key) continue;

        for (const validation of brick.validations ?? []) {
            if (validation.validator !== "custom" || !validation.customValidator) {
                continue;
            }

            const result = evalBrickCode(
                `const value = dataMap?.[${JSON.stringify(key)}];\n${validation.customValidator}`,
                dataMap
            );

            if (result === true || result === undefined || result === null) continue;
            if (key in errors) continue;

            if (typeof result === "string") errors[key] = result;
            else if (result instanceof Error) errors[key] = result.message;
            else {
                const resolved = resolveLocalizedText(validation.message, locale);
                const message = typeof resolved === "string" ? resolved : defaultValidationMessage("custom", locale);
                errors[key] = labelled(message, brick, locale);
            }
        }
    }

    return errors;
};

type RuleEffects = {
    hidden: Set<string>;
    /** The fields a rule requires, with the message, or frees. */
    required: Map<string, string | false>;
};

const ruleEffects = (
    brickSpec: BrickSpec,
    dataMap: Record<string, unknown> | undefined,
    locale?: string
): RuleEffects => {
    const hidden = new Set<string>();
    const required: RuleEffects["required"] = new Map();

    const walk = (brick: BrickSpec, parentHidden: boolean) => {
        const affected = brick.rules?.length ? getAffectedProperties(brick.rules, dataMap) : undefined;
        const isHidden = parentHidden || affected?.hidden === true;

        const key = brick.configs?.key;
        if (isHidden && key) hidden.add(key);
        if (key && affected?.required === false) required.set(key, false);
        if (key && affected?.required === true) required.set(key, labelled(requiredMessage(brick, locale), brick, locale));

        if (brick.type === "collection") return;
        for (const child of brick.children ?? []) walk(child, isHidden);
    };

    walk(brickSpec, false);
    return { hidden, required };
};

export const validateBrickSpecDataDetailed = (
    brickSpec: BrickSpec,
    data: unknown,
    locale?: string,
    ruleScope?: Record<string, unknown>,
    clock?: FormClock
): ValidationResult => {
    const failure = validationSchemaFailure(brickSpec, locale) ?? (awaitsJsRuntime(brickSpec) ? JS_NOT_READY : undefined);
    if (failure) return refused(failure, locale);
    const { validate } = compiledValidator(brickSpec, locale);

    const dataMap =
        ruleScope ??
        (typeof data === "object" && data !== null
            ? (data as Record<string, unknown>)
            : undefined);
    const { hidden, required } = ruleEffects(brickSpec, dataMap, locale);
    const errors: Record<string, string> = validate ? validate(data, { scope: dataMap, clock, required }) : {};

    for (const [key, message] of Object.entries(customErrors(brickSpec, data, locale))) {
        if (!(key in errors)) errors[key] = message;
    }

    for (const key of hidden) {
        delete errors[key];
    }

    return { valid: Object.keys(errors).length === 0, errors };
};

export const validateBrickSpecData = (
    brickSpec: BrickSpec,
    data: unknown,
    locale?: string
): boolean => validateBrickSpecDataDetailed(brickSpec, data, locale).valid;

const stripEmpty = (data: unknown): Record<string, unknown> => {
    if (typeof data !== "object" || data === null) return {};

    return Object.fromEntries(
        Object.entries(data as Record<string, unknown>).filter(
            ([, value]) => value !== "" && value !== null && value !== undefined
        )
    );
};

const rowSpecCache = new WeakMap<BrickSpec, BrickSpec>();

const rowSpecOf = (collection: BrickSpec): BrickSpec => {
    let rowSpec = rowSpecCache.get(collection);

    if (!rowSpec) {
        rowSpec = {
            type: "panel",
            id: "collection-row",
            name: "Row",
            configs: { key: `${collection.configs?.key ?? "collection"}_row` },
            children: collection.children ?? [],
        };
        rowSpecCache.set(collection, rowSpec);
    }

    return rowSpec;
};

/**
 * Validates submitted data against its spec: the rows of each collection too, their errors keyed
 * `items[0].field`. `ruleScope` adds the answers the host gives beside the form; `clock` says what
 * "today" is, for the limits that follow it.
 */
export const validateFormData = (
    brickSpec: BrickSpec,
    data: unknown,
    locale?: string,
    ruleScope?: Record<string, unknown>,
    clock?: FormClock
): ValidationResult => {
    const failure = validationSchemaFailure(brickSpec, locale) ?? (awaitsJsRuntime(brickSpec) ? JS_NOT_READY : undefined);
    if (failure) return refused(failure, locale);

    const present = stripEmpty(data);
    // Every check of a submission reads the same instant.
    const instant: FormClock = clock?.now === undefined ? { ...clock, now: new Date() } : clock;
    const result = validateLevel(brickSpec, present, locale, { ...present, ...ruleScope }, instant);
    const repeated = repeatedAnswers(collectUniqueChecks(brickSpec, present, locale, ruleScope));
    for (const [key, message] of Object.entries(repeated)) {
        if (!(key in result.errors) && message) result.errors[key] = message;
    }
    return { ...result, valid: Object.keys(result.errors).length === 0 };
};

const validateLevel = (
    brickSpec: BrickSpec,
    present: Record<string, unknown>,
    locale: string | undefined,
    scope: Record<string, unknown>,
    clock: FormClock
): ValidationResult => {
    const errors = {
        ...validateBrickSpecDataDetailed(brickSpec, present, locale, scope, clock).errors,
    };

    for (const brick of iterateSchemaBricks(brickSpec)) {
        if (brick.type !== "collection") continue;

        const key = brick.configs?.key;
        if (!key) continue;

        const rows = present[key];
        if (!Array.isArray(rows)) continue;

        const rowSpec = rowSpecOf(brick);
        rows.forEach((row, index) => {
            const cells = stripEmpty(row);
            const rowResult = validateLevel(rowSpec, cells, locale, rowScope(brick, scope, cells), clock);
            for (const [field, message] of Object.entries(rowResult.errors)) {
                const prefixed = `${key}[${index}].${field}`;
                if (!(prefixed in errors)) errors[prefixed] = message;
            }
        });
    }

    const warnings = validationWarnings(brickSpec);
    const result: ValidationResult = {
        valid: Object.keys(errors).length === 0,
        errors,
    };
    if (warnings.length) result.warnings = [...warnings];
    return result;
};
