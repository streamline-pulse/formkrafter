import type { BrickSpec } from "../utils/brick-spec.js";
import { resolveLocalizedText } from "../utils/localized-text.js";
import { normalizeOptions } from "../utils/options.js";

/** The checks that read the value alone and that JSON Schema has no keyword for. */

const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** True when `value` falls on a whole number of `step`, give or take what floating point loses. */
const isWhole = (steps: number): boolean => {
    const size = Math.abs(steps);
    return size >= 1e15 || Math.abs(size - Math.floor(size + 0.5)) <= 1e-9 * Math.max(1, size);
};

const wordCount = (text: string): number => text.split(/\s+/).filter(Boolean).length;

const MEGABYTE = 1024 * 1024;

type FileValue = { name?: unknown; type?: unknown; size?: unknown; url?: unknown };

const everyFile = (value: unknown, passes: (file: FileValue) => boolean): boolean =>
    (Array.isArray(value) ? value : [value]).every((file) => typeof file === "object" && file !== null && passes(file as FileValue));

/** The bytes of a file: what it says, or what it carries when that is more; undefined when it says nothing. */
const sizeOf = ({ size, url }: FileValue): number | undefined => {
    const said = isNumber(size) ? size : undefined;
    const comma = typeof url === "string" && url.startsWith("data:") ? url.indexOf(";base64,") : -1;
    if (comma < 0) return said;
    const content = (url as string).slice(comma + 8).replace(/=+$/, "");
    return Math.max(said ?? 0, Math.floor((content.length * 3) / 4));
};

const typesOf = (accept: unknown): string[] =>
    typeof accept === "string"
        ? accept
              .split(",")
              .map((type) => type.trim().toLowerCase())
              .filter(Boolean)
        : [];

/** The same reading as the `accept` of a file input: `.pdf`, `image/*`, `image/png`. */
const isAccepted = ({ name, type }: FileValue, accepted: string[]): boolean => {
    const file = typeof name === "string" ? name.toLowerCase() : "";
    const mime = typeof type === "string" ? type.toLowerCase().split(";")[0].trim() : "";
    return accepted.some((candidate) => {
        if (candidate.startsWith(".")) return file.endsWith(candidate);
        if (candidate.endsWith("/*")) return mime.startsWith(candidate.slice(0, -1));
        return candidate === "*" || mime === candidate;
    });
};

type ValueCheck = {
    problem: (rule: unknown) => string | undefined;
    passes: (rule: unknown, value: unknown) => boolean;
};

const count = (rule: unknown) => (isNumber(rule) && rule % 1 === 0 && rule >= 0 ? undefined : "must be a whole number, 0 or more");

export const VALUE_CHECKS: Record<string, ValueCheck> = {
    step: {
        problem: (rule) => (isNumber(rule) && rule > 0 ? undefined : "must be a number above 0"),
        passes: (rule, value) => !isNumber(value) || isWhole(value / (rule as number)),
    },
    decimals: {
        problem: (rule) => (count(rule) === undefined && (rule as number) <= 10 ? undefined : "must be a whole number from 0 to 10"),
        passes: (rule, value) => !isNumber(value) || isWhole(value * 10 ** (rule as number)),
    },
    minWords: { problem: count, passes: (rule, value) => typeof value !== "string" || wordCount(value) >= (rule as number) },
    maxWords: { problem: count, passes: (rule, value) => typeof value !== "string" || wordCount(value) <= (rule as number) },
    inOptions: {
        problem: (rule) => (Array.isArray(rule) ? undefined : "must be a list"),
        passes: (rule, value) =>
            (Array.isArray(value) ? value : [value]).every(
                (item) => (typeof item === "string" || typeof item === "number" || typeof item === "boolean") && (rule as string[]).includes(String(item))
            ),
    },
    maxFileSize: {
        problem: (rule) => (isNumber(rule) && rule > 0 ? undefined : "must be a number of megabytes above 0"),
        passes: (rule, value) =>
            everyFile(value, (file) => {
                const size = sizeOf(file);
                return size !== undefined && size <= (rule as number) * MEGABYTE;
            }),
    },
    fileTypes: {
        problem: (rule) => (typesOf(rule).length ? undefined : "must list file types, such as .pdf, image/*"),
        passes: (rule, value) => everyFile(value, (file) => isAccepted(file, typesOf(rule))),
    },
};

/** The values a choice can take, when the form itself lists them. */
export const listedOptions = (brick: Pick<BrickSpec, "configs">, locale?: string): string[] | undefined => {
    const configs = brick.configs ?? {};
    const source = configs.optionsSource;
    if (configs.options === undefined || (source !== undefined && source !== "" && source !== "static")) return undefined;
    const text = (name: string) => (typeof configs[name] === "string" && configs[name] ? (configs[name] as string) : undefined);
    const options = normalizeOptions(resolveLocalizedText(configs.options, locale), text("labelKey"), text("valueKey"));
    return options.length ? options.map(({ value }) => value) : undefined;
};
