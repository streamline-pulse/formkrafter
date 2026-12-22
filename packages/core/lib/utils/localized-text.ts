import { fkLocaleFallbacks } from "../i18n.js";

export type LocalizedText = string | Record<string, string>;

export function isLocalizedObject(
  value: unknown
): value is Record<string, string> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.keys(value).length > 0 &&
    Object.values(value).every((entry) => typeof entry === "string")
  );
}

/**
 * The entry of a localized text in the locale, else in the first language of the chain
 * `setFkLocale` set that it has, else its first entry; any other value as is.
 */
export function resolveLocalizedText(
  value: unknown,
  locale?: string,
  fallbacks: readonly string[] = fkLocaleFallbacks()
): unknown {
  if (!isLocalizedObject(value)) return value;

  if (locale && value[locale] !== undefined) return value[locale];

  for (const code of fallbacks) {
    if (value[code] !== undefined) return value[code];
  }

  return Object.values(value)[0];
}

export function resolveLocalizedRecord<T extends Record<string, unknown>>(
  record: T | undefined,
  locale?: string
): T | undefined {
  if (!record) return record;

  const resolved: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    resolved[key] =
      key === "options" && Array.isArray(value)
        ? value.map((option) =>
            option && typeof option === "object" && "label" in option
              ? { ...option, label: resolveLocalizedText((option as { label: unknown }).label, locale) }
              : option
          )
        : resolveLocalizedText(value, locale);
  }

  return resolved as T;
}
