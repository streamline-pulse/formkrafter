import type { BrickSpec } from "./brick-spec.js";
import { isLocalizedObject } from "./localized-text.js";
import { applyPatch, type Operation } from "./fast-json-patch.js";
import type { SpecUpdate } from "../ops/ops.js";

/** The configs whose value people read: translated; keys, values and settings never are. */
export const TRANSLATABLE_CONFIGS = [
  "label",
  "description",
  "placeholder",
  "content",
  "tooltip",
  "submitLabel",
  "alt",
  "yesLabel",
  "noLabel",
] as const;

export type TranslatableKind =
  | (typeof TRANSLATABLE_CONFIGS)[number]
  | "options"
  | "option"
  | "message";

/** A text of a spec in one language, addressed by its JSON pointer in the spec. */
export interface TranslatableText {
  /** JSON pointer of the value, e.g. `/children/0/configs/label`. */
  pointer: string;
  kind: TranslatableKind;
  /** The key of the brick, or its name when it has none: what a person recognises. */
  brick: string;
  /** The text in the source language (its first entry when it has none in that language). */
  source: string;
  /** The text already in the target language, if any. */
  current?: string;
}

const escape = (segment: string | number) =>
  String(segment).replace(/~/g, "~0").replace(/\//g, "~1");

function sourceOf(value: unknown, sourceLocale: string): string | undefined {
  if (typeof value === "string") return value.trim() ? value : undefined;
  if (!isLocalizedObject(value)) return undefined;
  return value[sourceLocale] ?? Object.values(value)[0];
}

function currentOf(value: unknown, targetLocale: string): string | undefined {
  return isLocalizedObject(value) ? value[targetLocale] : undefined;
}

function visit(
  brick: BrickSpec,
  pointer: string,
  out: (pointer: string, kind: TranslatableKind, brick: string, value: unknown) => void
) {
  const configs = (brick.configs ?? {}) as Record<string, unknown>;
  const name = String(configs.key ?? brick.name ?? brick.id ?? "");
  for (const key of TRANSLATABLE_CONFIGS) {
    if (key in configs) out(`${pointer}/configs/${key}`, key, name, configs[key]);
  }
  const options = configs.options;
  if (Array.isArray(options)) {
    options.forEach((option, index) => {
      if (option && typeof option === "object" && "label" in option) {
        out(`${pointer}/configs/options/${index}/label`, "option", name, (option as { label: unknown }).label);
      }
    });
  } else if (options !== undefined) {
    out(`${pointer}/configs/options`, "options", name, options);
  }
  (brick.validations ?? []).forEach((validation, index) => {
    if (validation && "message" in validation) {
      out(`${pointer}/validations/${index}/message`, "message", name, validation.message);
    }
  });
  const children = brick.children;
  if (Array.isArray(children)) {
    children.forEach((child, index) =>
      visit(child as BrickSpec, `${pointer}/children/${escape(index)}`, out)
    );
  }
}

/** Every text of the spec a person reads, in the source language, with its target version. */
export function collectTranslatableTexts(
  spec: BrickSpec | undefined,
  sourceLocale: string,
  targetLocale: string
): TranslatableText[] {
  const texts: TranslatableText[] = [];
  if (!spec) return texts;
  visit(spec, "", (pointer, kind, brick, value) => {
    const source = sourceOf(value, sourceLocale);
    if (source === undefined) return;
    const current = currentOf(value, targetLocale);
    texts.push({ pointer, kind, brick, source, ...(current !== undefined && { current }) });
  });
  return texts;
}

/** How many texts of the spec have no version in `locale`. */
export function countMissingTranslations(
  spec: BrickSpec | undefined,
  locale: string,
  sourceLocale: string
): number {
  if (locale === sourceLocale) return 0;
  return collectTranslatableTexts(spec, sourceLocale, locale).filter(
    (text) => text.current === undefined || text.current === ""
  ).length;
}

function valueAt(spec: unknown, pointer: string): unknown {
  let at: unknown = spec;
  for (const raw of pointer.split("/").slice(1)) {
    const segment = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    if (!at || typeof at !== "object") return undefined;
    at = (at as Record<string, unknown>)[segment];
  }
  return at;
}

/**
 * Writes these texts in `targetLocale`, as one update the builder can undo. A plain string
 * becomes a table holding it in `sourceLocale`; a pointer that names no translatable text
 * (a key, a value, a setting) is ignored.
 */
export function translateSpec(
  spec: BrickSpec,
  sourceLocale: string,
  targetLocale: string,
  entries: ReadonlyArray<{ pointer: string; text: string }>
): SpecUpdate {
  const allowed = new Set(
    collectTranslatableTexts(spec, sourceLocale, targetLocale).map((t) => t.pointer)
  );
  const patches: Operation[] = [];
  const inverse: Operation[] = [];
  for (const { pointer, text } of entries) {
    if (!allowed.has(pointer)) continue;
    allowed.delete(pointer);
    const value = valueAt(spec, pointer);
    const next =
      typeof value === "string"
        ? { [sourceLocale]: value, [targetLocale]: text }
        : { ...(value as Record<string, string>), [targetLocale]: text };
    patches.push({ op: "replace", path: pointer, value: next });
    inverse.unshift({ op: "replace", path: pointer, value: JSON.parse(JSON.stringify(value)) });
  }
  return {
    spec: applyPatch(spec, patches, true, false).newDocument,
    patches,
    inverse,
  };
}

/** A copy of the spec with these texts written in `targetLocale` (see {@link translateSpec}). */
export function applyTranslations(
  spec: BrickSpec,
  sourceLocale: string,
  targetLocale: string,
  entries: ReadonlyArray<{ pointer: string; text: string }>
): BrickSpec {
  return translateSpec(spec, sourceLocale, targetLocale, entries).spec;
}
