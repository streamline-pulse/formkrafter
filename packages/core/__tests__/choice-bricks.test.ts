import { describe, expect, test } from "bun:test";
import type { BrickSpec } from "../lib/utils/brick-spec";
import { collectRecapItems } from "../lib/utils/recap";
import { collectTranslatableTexts } from "../lib/utils/translatable-texts";
import { validateFormData } from "../lib/validators/validator";

const form = (...children: unknown[]) => ({ type: "panel", id: "column", name: "Form", children }) as BrickSpec;
const brick = (id: string, dataType: string, configs: object = {}, more: object = {}) => ({
  type: "input",
  dataType,
  id,
  name: id,
  configs: { key: "a", ...configs },
  ...more,
});
const required = { validations: [{ validator: "required" }] };
const errorOf = (spec: BrickSpec, value: unknown, locale = "en") => validateFormData(spec, { a: value }, locale).errors.a;

describe("consent", () => {
  test("required means really ticked", () => {
    const spec = form(brick("consent", "boolean", {}, required));
    expect(errorOf(spec, true)).toBeUndefined();
    expect(errorOf(spec, false, "fr")).toBe("Vous devez accepter pour continuer");
    expect(errorOf(spec, undefined)).toBe("You must accept to continue");
    expect(errorOf(spec, "yes")).toBe("Invalid value");
  });

  test("so does required by a rule, and a form's own message is kept", () => {
    const rule = { name: "r", type: "jsonLogic", logic: true, effects: [{ property: { target: "required", type: "boolean" }, boolean: true }] };
    expect(errorOf(form(brick("consent", "boolean", {}, { rules: [rule] })), false)).toBe("You must accept to continue");
    const own = { validations: [{ validator: "required", message: "Please accept" }] };
    expect(errorOf(form(brick("consent", "boolean", {}, own)), false)).toBe("Please accept");
  });

  test("refusing an optional one is an answer; a required checkbox still accepts false", () => {
    expect(errorOf(form(brick("consent", "boolean")), false)).toBeUndefined();
    expect(errorOf(form(brick("checkbox", "boolean", {}, required)), false)).toBeUndefined();
    expect(errorOf(form(brick("yes-no", "boolean", {}, required)), false)).toBeUndefined();
  });
});

describe("country and phone", () => {
  test("a country is a known code, among those offered", () => {
    expect(errorOf(form(brick("country", "string")), "BJ")).toBeUndefined();
    for (const wrong of ["Bénin", "bj", "XX"]) expect(errorOf(form(brick("country", "string")), wrong)).toBe("Choose a country from the list");
    const limited = form(brick("country", "string", { countries: "BJ, TG" }));
    expect(errorOf(limited, "TG")).toBeUndefined();
    expect(errorOf(limited, "FR")).toBe("Choose a country from the list");
  });

  test("a phone with a country picker is an international number, of a country offered", () => {
    const spec = form(brick("phone", "string", { countryPicker: true }));
    expect(errorOf(spec, "+2290197123456")).toBeUndefined();
    expect(errorOf(spec, "0197123456")).toBe("Invalid phone number");
    const limited = form(brick("phone", "string", { countryPicker: true, countries: ["BJ", "TG"] }));
    expect(errorOf(limited, "+22897123456")).toBeUndefined();
    expect(errorOf(limited, "+33612345678")).toBe("Choose a country from the list");
  });

  test("a phone without one stays free text", () => {
    expect(errorOf(form(brick("phone", "string", { countries: "BJ" })), "97 12 34 56")).toBeUndefined();
  });
});

describe("rating", () => {
  test("a whole number of stars", () => {
    const spec = form(brick("rating", "number", { stars: 5 }));
    for (const right of [1, 5]) expect(errorOf(spec, right)).toBeUndefined();
    for (const wrong of [0, 6, 2.5]) expect(errorOf(spec, wrong)).toBe("Give a rating from 1 to 5");
  });

  test("an app's own rating brick keeps its scale", () => {
    expect(errorOf(form(brick("rating", "number")), 9)).toBeUndefined();
  });
});

test("the recap writes them for people", () => {
  const spec = form(
    brick("phone", "string", { key: "p", countryPicker: true }),
    brick("phone", "string", { key: "old" }),
    brick("country", "string", { key: "c" }),
    brick("rating", "number", { key: "r", stars: 5 }),
    brick("yes-no", "boolean", { key: "y", yesLabel: { fr: "Bien sûr" } }),
    brick("yes-no", "boolean", { key: "n" }),
  );
  const data = { p: "+2290197123456", old: "+22997", c: "BJ", r: 4, y: true, n: false };
  expect(collectRecapItems(spec, data, "fr", false).map((item) => item.kind === "field" && item.value)).toEqual([
    "+229 01 97 12 34 56",
    "+22997",
    "Bénin",
    "4 / 5",
    "Bien sûr",
    "No",
  ]);
});

test("the texts of an image and of yes / no can be translated", () => {
  const spec = form({ type: "output", id: "image", name: "Image", configs: { alt: "A map" } }, brick("yes-no", "boolean", { yesLabel: "Sure", noLabel: "" }));
  expect(collectTranslatableTexts(spec, "en", "fr").map(({ kind, source }) => [kind, source])).toEqual([
    ["alt", "A map"],
    ["yesLabel", "Sure"],
  ]);
});
