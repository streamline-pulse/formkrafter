import { fullFormats } from "ajv-formats/dist/formats.js";
import { checkIdentity } from "../utils/identity.js";
import { countryByCode, isE164 } from "../utils/countries.js";
import { parseMrz } from "../utils/mrz.js";
import { PLATE_FORMATS, REGISTRY_FORMATS, checkCompanyRegistry, checkPlate } from "../utils/registries.js";
import { parseMoment } from "../utils/moments.js";
import { checkFailure, checkProblem, type CheckContext, type SchemaCheck } from "./checks.js";
import { linearRegExp, type LinearRegExp } from "./linear-regexp.js";

/**
 * The checks of the validation schema `buildValidationSchema` writes, run by
 * reading the schema: nothing is compiled to code, so no `eval` and no
 * `new Function`, and a strict Content Security Policy holds. The verdicts and
 * the messages are those Ajv gave with ajv-errors and ajv-formats.
 */

type PropertySchema = Record<string, unknown> & {
    type?: string | string[];
    nullable?: boolean;
    missingIsEmpty?: boolean;
    /** A consent that is not given counts as an answer that is missing. */
    missingUnlessTrue?: boolean;
    /** The codes a country, or the country of an international number, has to be among. */
    countries?: string[];
    stars?: number;
    checks?: SchemaCheck[];
    errorMessage?: Record<string, string | undefined>;
};

export type FormSchema = {
    properties: Record<string, PropertySchema>;
    required?: string[];
    errorMessage?: { required?: Record<string, string | undefined> };
};

const uri = fullFormats.uri as (value: string) => boolean;
const email = fullFormats.email as RegExp;

const IDENTITY_FORMATS = ["fr-nir", "bj-npi", "fr-siren", "fr-siret", "bj-ifu", "iban", ...Array.from({ length: 20 }, (_, i) => `digits-${i + 1}`)];

const FORMATS: Record<string, (value: string) => boolean> = {
    email: (value) => email.test(value),
    uri,
    date: (value) => parseMoment(value)?.kind === "date",
    datetime: (value) => parseMoment(value)?.kind === "datetime",
    time: (value) => parseMoment(value)?.kind === "time",
    country: (value) => countryByCode(value)?.code === value,
    "phone-e164": isE164,
    ...Object.fromEntries(IDENTITY_FORMATS.map((f) => [`identity-${f}`, (value: string) => checkIdentity(f, value)])),
    ...Object.fromEntries(PLATE_FORMATS.map(({ id }) => [`plate-${id}`, (value: string) => checkPlate(id, value)])),
    ...Object.fromEntries(REGISTRY_FORMATS.map(({ id }) => [`registry-${id}`, (value: string) => checkCompanyRegistry(id, value)])),
};

const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isInteger = (value: unknown): value is number => isNumber(value) && value % 1 === 0;
const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

const TYPES: Record<string, (value: unknown) => boolean> = {
    string: (v) => typeof v === "string",
    number: isNumber,
    integer: isInteger,
    boolean: (v) => typeof v === "boolean",
    object: isObject,
    array: Array.isArray,
    null: (v) => v === null,
};

const COUNTS = ["maxLength", "minLength", "maxItems", "minItems"] as const;
// The order the JSON Schema meta-schema lists its keywords in, which is the order it reports them.
const META_ORDER = ["maximum", "minimum", "maxLength", "minLength", "maxItems", "minItems"] as const;

