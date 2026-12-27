/** Numbers as people write them: `1 234,5` in French, `1,234.5` in English. */

const formatter = (locale: string | undefined, options: Intl.NumberFormatOptions): Intl.NumberFormat => {
    try {
        return new Intl.NumberFormat(locale, options);
    } catch {
        return new Intl.NumberFormat("en", options);
    }
};

const partsOf = (locale?: string) => {
    const parts = formatter(locale, { useGrouping: true }).formatToParts(1234567.5);
    const text = (type: string, otherwise: string) => parts.find((part) => part.type === type)?.value ?? otherwise;
    return { decimal: text("decimal", "."), group: text("group", " ") };
};

/** The number with its thousands apart, and every decimal it has. */
export const formatNumberText = (value: unknown, locale?: string): string =>
    typeof value === "number" && Number.isFinite(value)
        ? formatter(locale, { useGrouping: true, maximumFractionDigits: 20 }).format(value)
        : "";

/** The number as it is typed: no thousands apart, the decimal sign of the language. */
export const editNumberText = (value: unknown, locale?: string): string =>
    typeof value === "number" && Number.isFinite(value) ? String(value).replace(".", partsOf(locale).decimal) : "";

/** Reads what was typed; undefined when it is not a number yet. A point is always read as a decimal sign, unless it groups. */
export const parseNumberText = (text: string, locale?: string): number | undefined => {
    const { decimal, group } = partsOf(locale);
    const compact = text.replace(/[\s'’]/g, "");
    const plain = (/\s/.test(group) ? compact : compact.split(group).join(""))
        .replace(decimal, ".")
        .replace("−", "-");
    return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(plain) ? Number(plain) : undefined;
};
