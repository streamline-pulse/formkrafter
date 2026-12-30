// ISO 3166-1 alpha-2 codes with their international dial codes (ITU-T E.164).
const RAW =
  "AF93 AX358 AL355 DZ213 AS1 AD376 AO244 AI1 AG1 AR54 AM374 AW297 AU61 AT43 AZ994 BS1 BH973 BD880 BB1 BY375 " +
  "BE32 BZ501 BJ229 BM1 BT975 BO591 BA387 BW267 BR55 IO246 VG1 BN673 BG359 BF226 BI257 KH855 CM237 CA1 CV238 " +
  "BQ599 KY1 CF236 TD235 CL56 CN86 CX61 CC61 CO57 KM269 CG242 CD243 CK682 CR506 CI225 HR385 CU53 CW599 CY357 " +
  "CZ420 DK45 DJ253 DM1 DO1 EC593 EG20 SV503 GQ240 ER291 EE372 SZ268 ET251 FK500 FO298 FJ679 FI358 FR33 GF594 " +
  "PF689 GA241 GM220 GE995 DE49 GH233 GI350 GR30 GL299 GD1 GP590 GU1 GT502 GG44 GN224 GW245 GY592 HT509 HN504 " +
  "HK852 HU36 IS354 IN91 ID62 IR98 IQ964 IE353 IM44 IL972 IT39 JM1 JP81 JE44 JO962 KZ7 KE254 KI686 XK383 KW965 " +
  "KG996 LA856 LV371 LB961 LS266 LR231 LY218 LI423 LT370 LU352 MO853 MG261 MW265 MY60 MV960 ML223 MT356 MH692 " +
  "MQ596 MR222 MU230 YT262 MX52 FM691 MD373 MC377 MN976 ME382 MS1 MA212 MZ258 MM95 NA264 NR674 NP977 NL31 NC687 " +
  "NZ64 NI505 NE227 NG234 NU683 NF672 KP850 MK389 MP1 NO47 OM968 PK92 PW680 PS970 PA507 PG675 PY595 PE51 PH63 " +
  "PL48 PT351 PR1 QA974 RE262 RO40 RU7 RW250 BL590 SH290 KN1 LC1 MF590 PM508 VC1 WS685 SM378 ST239 SA966 SN221 " +
  "RS381 SC248 SL232 SG65 SX1 SK421 SI386 SB677 SO252 ZA27 KR82 SS211 ES34 LK94 SD249 SR597 SJ47 SE46 CH41 SY963 " +
  "TW886 TJ992 TZ255 TH66 TL670 TG228 TK690 TO676 TT1 TN216 TR90 TM993 TC1 TV688 UG256 UA380 AE971 GB44 US1 UY598 " +
  "VI1 UZ998 VU678 VA39 VE58 VN84 WF681 EH212 YE967 ZM260 ZW263";

// The country read behind a dial code several share, when nothing else tells.
const PRIMARY_FOR_DIAL: Record<string, string> = {
  "1": "US", "7": "RU", "44": "GB", "39": "IT", "47": "NO", "61": "AU",
  "212": "MA", "262": "RE", "358": "FI", "590": "GP", "599": "CW",
};

// Where the first 0 of a national number is only dialled inside the country (06 12… is +33 6 12…).
// Benin, Ivory Coast, Congo or Italy are left out on purpose: their 0 belongs to the number.
const TRUNK_ZERO = new Set(
  (
    "FR GP GF MQ RE YT BL MF BE CH DE AT NL GB GG JE IM IE SE FI AX UA RO RS HR BA SI SK BG AL MK ME MD XK " +
    "MA EH DZ LY EG SD SS ET KE UG TZ RW CD ZM ZW MW NA ZA MG NG GH SL LR " +
    "TR IL PS JO LB SY SA AE IQ IR YE AM AZ GE KG AF PK IN BD LK CN TW JP KR KP MN VN KH LA TH MM MY ID PH AU NZ " +
    "AR BO BR EC PY PE VE UY"
  ).split(" ")
);

export interface Country {
  /** ISO 3166-1 alpha-2 code, in capitals. */
  code: string;
  /** Dial code, without the "+". */
  dial: string;
}

export interface CountryOption extends Country {
  name: string;
}

export const COUNTRIES: readonly Country[] = RAW.split(" ").map((entry) => ({
  code: entry.slice(0, 2),
  dial: entry.slice(2),
}));

const BY_CODE = new Map(COUNTRIES.map((country) => [country.code, country]));

export function countryByCode(code: unknown): Country | undefined {
  return typeof code === "string" ? BY_CODE.get(code.trim().toUpperCase()) : undefined;
}

type RegionNamer = { of(code: string): string | undefined };
// ES2021, and missing from some engines (older Hermes).
const DisplayNames = (Intl as unknown as {
  DisplayNames?: new (locales: string[], options: { type: "region" }) => RegionNamer;
}).DisplayNames;
const namers = new Map<string, RegionNamer | null>();