const pointer = (key: string) => key.replace(/~/g, "~0").replace(/\//g, "~1");

/** What the meta-schema says of the numbers of a property; empty when they are well formed. */
function metaErrors(key: string, property: PropertySchema): string[] {
    const errors: string[] = [];
    for (const keyword of META_ORDER) {
        if (!(keyword in property)) continue;
        const value = property[keyword];
        const at = `data/properties/${pointer(key)}/${keyword}`;
        if ((COUNTS as readonly string[]).includes(keyword)) {
            if (!isInteger(value)) errors.push(`${at} must be integer`);
            if (typeof value === "number" && (value < 0 || Number.isNaN(value))) errors.push(`${at} must be >= 0`);
        } else if (!isNumber(value)) {
            errors.push(`${at} must be number`);
        }
    }
    for (const [index, check] of (property.checks ?? []).entries()) {
        const problem = checkProblem(check);
        if (problem) errors.push(`data/properties/${pointer(key)}/checks/${index} (${check.validator}) ${problem}`);
    }
    return errors;
}

export type CompiledSchema = (data: unknown, context?: CheckContext) => Record<string, string>;

/** Reads the schema once; throws, with Ajv's message, on what Ajv refused to compile. */
export function compileSchema(schema: FormSchema): CompiledSchema {
    const entries = Object.entries(schema.properties);
    const invalid = entries.flatMap(([key, property]) => metaErrors(key, property));
    if (invalid.length) throw new Error(`schema is invalid: ${invalid.join(", ")}`);

    const patterns = new Map<string, LinearRegExp>();
    for (const [key, property] of entries) {
        const more = (property.checks ?? []).filter(({ validator }) => validator === "pattern").map(({ value }) => value);
        for (const pattern of [property.pattern, ...more])
            if (typeof pattern === "string" && !patterns.has(pattern)) patterns.set(pattern, linearRegExp(pattern, "u"));
        if (typeof property.format === "string" && !(property.format in FORMATS))
            throw new Error(`unknown format "${property.format}" ignored in schema at path "#/properties/${pointer(key)}"`);
    }

    const failing = (property: PropertySchema, value: unknown): Set<string> => {
        const out = new Set<string>();
        const types = Array.isArray(property.type) ? property.type : [property.type];
        const typed = types.some((t) => TYPES[String(t)]?.(value) === true);
        if (!(property.nullable === true && value === null) && !typed) out.add("type");
        if (typeof value === "string") {
            const length = [...value].length;
            if (typeof property.minLength === "number" && length < property.minLength) out.add("minLength");
            if (typeof property.maxLength === "number" && length > property.maxLength) out.add("maxLength");
            if (typeof property.pattern === "string" && !patterns.get(property.pattern)!.test(value)) out.add("pattern");
            if (typeof property.format === "string" && !FORMATS[property.format](value)) out.add("format");
            if (property.countries && !property.countries.some((code) => (property.format === "country" ? value === code : value.startsWith(`+${countryByCode(code)?.dial}`))))
                out.add("countries");
        }
        if (isNumber(value)) {
            if (property.stars !== undefined && !(isInteger(value) && value >= 1 && value <= property.stars)) out.add("stars");
            if (typeof property.minimum === "number" && value < property.minimum) out.add("minimum");
            if (typeof property.maximum === "number" && value > property.maximum) out.add("maximum");
        }
        if (Array.isArray(value)) {
            if (typeof property.minItems === "number" && value.length < property.minItems) out.add("minItems");
            if (typeof property.maxItems === "number" && value.length > property.maxItems) out.add("maxItems");
        }
        if (property.rangeDates === true && isObject(value)) {
            const ends = [value.from, value.to].filter(Boolean);
            if (ends.some((end) => parseMoment(end)?.kind !== "date")) out.add("rangeDates");
        }
        if (property.dateRange === true && isObject(value)) {
            const { from, to } = value as { from?: string; to?: string };
            if (from && to && !(from <= to)) out.add("dateRange");
        }
        if (property.mrzValid === true && isObject(value)) {
            const { valid, raw } = value as { valid?: unknown; raw?: unknown };
            if (!(valid === true && typeof raw === "string" && parseMrz(raw)?.valid === true)) out.add("mrzValid");
        }
        return out;
    };

    const required = schema.required ?? [];
    const requiredMessages = schema.errorMessage?.required ?? {};

    // A period with one end is a period not given yet.
    const isMissing = (key: string, value: unknown): boolean =>
        value === undefined ||
        (schema.properties[key]?.missingUnlessTrue === true && value !== true) ||
        (schema.properties[key]?.dateRange === true && isObject(value) && !(value.from && value.to));

    return (data, context = {}) => {
        const errors: Record<string, string> = {};
        if (!isObject(data)) return errors;
        const byRule = context.required;
        const isRequired = (key: string) => byRule?.get(key) ?? required.includes(key);
        for (const [key, property] of entries) {
            const value = data[key] === undefined && property.missingIsEmpty === true && !isRequired(key) ? [] : data[key];
            if (value === undefined) continue;
            const failed = failing(property, value);
            // ajv-errors reports in the order of `errorMessage`; an empty message says nothing.
            for (const [keyword, message] of Object.entries(property.errorMessage ?? {})) {
                if (failed.has(keyword) && message) {
                    errors[key] = message;
                    break;
                }
            }
            for (const check of failed.size === 0 ? (property.checks ?? []) : []) {
                const message =
                    check.validator === "pattern"
                        ? typeof value === "string" && !patterns.get(check.value as string)!.test(value) && check.message
                        : checkFailure(check, value, context);
                if (message) {
                    errors[key] = message;
                    break;
                }
            }
        }
        const always = required.filter((key) => byRule?.get(key) !== false);
        const now = [...(byRule ?? [])].filter(([key, message]) => message !== false && !required.includes(key) && key in schema.properties);
        for (const [key, message] of [...always.map((key) => [key, requiredMessages[key]] as const), ...now]) {
            if (isMissing(key, data[key]) && !(key in errors) && message) errors[key] = message;
        }
        return errors;
    };
}
