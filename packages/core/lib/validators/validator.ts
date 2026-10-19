import { Ajv, type ErrorObject, type ValidateFunction } from "ajv";
import ajvErrors from "ajv-errors";
import addFormats from "ajv-formats";
import type { BrickSpec } from "../utils/brick-spec.js";
import { buildValidationSchema, iterateSchemaBricks } from "../utils/brick-spec.js";
import { resolveLocalizedText } from "../utils/localized-text.js";
import { validationWarnings } from "../utils/lint-spec.js";
import { defaultValidationMessage } from "./default-messages.js";
import { checkIdentity } from "../utils/identity.js";
import { PLATE_FORMATS, REGISTRY_FORMATS, checkCompanyRegistry, checkPlate } from "../utils/registries.js";
import { isE164 } from "../utils/countries.js";
import { evalBrickCode, getAffectedProperties } from "../brick/utils.js";

const ajv = new Ajv({ allErrors: true });
addFormats(ajv, ["email", "uri"]);
ajvErrors(ajv);
// Identifiants nationaux : un format ajv par regle (identity-fr-nir, identity-digits-10...).
for (const format of ["fr-nir", "bj-npi", "fr-siren", "fr-siret", "bj-ifu", "iban", ...Array.from({ length: 20 }, (_, i) => `digits-${i + 1}`)])
  ajv.addFormat(`identity-${format}`, (value: string) => checkIdentity(format, value));
// Registres publics : immatriculations et numeros d'entreprise par format.
for (const { id } of PLATE_FORMATS) ajv.addFormat(`plate-${id}`, (value: string) => checkPlate(id, value));
for (const { id } of REGISTRY_FORMATS) ajv.addFormat(`registry-${id}`, (value: string) => checkCompanyRegistry(id, value));
// Telephone avec choix du pays : numero international E.164.
ajv.addFormat("phone-e164", (value: string) => isE164(value));
// Zone MRZ : l'objet stocke porte le verdict des chiffres de controle.
// Plage de dates : la fin ne precede pas le debut (chaines ISO comparables).
ajv.addKeyword({
  keyword: "dateRange",
  type: "object",
  schemaType: "boolean",
  validate: (expected: boolean, value: { from?: string; to?: string }) =>
    !expected || !value?.from || !value?.to || value.from <= value.to,
});
ajv.addKeyword({
  keyword: "mrzValid",
  type: "object",
  schemaType: "boolean",
  validate: (expected: boolean, value: { valid?: boolean }) => !expected || value?.valid === true,
});

const validatorCache = new WeakMap<BrickSpec, Map<string, ValidateFunction>>();

export type Validator =
    | "required"
    | "minLength"
    | "maxLength"
    | "min"
    | "max"
    | "pattern"
    | "minItems"
    | "maxItems"
    | "email"
    | "url"
    | "custom";

export type ValidationResult = {
    valid: boolean;
    errors: Record<string, string>;
    warnings?: string[];
};

const compileFailures = new WeakMap<BrickSpec, string>();

const recordCompileFailure = (brickSpec: BrickSpec, error: unknown): void => {
    const reason = error instanceof Error ? error.message : String(error);
    compileFailures.set(
        brickSpec,
        `the validation schema failed to compile, so no rule was enforced: ${reason}`
    );
};

const compiledValidator = (
    brickSpec: BrickSpec,
    locale?: string
): ValidateFunction | undefined => {
    let byLocale = validatorCache.get(brickSpec);
    if (!byLocale) {
        byLocale = new Map();
        validatorCache.set(brickSpec, byLocale);
    }

    const cacheKey = locale ?? "";
    let validate = byLocale.get(cacheKey);

    if (!validate) {
        const schema = buildValidationSchema(brickSpec, locale);
        if (!schema) return undefined;

        try {
            validate = ajv.compile(schema);
        } catch (error) {
            recordCompileFailure(brickSpec, error);
            return undefined;
        }
        byLocale.set(cacheKey, validate);
    }

    return validate;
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
                errors[key] =
                    typeof resolved === "string"
                        ? resolved
                        : defaultValidationMessage("custom", locale);
            }
        }
    }

    return errors;
};

const keyOfError = (error: ErrorObject): string | undefined => {
    if (error.keyword === "required") {
        return (error.params as { missingProperty?: string }).missingProperty;
    }

    if (error.keyword === "errorMessage") {
        const inner = (error.params as { errors?: ErrorObject[] }).errors?.[0];
        return inner ? keyOfError(inner) : undefined;
    }

    return error.instancePath.split("/").filter(Boolean)[0];
};

const hiddenKeys = (
    brickSpec: BrickSpec,
    dataMap: Record<string, unknown> | undefined
): Set<string> => {
    const hidden = new Set<string>();

    const walk = (brick: BrickSpec, parentHidden: boolean) => {
        const isHidden =
            parentHidden ||
            (brick.rules?.length
                ? getAffectedProperties(brick.rules, dataMap).hidden === true
                : false);

        const key = brick.configs?.key;
        if (isHidden && key) hidden.add(key);

        if (brick.type === "collection") return;
        for (const child of brick.children ?? []) walk(child, isHidden);
    };

    walk(brickSpec, false);
    return hidden;
};

export const validateBrickSpecDataDetailed = (
    brickSpec: BrickSpec,
    data: unknown,
    locale?: string,
    ruleScope?: Record<string, unknown>
): ValidationResult => {
    const errors: Record<string, string> = {};
    const validate = compiledValidator(brickSpec, locale);

    if (validate && !validate(data)) {
        for (const error of validate.errors ?? []) {
            const key = keyOfError(error);
            if (key && !(key in errors) && error.message) {
                errors[key] = error.message;
            }
        }
    }

    for (const [key, message] of Object.entries(customErrors(brickSpec, data, locale))) {
        if (!(key in errors)) errors[key] = message;
    }

    const dataMap =
        ruleScope ??
        (typeof data === "object" && data !== null
            ? (data as Record<string, unknown>)
            : undefined);
    for (const key of hiddenKeys(brickSpec, dataMap)) {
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

export const validateFormData = (
    brickSpec: BrickSpec,
    data: unknown,
    locale?: string,
    ruleScope?: Record<string, unknown>
): ValidationResult => {
    const present = stripEmpty(data);
    const scope = ruleScope ? { ...present, ...ruleScope } : undefined;
    const errors = {
        ...validateBrickSpecDataDetailed(brickSpec, present, locale, scope).errors,
    };

    for (const brick of iterateSchemaBricks(brickSpec)) {
        if (brick.type !== "collection") continue;

        const key = brick.configs?.key;
        if (!key) continue;

        const rows = present[key];
        if (!Array.isArray(rows)) continue;

        const rowSpec = rowSpecOf(brick);
        rows.forEach((row, index) => {
            const rowResult = validateFormData(rowSpec, row, locale);
            for (const [field, message] of Object.entries(rowResult.errors)) {
                const prefixed = `${key}[${index}].${field}`;
                if (!(prefixed in errors)) errors[prefixed] = message;
            }
        });
    }

    const warnings = [...validationWarnings(brickSpec)];
    const compileFailure = compileFailures.get(brickSpec);
    if (compileFailure) warnings.push(compileFailure);
    const result: ValidationResult = {
        valid: Object.keys(errors).length === 0,
        errors,
    };
    if (warnings.length) result.warnings = warnings;
    return result;
};
