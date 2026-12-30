import { describe, expect, test } from "bun:test";
import {
  COUNTRIES,
  countryName,
  formatPhone,
  isE164,
  listCountries,
  parseCountryList,
  readPhone,
  splitPhone,
  startingCountry,
  toE164,
} from "../lib/utils/countries";

describe("countries and dial codes", () => {
  test("each country has its own ISO code, and no dial code starts another", () => {
    const codes = COUNTRIES.map((country) => country.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(COUNTRIES.length).toBeGreaterThan(240);
    const dials = [...new Set(COUNTRIES.map((country) => country.dial))];
    for (const dial of dials) {
      expect(dial).toMatch(/^[1-9]\d{0,2}$/);
      expect(dials.filter((other) => other !== dial && other.startsWith(dial))).toEqual([]);
    }
  });

  test("the name in the language of the page", () => {
    expect(countryName("BJ", "fr")).toBe("Bénin");
    expect(countryName("CI", "en")).toContain("Ivoire");
    expect(countryName("BJ", "not a locale")).toBe("BJ");
  });

  test("a limited list, with some countries first and the rest by name", () => {
    expect(parseCountryList("bj, tg ;xx FR")).toEqual(["BJ", "TG", "FR"]);
    const { preferred, others } = listCountries({ locale: "fr", only: "BJ, TG, FR, CI", preferred: "TG, BJ, US" });
    expect(preferred.map((country) => country.code)).toEqual(["TG", "BJ"]);
    expect(others.map((country) => country.name)).toEqual(["Côte d’Ivoire", "France"]);
  });

  test("the country a field starts on is never guessed", () => {
    expect(startingCountry({ defaultCountry: "bj" })).toBe("BJ");
    expect(startingCountry({ defaultCountry: "US", countries: "BJ, TG" })).toBeUndefined();
    expect(startingCountry({ countries: "TG" })).toBe("TG");
    expect(startingCountry({}, "fr-BJ")).toBe("BJ");
    expect(startingCountry({}, "zh-Hant-TW")).toBe("TW");
    expect(startingCountry({ preferredCountries: "BJ" }, "fr")).toBeUndefined();
  });
});

describe("international numbers", () => {
  test("from a national number, dropping the 0 only dialled inside the country", () => {
    expect(toE164("BJ", "01 97 12 34 56")).toBe("+2290197123456");
    expect(toE164("CI", "07 07 12 34 56")).toBe("+2250707123456");
    expect(toE164("FR", "06 12 34 56 78")).toBe("+33612345678");
    expect(toE164("FR", " ")).toBeUndefined();
  });

  test("a text with its own dial code brings its country", () => {
    expect(readPhone("+229 01 97 12 34 56", "FR")).toEqual({ country: "BJ", value: "+2290197123456" });
    expect(readPhone("0033 6 12 34 56 78", "BJ")).toEqual({ country: "FR", value: "+33612345678" });
    expect(readPhone("06 12 34 56 78", "FR")).toEqual({ country: "FR", value: "+33612345678" });
    expect(readPhone("+", "FR")).toEqual({ country: "FR" });
    expect(isE164(readPhone("0197123456").value)).toBe(false);
  });

  test("cut and written for people", () => {
    expect(splitPhone("+2290197123456")).toEqual({ country: "BJ", dial: "229", national: "0197123456" });
    expect(splitPhone("+14185551234").country).toBe("US");
    expect(splitPhone("+14185551234", "CA").country).toBe("CA");
    expect(splitPhone("97123456", "TG")).toEqual({ country: "TG", dial: "228", national: "97123456" });
    expect(formatPhone("+2290197123456")).toBe("+229 01 97 12 34 56");
    expect(formatPhone("+33612345678")).toBe("+33 6 12 34 56 78");
    expect(formatPhone("97 12")).toBe("97 12");
  });

  test("the shape of E.164", () => {
    expect(isE164("+2290197123456")).toBe(true);
    for (const wrong of ["0197123456", "+0123456789", "+1234567890123456", "+22", "+229 01", 229]) expect(isE164(wrong)).toBe(false);
  });
});
