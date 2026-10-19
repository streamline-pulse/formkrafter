import { describe, expect, test } from "bun:test";
import type { BrickSpec } from "../lib/utils/brick-spec";
import {
  COUNTRIES,
  countryFlag,
  countryName,
  formatPhone,
  isE164,
  listCountries,
  parseCountryList,
  splitPhone,
  toE164,
} from "../lib/utils/countries.js";
import { validateFormData } from "../lib/validators/validator";

describe("pays et indicatifs", () => {
  test("chaque pays a un code ISO unique et un indicatif numerique", () => {
    const codes = COUNTRIES.map((country) => country.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(COUNTRIES.length).toBeGreaterThan(240);
    for (const country of COUNTRIES) {
      expect(country.code).toMatch(/^[A-Z]{2}$/);
      expect(country.dial).toMatch(/^[1-9]\d{0,3}$/);
    }
    expect(COUNTRIES.find((country) => country.code === "BJ")?.dial).toBe("229");
  });

  test("drapeau et nom localise", () => {
    expect(countryFlag("bj")).toBe("🇧🇯");
    expect(countryName("BJ", "fr")).toBe("Bénin");
    expect(countryName("CI", "en")).toContain("Ivoire");
  });

  test("listes restreintes et pays en tete", () => {
    expect(parseCountryList("bj, tg ;xx FR")).toEqual(["BJ", "TG", "FR"]);
    const { preferred, others } = listCountries({ locale: "fr", only: "BJ, TG, FR, CI", preferred: "TG, BJ, US" });
    expect(preferred.map((country) => country.code)).toEqual(["TG", "BJ"]);
    expect(others.map((country) => country.code)).toEqual(["CI", "FR"]); // tri par nom : Côte d'Ivoire, France
  });

  test("numero national vers E.164", () => {
    expect(toE164("BJ", "01 97 12 34 56")).toBe("+2290197123456"); // le 0 beninois fait partie du numero
    expect(toE164("FR", "06 12 34 56 78")).toBe("+33612345678"); // le 0 francais est retire
    expect(toE164("FR", "")).toBeUndefined();
  });

  test("lecture d'un numero international", () => {
    expect(splitPhone("+2290197123456")).toEqual({ country: "BJ", dial: "229", national: "0197123456" });
    expect(splitPhone("+14185551234").country).toBe("US");
    expect(splitPhone("+14185551234", "CA").country).toBe("CA");
    expect(splitPhone("97123456", "TG")).toEqual({ country: "TG", dial: "228", national: "97123456" });
    expect(formatPhone("+2290197123456")).toBe("+229 01 97 12 34 56");
    expect(formatPhone("+33612345678")).toBe("+33 6 12 34 56 78");
  });

  test("forme E.164", () => {
    expect(isE164("+2290197123456")).toBe(true);
    expect(isE164("0197123456")).toBe(false);
    expect(isE164("+0123456789")).toBe(false);
    expect(isE164("+1234567890123456")).toBe(false);
  });
});

const form = (children: BrickSpec[]): BrickSpec => ({
  type: "panel",
  id: "root",
  name: "root",
  configs: { uid: "r", key: "root" },
  children,
});

describe("validations telephone et consentement", () => {
  test("le telephone avec indicatif exige un numero E.164", () => {
    const spec = form([
      { type: "input", dataType: "string", id: "phone", name: "Phone", configs: { uid: "p", key: "tel", countryPicker: true } },
    ]);
    expect(validateFormData(spec, { tel: "+2290197123456" }, "fr").valid).toBe(true);
    expect(validateFormData(spec, { tel: "+22" }, "fr").errors).toEqual({ tel: "Numéro de téléphone invalide" });
  });

  test("un telephone sans choix de pays reste libre", () => {
    const spec = form([{ type: "input", dataType: "string", id: "phone", name: "Phone", configs: { uid: "p", key: "tel" } }]);
    expect(validateFormData(spec, { tel: "97 12 34 56" }).valid).toBe(true);
  });

  test("un consentement obligatoire doit etre accepte", () => {
    const spec = form([
      {
        type: "input",
        dataType: "boolean",
        id: "consent",
        name: "Consent",
        configs: { uid: "c", key: "cgu" },
        validations: [{ validator: "required" }],
      },
    ]);
    expect(validateFormData(spec, { cgu: true }, "fr").valid).toBe(true);
    expect(validateFormData(spec, { cgu: false }, "fr").errors).toEqual({ cgu: "Vous devez accepter pour continuer" });
    expect(validateFormData(spec, {}, "fr").valid).toBe(false);
  });
});
