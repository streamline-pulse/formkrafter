import { describe, expect, test } from "bun:test";
import { prepareFormData } from "../lib/utils/prepare";
import { parseFormula } from "../lib/utils/formula";
import { defaultFormData, effectiveValidations, type BrickSpec } from "../lib/utils/brick-spec";
import { validateFormData } from "../lib/validators/validator";

const field = (key: string, dataType: "string" | "number" | "boolean", more: Partial<BrickSpec> = {}): BrickSpec => ({
    type: "input",
    dataType,
    id: dataType === "number" ? "number" : "text",
    name: key,
    ...more,
    configs: { key, ...more.configs },
});
const form = (...children: BrickSpec[]): BrickSpec => ({ type: "panel", id: "column", name: "Form", configs: {}, children });
const calc = (formula: string, more = {}) => ({ configs: { key: "", calculate: { logic: parseFormula(formula), ...more } } });
const total = (formula: string, more = {}) => {
    const brick = field("total", "number", calc(formula, more));
    return { ...brick, configs: { ...brick.configs, key: "total" } };
};
const when = (key: string, value: unknown, target: string, effect: unknown = true) => [
    { name: "r", type: "jsonLogic" as const, logic: { "==": [{ var: key }, value] } as never, effects: [{ property: { target, type: "boolean" as const }, boolean: effect as boolean }] },
];

describe("calculated fields", () => {
    test("follow the answers, whatever was sent", () => {
        const spec = form(total("a + b", { decimals: 1 }), field("a", "number"), field("b", "number"));
        expect(prepareFormData(spec, { a: 1, b: 2.26, total: 99 })).toEqual({ a: 1, b: 2.26, total: 3.3 });
        expect(prepareFormData(spec, { a: 1, total: 99 })).toEqual({ a: 1 });
        const settled = { a: 1, b: 2, total: 3 };
        expect(prepareFormData(spec, settled)).toBe(settled);
    });

    test("one that reads another settles, and a circle stops", () => {
        const vat = field("vat", "number", { configs: { key: "vat", calculate: { logic: parseFormula("total * 0.5") } } });
        expect(prepareFormData(form(vat, total("a * 2"), field("a", "number")), { a: 5 })).toEqual({ a: 5, vat: 5, total: 10 });
        const x = field("x", "number", { configs: { key: "x", calculate: { logic: parseFormula("default(x, 0) + 1") } } });
        expect(typeof prepareFormData(form(x), {}).x).toBe("number");
    });

    test("rows compute theirs, then the form its total", () => {
        const line = field("line", "number", { configs: { key: "line", calculate: { logic: parseFormula("qty * price") } } });
        const items: BrickSpec = { type: "collection", dataType: "array", id: "data-grid", name: "Items", configs: { key: "items" }, children: [field("qty", "number"), line] };
        expect(prepareFormData(form(total("sum(items.line)"), items, field("price", "number")), { price: 10, items: [{ qty: 2 }, { qty: 3 }] })).toEqual({
            price: 10,
            total: 50,
            items: [{ qty: 2, line: 20 }, { qty: 3, line: 30 }],
        });
    });

    test("the server refuses a value that is not the calculated one", () => {
        const spec = form(total("a * 2"), field("a", "number"));
        expect(validateFormData(spec, { a: 2, total: 4 }).valid).toBe(true);
        expect(validateFormData(spec, { a: 2, total: 5 }, "fr").errors).toEqual({ total: "Cette valeur n’est pas celle du calcul" });
    });

    test("one that can be written keeps what the person wrote, and follows again once emptied", () => {
        const spec = form(total("a * 2", { manual: true }), field("a", "number"));
        const fill = (before: Record<string, unknown> | undefined, after: Record<string, unknown>) =>
            prepareFormData(spec, after, { filling: { before, cleared: new Set() } });
        expect(fill(undefined, { a: 2 })).toEqual({ a: 2, total: 4 });
        expect(fill({ a: 2, total: 4 }, { a: 3, total: 4 })).toEqual({ a: 3, total: 6 });
        expect(fill({ a: 3, total: 6 }, { a: 3, total: 7 })).toEqual({ a: 3, total: 7 });
        expect(fill({ a: 3, total: 7 }, { a: 4, total: 7 })).toEqual({ a: 4, total: 7 });
        expect(fill({ a: 4, total: 7 }, { a: 4, total: undefined })).toEqual({ a: 4, total: undefined });
        expect(fill({ a: 4 }, { a: 5 })).toEqual({ a: 5, total: 10 });
        expect(prepareFormData(spec, { a: 5, total: 7 })).toEqual({ a: 5, total: 7 });
        expect(validateFormData(spec, { a: 5, total: 7 }).valid).toBe(true);
    });
});

