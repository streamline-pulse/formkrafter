import type { JSONSchemaType } from "../validators/json-schema-type.js";
import { resolveLocalizedText } from "./localized-text.js";
import { defaultValidationMessage } from "../validators/default-messages.js";
import { schemaChecks } from "../validators/checks.js";
import type { Validator } from "../validators/validator.js";
import type { Validation } from "../validators/validation.js";
import type { Rule } from "../rules/rule.js";
import type { BrickType } from "./brick-type.js";
import type { BrickBaseConfigs } from "./common-brick-props.js";
import type { BrickStyles } from "../utils/brick-styles.js";
import { parseCountryList } from "./countries.js";
import { ratingStars } from "./rating.js";
import { alignLimit, formatIsoMoment, resolveMoment, type FormClock, type MomentBound, type MomentKind } from "./moments.js";

/** One column of a row: `auto`, `min-content`, `max-content`, `2fr`, `12rem`, `30%`, or `minmax(a, b)` of those. */
export type RowTrack = string;

/** Where a brick sits in its row: `columns` and `labels` on a row, `span` on one of its children. */
export interface BrickLayout {
    /**
     * On a row: the number of equal columns, so a lone field keeps its share instead of the whole width;
     * or one track size per column, e.g. `["auto", "1fr", "2fr"]`, so a checkbox column takes only its content.
     */
    columns?: number | RowTrack[];
    /** On a child of a row: how many of the row's columns it takes (1 by default). */
    span?: number;
    /**
     * On a row: `"hidden"` hides its fields' labels from view and keeps them as accessible names,
     * so a row of a table is one line high. A checkbox keeps its label beside the box.
     */
    labels?: "visible" | "hidden";
}

export interface BrickSpec {
    type: BrickType;
    dataType?: JSONSchemaType;
    id: string;
    name: string;
    category?: string;
    editable?: boolean;
    unWrapData?: boolean;
    isPrivate?: boolean;

    validators?: Validator[];
    validations?: Validation[];

    rules?: Rule[];

    configsForm?: BrickSpec;

    configs?: BrickBaseConfigs & Record<string, unknown>;
    styles?: BrickStyles<string>;
    layout?: BrickLayout;

    children?: BrickSpec[];
}

export function* iterateBricks(
    spec?: BrickSpec,
    path = "0"
): Generator<{ brick: BrickSpec; path: string }> {
    if (!spec) return;

    yield { brick: spec, path };

    for (const [index, child] of (spec.children ?? []).entries()) {
        yield* iterateBricks(child, `${path}.${index}`);
    }
}

export function* iterateSchemaBricks(spec?: BrickSpec): Generator<BrickSpec> {
    if (!spec) return;

    yield spec;

    if (spec.type === "collection") return;

    for (const child of spec.children ?? []) {
        yield* iterateSchemaBricks(child);
    }
}

/**
 * What the rules and the checks of a collection's row read: the row, then the answers around it.
 * A field of the row hides the outer answer of the same key, even while it is empty.
 */
export function rowScope(
    collection: BrickSpec,
    outer: Record<string, unknown> | undefined,
    row: Record<string, unknown> | undefined
): Record<string, unknown> {
    const scope = { ...outer };
    for (const child of collection.children ?? []) {
        for (const brick of iterateSchemaBricks(child)) {
            if (brick.configs?.key) delete scope[brick.configs.key];
        }
    }
    return { ...scope, ...row };
}

/** The bricks whose value is a date or an hour, with the format it must have. */
export const MOMENT_BRICKS: Readonly<Record<string, "date" | "datetime" | "time">> = {
    date: "date",
    datetime: "datetime",
    time: "time",
};

const startingMoment = (value: unknown, kind: MomentKind, clock?: FormClock): unknown => {
    if (typeof value !== "object" || value === null || !("base" in value)) return value;
    const moment = resolveMoment(value as MomentBound, undefined, clock);
    const aligned = moment && alignLimit(kind, moment);
    return aligned && formatIsoMoment({ kind, at: aligned.at });
};

