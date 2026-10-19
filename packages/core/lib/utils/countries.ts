// Pays (ISO 3166-1 alpha-2) et indicatifs telephoniques internationaux (UIT-T E.164).
// Quand plusieurs pays partagent un indicatif (+1, +7, +44…), le premier de la
// liste est celui retenu par defaut pour lire un numero sans autre indice.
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

// Pays dont l'indicatif partage est d'abord attribue a un autre (lecture d'un numero).
const PRIMARY_FOR_DIAL: Record<string, string> = {
  "1": "US", "7": "RU", "44": "GB", "39": "IT", "47": "NO", "61": "AU",
  "212": "MA", "262": "RE", "358": "FI", "590": "GP", "599": "CW",
};

// Pays ou le 0 initial du numero national est un prefixe d'acces interurbain,
// a retirer au format international (06 12 34 56 78 -> +33 6 12 34 56 78).
// Le Benin ou la Cote d'Ivoire n'y figurent pas : leur 0 fait partie du numero.
const TRUNK_ZERO = new Set([
  "FR", "BE", "CH", "DE", "AT", "NL", "GB", "IE", "NG", "GH", "KE", "ZA", "MA", "DZ", "EG", "IN", "CN", "JP", "AU", "NZ", "TR",
]);

export interface Country {
  /** Code ISO 3166-1 alpha-2, en majuscules. */
  code: string;
  /** Indicatif sans le « + ». */
  dial: string;
}

export interface CountryOption extends Country {
  name: string;
  flag: string;
}

export const COUNTRIES: readonly Country[] = RAW.split(" ").map((entry) => ({
  code: entry.slice(0, 2),
  dial: entry.slice(2),
}));

const BY_CODE = new Map(COUNTRIES.map((country) => [country.code, country]));

export function countryByCode(code: unknown): Country | undefined {
  return typeof code === "string" ? BY_CODE.get(code.trim().toUpperCase()) : undefined;
}

/** Drapeau emoji d'un code pays (indicateurs regionaux Unicode). */
export function countryFlag(code: string): string {
  const upper = code.toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper)) return "";
  return String.fromCodePoint(...[...upper].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65));
}

type RegionNamer = { of(code: string): string | undefined };
// Intl.DisplayNames (ES2021) manque sur certains moteurs (anciens Hermes) : lu sans le typer.
const DisplayNames = (Intl as unknown as {
  DisplayNames?: new (locales: string[], options: { type: "region" }) => RegionNamer;
}).DisplayNames;
const namers = new Map<string, RegionNamer | null>();

/** Nom du pays dans la langue demandee, le code a defaut d'Intl.DisplayNames. */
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

/** Liste de codes pays depuis un reglage : « BJ, TG » ou ['bj', 'tg']. Codes inconnus ignores. */
export function parseCountryList(raw: unknown): string[] {
  const list = typeof raw === "string" ? raw.split(/[,;\s]+/) : Array.isArray(raw) ? raw.map(String) : [];
  return [...new Set(list.map((code) => code.trim().toUpperCase()).filter((code) => BY_CODE.has(code)))];
}

/**
 * Pays proposes dans un choix : `only` restreint la liste (vide = tous),
 * `preferred` remonte certains pays en tete, dans l'ordre donne ; le reste est
 * trie par nom dans la langue d'affichage.
 */
export function listCountries(options: { locale?: string; only?: unknown; preferred?: unknown } = {}): {
  preferred: CountryOption[];
  others: CountryOption[];
} {
  const only = parseCountryList(options.only);
  const allowed = only.length ? COUNTRIES.filter((country) => only.includes(country.code)) : COUNTRIES;
  const toOption = (country: Country): CountryOption => ({
    ...country,
    name: countryName(country.code, options.locale),
    flag: countryFlag(country.code),
  });
  const preferredCodes = parseCountryList(options.preferred).filter((code) => allowed.some((country) => country.code === code));
  const collator = new Intl.Collator(options.locale || "en");
  return {
    preferred: preferredCodes.map((code) => toOption(BY_CODE.get(code)!)),
    others: allowed
      .filter((country) => !preferredCodes.includes(country.code))
      .map(toOption)
      .sort((a, b) => collator.compare(a.name, b.name)),
  };
}

export interface PhoneParts {
  /** Pays reconnu, `undefined` si l'indicatif est inconnu. */
  country?: string;
  dial?: string;
  /** Chiffres du numero national, sans indicatif. */
  national: string;
}

/**
 * Decoupe un numero international (+22901971234) en pays et numero national.
 * L'indicatif le plus long qui correspond l'emporte ; `hint` departage les
 * pays qui le partagent (+1 : Etats-Unis, Canada…). Une valeur sans « + »
 * est lue comme un numero national du pays `hint`.
 */
export function splitPhone(value: unknown, hint?: string): PhoneParts {
  const raw = typeof value === "string" ? value.trim() : "";
  const hinted = countryByCode(hint);
  if (!raw.startsWith("+")) {
    return { country: hinted?.code, dial: hinted?.dial, national: raw.replace(/\D/g, "") };
  }
  const digits = raw.replace(/\D/g, "");
  for (let length = Math.min(4, digits.length); length >= 1; length--) {
    const dial = digits.slice(0, length);
    const candidates = COUNTRIES.filter((country) => country.dial === dial);
    if (!candidates.length) continue;
    const country =
      (hinted && hinted.dial === dial ? hinted : undefined) ??
      candidates.find((candidate) => candidate.code === PRIMARY_FOR_DIAL[dial]) ??
      candidates[0];
    return { country: country.code, dial, national: digits.slice(length) };
  }
  return { national: digits };
}

/**
 * Numero au format E.164 (+ indicatif + chiffres) depuis un pays et une saisie
 * nationale libre. Le 0 d'acces interurbain est retire pour les pays qui en ont
 * un. Saisie vide : `undefined`.
 */
export function toE164(country: string, national: string): string | undefined {
  const entry = countryByCode(country);
  let digits = String(national ?? "").replace(/\D/g, "");
  if (!digits) return undefined;
  if (!entry) return `+${digits}`;
  if (TRUNK_ZERO.has(entry.code) && digits.length > 1) digits = digits.replace(/^0/, "");
  return `+${entry.dial}${digits}`;
}

/**
 * Forme E.164 : « + », un premier chiffre non nul, 7 a 15 chiffres au total
 * (Niue ou Tokelau ont des numeros de 4 chiffres apres l'indicatif).
 */
export function isE164(value: unknown): boolean {
  return typeof value === "string" && /^\+[1-9]\d{6,14}$/.test(value);
}

/** Affichage lisible : « +229 01 97 12 34 56 » (numero national groupe par deux). */
export function formatPhone(value: unknown, hint?: string): string {
  if (typeof value !== "string" || !value.startsWith("+")) return typeof value === "string" ? value : "";
  const { dial, national } = splitPhone(value, hint);
  if (!dial) return value;
  const groups = national.length % 2 ? [national.slice(0, 1), ...(national.slice(1).match(/\d{2}/g) ?? [])] : (national.match(/\d{2}/g) ?? []);
  return `+${dial} ${groups.join(" ")}`.trim();
}