describe("hidden fields", () => {
    const spec = form(
        field("married", "string"),
        {
            ...form(field("spouse", "string", { configs: { key: "spouse", defaultValue: "?" } })),
            rules: when("married", "no", "hidden"),
            configs: { clearWhenHidden: true },
        },
        field("kept", "string", { rules: when("married", "no", "hidden") })
    );

    test("lose their value when the setting says so, on them or around them", () => {
        expect(prepareFormData(spec, { married: "no", spouse: "Ama", kept: "x" })).toEqual({ married: "no", kept: "x" });
        expect(prepareFormData(spec, { married: "yes", spouse: "Ama" })).toEqual({ married: "yes", spouse: "Ama" });
    });

    test("start again from their default once shown", () => {
        const cleared = new Set<string>();
        const hidden = prepareFormData(spec, { married: "no", spouse: "Ama" }, { filling: { before: {}, cleared } });
        expect(prepareFormData(spec, { ...hidden, married: "yes" }, { filling: { before: hidden, cleared } })).toEqual({ married: "yes", spouse: "?" });
    });
});

describe("rules that require", () => {
    const spec = form(
        field("kind", "string"),
        field("siret", "string", { rules: when("kind", "company", "required") }),
        field("birth", "string", { validations: [{ validator: "required", message: "Birth?" }], rules: when("kind", "company", "required", false) })
    );

    test("hold on the server as on screen", () => {
        expect(validateFormData(spec, { kind: "company" }).errors).toEqual({ siret: "This field is required" });
        expect(validateFormData(spec, { kind: "person" }).errors).toEqual({ birth: "Birth?" });
    });

    test("mark the field for the renderers", () => {
        const [, siret, birth] = spec.children!;
        expect(effectiveValidations(siret, true)).toEqual([{ validator: "required" }]);
        expect(effectiveValidations(birth, false)).toEqual([]);
        expect(effectiveValidations(birth, undefined)).toBe(birth.validations);
    });
});

describe("checks between fields", () => {
    test("a comparison reads the answers, and waits for the value", () => {
        const spec = form(
            field("min", "number"),
            field("max", "number", { validations: [{ validator: "check", value: parseFormula("empty(min) or value >= min"), message: { en: "Below the minimum" } }] })
        );
        expect(validateFormData(spec, { min: 5, max: 4 }).errors).toEqual({ max: "Below the minimum" });
        expect(validateFormData(spec, { min: 5, max: 5 }).valid).toBe(true);
        expect(validateFormData(spec, { max: 4 }).valid).toBe(true);
        expect(validateFormData(spec, { min: 5 }).valid).toBe(true);
    });

    test("one that cannot run refuses the form", () => {
        const spec = form(field("a", "number", { validations: [{ validator: "check", value: { sqrt: [4] } }] }));
        expect(Object.keys(validateFormData(spec, { a: 1 }).errors)).toEqual(["$schema"]);
    });

    test("every pattern counts, each with its message", () => {
        const spec = form(
            field("code", "string", {
                validations: [
                    { validator: "pattern", value: "^[A-Z]", message: "Letter first" },
                    { validator: "pattern", value: "[0-9]$", message: "Digit last" },
                ],
            })
        );
        expect(validateFormData(spec, { code: "a1" }).errors).toEqual({ code: "Letter first" });
        expect(validateFormData(spec, { code: "AB" }).errors).toEqual({ code: "Digit last" });
        expect(validateFormData(spec, { code: "A1" }).valid).toBe(true);
    });
});

test("a date starts at today, at now or some days away", () => {
    const at = (id: string, defaultValue: unknown): BrickSpec => ({ type: "input", dataType: "string", id, name: id, configs: { key: id, defaultValue } });
    const clock = { now: "2026-12-31T17:05" };
    expect(
        defaultFormData(
            form(at("date", { base: "today", days: 1 }), at("datetime", { base: "now" }), at("time", { base: "now", hours: 1 }), at("date-range", { from: { base: "today" }, to: "2027-02-01" })),
            clock
        )
    ).toEqual({ date: "2027-01-01", datetime: "2026-12-31T17:05", time: "18:05", "date-range": { from: "2026-12-31", to: "2027-02-01" } });
});
