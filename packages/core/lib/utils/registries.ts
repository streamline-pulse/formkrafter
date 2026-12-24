/**
 * Public registries: vehicle plates and company registration numbers, each
 * checked against a named format (per country, or a generic one).
 */

const compact = (value: string) => value.replace(/[\s.-]/g, "").toUpperCase();

interface Format {
  id: string;
  label: string;
  /** Tested against the compacted, upper-cased value. */
  test: (value: string) => boolean;
  /** How a value is made ready to be tested, when it is more than its spaces and its case. */
  compact?: (value: string) => string;
  /** Display form of a valid value (compacted input). */
  format?: (value: string) => string;
}

// Spaces, slashes, dots and every dash a keyboard or a copied document gives: between two parts, any will do, or none.
const RCCM_SEPARATORS = /[\s./_\u2010-\u2015\u2212-]+/g;
const RCCM = /^([A-Z]{2})-?([A-Z]{3})-?(\d{2})-?(\d{4})-?([ABCEGK]\d{2})-?(\d{5})$/;
const RCCM_BEFORE_2019 = /^([A-Z]{2})-?([A-Z]{2,4})-?(\d{2,4})-?([A-Z])-?(\d{3,7})$/;

const group = (value: string, pattern: RegExp, template: string) => value.replace(pattern, template);

export const PLATE_FORMATS: Format[] = [
  {
    id: "fr",
    label: "France · AA-123-AA",
    test: (v) => /^[A-HJ-NP-Z]{2}\d{3}[A-HJ-NP-Z]{2}$/.test(v),
    format: (v) => group(v, /^([A-Z]{2})(\d{3})([A-Z]{2})$/, "$1-$2-$3"),
  },
  {
    id: "bj",
    label: "Bénin · AB 1234 RB",
    test: (v) => /^[A-Z]{1,2}\d{4}[A-Z]{2}$/.test(v),
    format: (v) => group(v, /^([A-Z]{1,2})(\d{4})([A-Z]{2})$/, "$1 $2 $3"),
  },
  {
    id: "ci",
    label: "Côte d’Ivoire · 1234 AB 01",
    test: (v) => /^\d{4}[A-Z]{2}\d{2}$/.test(v),
    format: (v) => group(v, /^(\d{4})([A-Z]{2})(\d{2})$/, "$1 $2 $3"),
  },
  {
    id: "sn",
    label: "Sénégal · AA 123 AA",
    test: (v) => /^[A-Z]{2}\d{3,4}[A-Z]{1,2}$/.test(v),
    format: (v) => group(v, /^([A-Z]{2})(\d{3,4})([A-Z]{1,2})$/, "$1 $2 $3"),
  },
  { id: "generic", label: "Libre (4 à 10 lettres ou chiffres)", test: (v) => /^[A-Z0-9]{4,10}$/.test(v) },
];

export const REGISTRY_FORMATS: Format[] = [
  {
    // The number of the 2019 nomenclature of OHADA, TG-LFW-01-2014-G10-00020: country, town, court,
    // year, kind of registration (a person, a company, a cooperative, an entreprenant, a grouping;
    // K was the cooperatives' letter before 2019), number. The older one, RB/COT/01 B 1234, is
    // still on the papers of companies registered before.
    id: "ohada-rccm",
    label: "OHADA · RCCM (TG-LFW-01-2014-B12-00020)",
    compact: (v) => v.replace(RCCM_SEPARATORS, "-").replace(/^-|-$/g, "").toUpperCase(),
    test: (v) => RCCM.test(v) || RCCM_BEFORE_2019.test(v),
    format: (v) => (RCCM.test(v) ? group(v, RCCM, "$1-$2-$3-$4-$5-$6") : group(v, RCCM_BEFORE_2019, "$1/$2/$3 $4 $5")),
  },
  {
    id: "fr-rcs",
    label: "France · RCS (SIREN + ville)",
    test: (v) => /^\d{9}RCS[A-Z]{2,}$/.test(v.replace(/[\s]/g, "")),
    format: (v) => v.replace(/^(\d{3})(\d{3})(\d{3})RCS(.+)$/, "$1 $2 $3 RCS $4"),
  },
  { id: "generic", label: "Libre (4 à 20 caractères)", test: (v) => /^[A-Z0-9/-]{4,20}$/.test(v) },
];

const find = (list: Format[], id: string) => list.find((format) => format.id === id);

/** Compact form kept in the data for plates (letters and digits only, upper case). */
export const compactPlate = (value: string): string => compact(value);

export function checkPlate(format: string, value: string): boolean {
  const rule = find(PLATE_FORMATS, format) ?? find(PLATE_FORMATS, "generic")!;
  return rule.test(compact(value));
}

export function formatPlate(format: string, value: string): string {
  const rule = find(PLATE_FORMATS, format);
  const compacted = compact(value);
  return rule?.format && rule.test(compacted) ? rule.format(compacted) : value.trim().toUpperCase();
}

/** Registry numbers keep their separators, only case and spaces are normalised, unless the format says more. */
const compactRegistry = (value: string, rule?: Format) =>
  rule?.compact ? rule.compact(value) : value.replace(/\s+/g, "").toUpperCase();

export function checkCompanyRegistry(format: string, value: string): boolean {
  const rule = find(REGISTRY_FORMATS, format) ?? find(REGISTRY_FORMATS, "generic")!;
  return rule.test(compactRegistry(value, rule));
}

export function formatCompanyRegistry(format: string, value: string): string {
  const rule = find(REGISTRY_FORMATS, format);
  const compacted = compactRegistry(value, rule);
  return rule?.format && rule.test(compacted) ? rule.format(compacted) : value.trim().toUpperCase();
}