/** The `defaultValue` of a brick; a date can start at today, at now, or some days away (`{ base: "today", days: 1 }`). */
export function startingValue(brick: BrickSpec, clock?: FormClock): unknown {
    const value = brick.configs?.defaultValue;
    const kind = Object.prototype.hasOwnProperty.call(MOMENT_BRICKS, brick.id) ? MOMENT_BRICKS[brick.id] : undefined;
    if (kind) return startingMoment(value, kind, clock);
    if (brick.id !== "date-range" || typeof value !== "object" || value === null) return value;
    return Object.fromEntries(Object.entries(value).map(([end, at]) => [end, startingMoment(at, "date", clock)]));
}

export function defaultFormData(
    spec?: BrickSpec,
    clock?: FormClock
): Record<string, unknown> {
    const defaults: Record<string, unknown> = {};

    for (const brick of iterateSchemaBricks(spec)) {
        const key = brick.configs?.key;
        if (!key || key in defaults || brick.configs?.defaultValue === undefined) continue;
        const value = startingValue(brick, clock);
        if (value !== undefined) defaults[key] = value;
    }

    return defaults;
}

/**
 * The validations that hold on these answers: a rule that sets `required` adds it or takes it away.
 * Renderers read them to mark the fields that must be answered.
 */
export function effectiveValidations(brick: BrickSpec, required: unknown): Validation[] | undefined {
    if (typeof required !== "boolean") return brick.validations;
    const own = brick.validations?.some(({ validator }) => validator === "required") === true;
    if (required === own) return brick.validations;
    return required
        ? [...(brick.validations ?? []), { validator: "required" }]
        : brick.validations?.filter(({ validator }) => validator !== "required");
}

/** `{label}` in a message is the name of the field: `configs.errorLabel`, or its label. */
export function labelled(message: string, brick: Pick<BrickSpec, "configs">, locale?: string): string {
    if (!message.includes("{label}")) return message;
    const { errorLabel, label, key } = brick.configs ?? {};
    const name = [errorLabel, label].map((text) => resolveLocalizedText(text, locale)).find((text) => typeof text === "string" && text);
    return message.split("{label}").join(String(name ?? key ?? ""));
}

/** What an empty required field says when the form gives no message of its own. */
export const requiredMessage = (brick: Pick<BrickSpec, "id">, locale?: string): string =>
    defaultValidationMessage(brick.id === "consent" ? "consent" : "required", locale);

