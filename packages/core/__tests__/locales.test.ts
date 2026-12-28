import { afterEach, describe, expect, test } from "bun:test";
import type { BrickSpec } from "../lib/utils/brick-spec";
import {
  enFkTranslations,
  fkContentLocales,
  fkT,
  frFkTranslations,
  onFkI18nChange,
  registerFkTranslations,
  setFkContentLocales,
  setFkLocale,
  setFkTranslations,
} from "../lib/i18n";
import { resolveLocalizedRecord, resolveLocalizedText } from "../lib/utils/localized-text";
import { defaultValidationMessage, registerValidationMessages } from "../lib/validators/default-messages";
import { validateFormData } from "../lib/validators/validator";
import { applyPatch } from "../lib/utils/fast-json-patch";
import {
  applyTranslations,
  translateSpec,
  collectTranslatableTexts,
  countMissingTranslations,
} from "../lib/utils/translatable-texts";

afterEach(() => {
  setFkLocale("en");
  setFkTranslations();
  setFkContentLocales([]);
});

const form = (): BrickSpec => ({
  type: "panel",
  id: "column",
  name: "Form",
  configs: { key: "form" },
  children: [
    {
      type: "input",
      dataType: "string",
      id: "text",
      name: "Name",
      configs: { key: "name", label: { fr: "Nom", en: "Name" }, description: "Votre nom complet" },
      validations: [{ validator: "required", message: { fr: "Le nom manque", en: "The name is missing" } }],
    },
    {
      type: "input",
      dataType: "string",
      id: "select",
      name: "Town",
      configs: {
        key: "town",
        label: { fr: "Ville", ee: "Du" },
        options: [
          { value: "lome", label: "Lomé" },
          { value: "kara", label: { fr: "Kara", en: "Kara town" } },
        ],
      },
      validations: [{ validator: "required" }],
    },
  ],
});

describe("chrome texts per language", () => {
  test("English is a table of its own and French stays shipped", () => {
    expect(enFkTranslations["form.submit"]).toBe("Submit");
    expect(frFkTranslations["form.submit"]).toBeDefined();
  });

  test("a host table for a third language falls back along the chain", () => {
    registerFkTranslations("ee", { "form.submit": "Ɖoe ɖa" });
    setFkLocale("ee", ["fr", "en"]);
    expect(fkT("form.submit")).toBe("Ɖoe ɖa");
    // not in the Ewe table: the French one, before English
    expect(fkT("stepper.next")).toBe(frFkTranslations["stepper.next"]);
    setFkLocale("ee", ["en"]);
    expect(fkT("stepper.next")).toBe("Next →");
  });

  test("the content languages reach the listeners", () => {
    let calls = 0;
    const stop = onFkI18nChange(() => calls++);
    setFkContentLocales([{ code: "fr", name: "Français" }, "en", { code: "ar", dir: "rtl" }]);
    stop();
    expect(calls).toBe(1);
    expect(fkContentLocales().map((l) => l.code)).toEqual(["fr", "en", "ar"]);
    expect(fkContentLocales()[2].dir).toBe("rtl");
  });
});

describe("localized texts with a fallback chain", () => {
  test("a form in ee falls back to fr, not to its first entry", () => {
    const label = { en: "Name", fr: "Nom" };
    expect(resolveLocalizedText(label, "ee")).toBe("Name");
    setFkLocale("ee", ["fr", "en"]);
    expect(resolveLocalizedText(label, "ee")).toBe("Nom");
    expect(resolveLocalizedText({ fr: "Ville", ee: "Du" }, "ee")).toBe("Du");
  });

  test("option labels resolve like the other configs", () => {
    setFkLocale("ee", ["fr", "en"]);
    const configs = resolveLocalizedRecord(form().children![1].configs as Record<string, unknown>, "ee");
    expect((configs!.options as { label: string }[]).map((o) => o.label)).toEqual(["Lomé", "Kara"]);
  });

  test("validation messages follow the chain, defaults included", () => {
    setFkLocale("ee", ["fr", "en"]);
    const result = validateFormData(form(), {}, "ee");
    expect(result.valid).toBe(false);
    expect(result.errors.name).toBe("Le nom manque");
    expect(result.errors.town).toBe(defaultValidationMessage("required", "fr"));
    registerValidationMessages("ee", { required: "Èle be nàŋlɔ nya sia" });
    expect(validateFormData(form(), {}, "ee").errors.town).toBe("Èle be nàŋlɔ nya sia");
  });
});

describe("texts to translate", () => {
  test("labels, help, options and messages, never keys or values", () => {
    const texts = collectTranslatableTexts(form(), "fr", "ee");
    expect(texts.map((t) => [t.pointer, t.source, t.current])).toEqual([
      ["/children/0/configs/label", "Nom", undefined],
      ["/children/0/configs/description", "Votre nom complet", undefined],
      ["/children/0/validations/0/message", "Le nom manque", undefined],
      ["/children/1/configs/label", "Ville", "Du"],
      ["/children/1/configs/options/0/label", "Lomé", undefined],
      ["/children/1/configs/options/1/label", "Kara", undefined],
    ]);
    expect(texts.some((t) => t.source === "name" || t.source === "lome")).toBe(false);
    expect(countMissingTranslations(form(), "ee", "fr")).toBe(5);
    expect(countMissingTranslations(form(), "fr", "fr")).toBe(0);
  });

  test("applying writes only the texts given, in the target language", () => {
    const spec = form();
    const next = applyTranslations(spec, "fr", "ee", [
      { pointer: "/children/0/configs/description", text: "Wò ŋkɔ blibo" },
      { pointer: "/children/0/configs/label", text: "Ŋkɔ" },
      { pointer: "/children/0/configs/key", text: "nope" },
    ]);
    const configs = next.children![0].configs as Record<string, unknown>;
    expect(configs.description).toEqual({ fr: "Votre nom complet", ee: "Wò ŋkɔ blibo" });
    expect(configs.label).toEqual({ fr: "Nom", en: "Name", ee: "Ŋkɔ" });
    expect(configs.key).toBe("name");
    // the spec given is left as it was
    expect((spec.children![0].configs as Record<string, unknown>).description).toBe("Votre nom complet");
  });

  test("the update undoes to the spec it started from", () => {
    const spec = form();
    const update = translateSpec(spec, "fr", "ee", [{ pointer: "/children/1/configs/options/0/label", text: "Lome" }]);
    expect(update.patches).toHaveLength(1);
    expect(applyPatch(update.spec, update.inverse, true, false).newDocument).toEqual(spec);
  });
});

describe("brick names", () => {
  test("every brick of the catalog and of the palette is named in English and French", async () => {
    const { BRICK_CATALOG } = await import("../lib/ai/brick-catalog");
    // Bricks of the builder's palette the AI catalog leaves out still need a name there.
    const palette = ["geo-point", "geo-area", "geo-address", "geo-layer", "national-id", "mrz", "tax-id", "iban", "money", "appointment", "date-range"];
    const ids = [...new Set([...BRICK_CATALOG.map((brick) => brick.id), ...palette])];
    const missing = ids.flatMap((id) =>
      [
        ["en", enFkTranslations],
        ["fr", frFkTranslations],
      ]
        .filter(([, words]) => !(words as Record<string, string>)[`brick.${id}.name`])
        .map(([lang]) => `${lang}: brick.${id}.name`),
    );
    expect(missing).toEqual([]);
  });
});