/** The country's name in this language; its code where the engine has no names. */
export function countryName(code: string, locale?: string): string {
  const lang = locale || "en";
  if (!namers.has(lang)) {
    try {
      namers.set(lang, DisplayNames ? new DisplayNames([lang], { type: "region" }) : null);
    } catch {
      namers.set(lang, null);
    }
  }
  try {
    return namers.get(lang)?.of(code.toUpperCase()) ?? code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}

/** The country codes of a setting, `"BJ, TG"` or `["bj", "tg"]`; unknown ones are dropped. */
export function parseCountryList(raw: unknown): string[] {
  const list = typeof raw === "string" ? raw.split(/[,;\s]+/) : Array.isArray(raw) ? raw.map(String) : [];
  return [...new Set(list.map((code) => code.trim().toUpperCase()).filter((code) => BY_CODE.has(code)))];
}

const collatorFor = (locale?: string) => {
  try {
    return new Intl.Collator(locale || "en");
  } catch {
    return new Intl.Collator("en");
  }
};

interface CountryList {
  preferred: CountryOption[];
  others: CountryOption[];
}

// Naming and sorting 250 countries at each key typed in a form would be felt.
const lists = new Map<string, CountryList>();

/**
 * The countries a field offers. `only` limits the list (empty = all of them);
 * `preferred` comes first, in the order given; the rest is sorted by name.
 */
export function listCountries(options: { locale?: string; only?: unknown; preferred?: unknown } = {}): CountryList {
  const only = parseCountryList(options.only);
  const cacheKey = [options.locale, only, parseCountryList(options.preferred)].join("|");
  const cached = lists.get(cacheKey);
  if (cached) return cached;
  const allowed = only.length ? COUNTRIES.filter((country) => only.includes(country.code)) : COUNTRIES;
  const toOption = (country: Country): CountryOption => ({
    ...country,
    name: countryName(country.code, options.locale),
  });
  const first = parseCountryList(options.preferred).filter((code) => allowed.some((country) => country.code === code));
  const collator = collatorFor(options.locale);
  const list = {
    preferred: first.map((code) => toOption(BY_CODE.get(code)!)),
    others: allowed
      .filter((country) => !first.includes(country.code))
      .map(toOption)
      .sort((a, b) => collator.compare(a.name, b.name)),
  };
  lists.set(cacheKey, list);
  return list;
}

/**
 * The country a field starts on: `configs.defaultCountry`, the only one it offers, or the region
 * of the language (`fr-BJ`). Undefined when none applies: the person chooses.
 */
export function startingCountry(configs: Record<string, unknown> | undefined, locale?: string): string | undefined {
  const only = parseCountryList(configs?.countries);
  const offered = (code?: string) => (code && (!only.length || only.includes(code)) ? code : undefined);
  const region = /^[a-z]{2,3}(?:[-_][a-z]{4})?[-_]([a-z]{2})\b/i.exec(locale ?? "")?.[1];
  return (
    offered(countryByCode(configs?.defaultCountry)?.code) ??
    (only.length === 1 ? only[0] : undefined) ??
    offered(countryByCode(region)?.code)
  );
}

export interface PhoneParts {
  /** The country read, undefined when the dial code is unknown. */
  country?: string;
  dial?: string;
  /** The digits of the national number. */
  national: string;
}

/**
 * Cuts an international number (+22901971234) into its country and national number. `hint`
 * settles which country when several share the dial code; without a "+", the value is read as
 * a national number of that country.
 */
export function splitPhone(value: unknown, hint?: string): PhoneParts {
  const raw = typeof value === "string" ? value.trim() : "";
  const hinted = countryByCode(hint);
  if (!raw.startsWith("+")) {
    return { country: hinted?.code, dial: hinted?.dial, national: raw.replace(/\D/g, "") };
  }
  const digits = raw.replace(/\D/g, "");
  // No dial code starts another one, so the first that matches is the right one.
  for (let length = 1; length <= Math.min(3, digits.length); length++) {
    const dial = digits.slice(0, length);
    const candidates = COUNTRIES.filter((country) => country.dial === dial);
    if (!candidates.length) continue;
    const country =
      (hinted?.dial === dial ? hinted : undefined) ??
      candidates.find((candidate) => candidate.code === PRIMARY_FOR_DIAL[dial]) ??
      candidates[0];
    return { country: country.code, dial, national: digits.slice(length) };
  }
  return { national: digits };
}

/** The number in E.164 (`+` and digits), from a country and a national number typed freely; undefined when empty. */
export function toE164(country: string | undefined, national: string): string | undefined {
  const entry = countryByCode(country);
  let digits = String(national ?? "").replace(/\D/g, "");
  if (!digits) return undefined;
  if (!entry) return `+${digits}`;
  if (TRUNK_ZERO.has(entry.code) && digits.length > 1) digits = digits.replace(/^0/, "");
  return `+${entry.dial}${digits}`;
}

/**
 * What a phone field stores for the text typed beside this country. A text that starts with
 * "+" or "00" brings its own dial code, and so its own country.
 */
export function readPhone(text: string, country?: string): { country?: string; value?: string } {
  const typed = text.trim().replace(/^00(?=[1-9])/, "+");
  if (!typed.startsWith("+")) return { country, value: toE164(country, typed) };
  const digits = typed.replace(/\D/g, "");
  if (!digits) return { country };
  return { country: splitPhone(typed, country).country ?? country, value: `+${digits}` };
}

/** `+`, then 7 to 15 digits that do not start with 0. */
export function isE164(value: unknown): boolean {
  return typeof value === "string" && /^\+[1-9][0-9]{6,14}$/.test(value);
}

/** The number as people read it, "+229 01 97 12 34 56"; anything but an international number as it is. */
export function formatPhone(value: unknown, hint?: string): string {
  if (typeof value !== "string") return "";
  const { dial, national } = value.startsWith("+") ? splitPhone(value, hint) : { dial: undefined, national: "" };
  if (!dial) return value;
  const odd = national.length % 2;
  const groups = [national.slice(0, odd), ...(national.slice(odd).match(/\d{2}/g) ?? [])].filter(Boolean);
  return [`+${dial}`, ...groups].join(" ");
}