export function buildValidationSchema(brickSpecs?: BrickSpec, locale?: string) {
    if (!brickSpecs) return;

    const properties: Record<string, unknown> = {};
    const required: string[] = [];
    const requiredErrorMessage: Record<string, string | undefined> = {};
    const messageOf = (raw: unknown): string | undefined => {
        const resolved = resolveLocalizedText(raw, locale);
        return typeof resolved === "string" ? resolved : undefined;
    };

    for (const brick of iterateSchemaBricks(brickSpecs)) {
        const key = brick.configs?.key;
        const dataType =
            brick.configs?.multiple === true && brick.dataType === "object"
                ? "array"
                : brick.dataType;

        if (!key || !dataType || dataType === "void") continue;

        const isRequired = brick.validations?.find(
            (validation) => validation.validator === "required"
        );

        const property: Record<string, unknown> = {
            type: dataType,
            nullable: !isRequired,
        };
        // A table that was never opened has no row.
        if (brick.type === "collection" && brick.validations?.some(({ validator, value }) => validator === "minItems" && value != null))
            property.missingIsEmpty = true;
        const messages: Record<string, string> = {
            type: defaultValidationMessage("type", locale),
        };

        for (const validation of brick.validations ?? []) {
            const { validator, value } = validation;
            const message =
                messageOf(validation.message) ??
                defaultValidationMessage(validator, locale, value);

            if (validator === "minLength" && value != null) {
                property.minLength = Number(value);
                messages.minLength = message;
            } else if (validator === "maxLength" && value != null) {
                property.maxLength = Number(value);
                messages.maxLength = message;
            } else if (validator === "min" && value != null) {
                property.minimum = Number(value);
                messages.minimum = message;
            } else if (validator === "max" && value != null) {
                property.maximum = Number(value);
                messages.maximum = message;
            } else if (validator === "pattern" && typeof value === "string" && value && property.pattern === undefined) {
                property.pattern = value;
                messages.pattern = message;
            } else if (validator === "minItems" && value != null) {
                property.minItems = Number(value);
                messages.minItems = message;
            } else if (validator === "maxItems" && value != null) {
                property.maxItems = Number(value);
                messages.maxItems = message;
            } else if (validator === "email") {
                property.format = "email";
                messages.format = message;
            } else if (validator === "url") {
                property.format = "uri";
                messages.format = message;
            }
        }

        // Identity bricks: the rule comes from the brick, not from a validation to tick.
        if (brick.id === "iban") {
            property.format = "identity-iban";
            messages.format = defaultValidationMessage("iban", locale);
        }
        if ((brick.id === "national-id" || brick.id === "tax-id") && typeof brick.configs?.idFormat === "string" && brick.configs.idFormat) {
            property.format = `identity-${brick.configs.idFormat}`;
            messages.format = defaultValidationMessage("identity", locale);
        }
        const moment = Object.prototype.hasOwnProperty.call(MOMENT_BRICKS, brick.id) ? MOMENT_BRICKS[brick.id] : undefined;
        if (moment && dataType === "string") {
            property.format = moment;
            messages.format = defaultValidationMessage(moment, locale);
        }
        if (brick.id === "date-range") {
            property.rangeDates = true;
            messages.rangeDates = defaultValidationMessage("date", locale);
            property.dateRange = true;
            messages.dateRange = defaultValidationMessage("dateRange", locale);
        }
        if (brick.id === "vehicle-plate") {
            const format = typeof brick.configs?.plateFormat === "string" && brick.configs.plateFormat ? brick.configs.plateFormat : "generic";
            property.format = `plate-${format}`;
            messages.format = defaultValidationMessage("plate", locale);
        }
        if (brick.id === "company-registry") {
            const format = typeof brick.configs?.registryFormat === "string" && brick.configs.registryFormat ? brick.configs.registryFormat : "generic";
            property.format = `registry-${format}`;
            messages.format = defaultValidationMessage("registry", locale);
        }
        if (brick.id === "country") {
            property.format = "country";
            messages.format = defaultValidationMessage("country", locale);
        }
        if (brick.id === "phone" && brick.configs?.countryPicker === true) {
            property.format = "phone-e164";
            messages.format = defaultValidationMessage("phone", locale);
        }
        const countries = property.format === "country" || property.format === "phone-e164" ? parseCountryList(brick.configs?.countries) : [];
        if (countries.length) {
            property.countries = countries;
            messages.countries = defaultValidationMessage("country", locale);
        }
        // Without `stars`, it may be a brick the app registered under this id, with its own scale.
        if (brick.id === "rating" && brick.configs?.stars != null) {
            property.stars = ratingStars(brick.configs);
            messages.stars = defaultValidationMessage("rating", locale, property.stars);
        }
        if (brick.id === "consent") property.missingUnlessTrue = true;
        if (brick.id === "mrz") {
            property.mrzValid = true;
            messages.mrzValid = defaultValidationMessage("mrz", locale);
        }

        const checks = schemaChecks(brick, dataType, locale);
        if (checks.length) property.checks = checks.map((check) => ({ ...check, message: labelled(check.message, brick, locale) }));

        property.errorMessage = Object.fromEntries(
            Object.entries(messages).map(([keyword, message]) => [keyword, labelled(message, brick, locale)])
        );

        properties[key] = property;

        if (isRequired) {
            required.push(key);
            requiredErrorMessage[key] = labelled(
                messageOf(isRequired.message) ?? requiredMessage(brick, locale),
                brick,
                locale
            );
        }
    }

    return {
        type: "object",
        properties,
        required,
        ...(Object.keys(requiredErrorMessage).length
            ? {
                errorMessage: {
                    required: requiredErrorMessage,
                },
            }
            : {}),
        additionalProperties: false,
    };
}
