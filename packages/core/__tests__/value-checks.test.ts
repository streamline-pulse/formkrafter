import { afterEach, describe, expect, it } from "bun:test";
import type { BrickSpec } from "../lib/utils/brick-spec";
import { editNumberText, formatNumberText, parseNumberText } from "../lib/utils/number-text";
import { prepareFormData } from "../lib/utils/prepare";
import { UniquenessKeeper, collectUniqueChecks } from "../lib/utils/unique";
import { valueRefusal } from "../lib/validators/checks";
import { validateFormData } from "../lib/validators/validator";
import { services } from "../lib/services";

const field = (key: string, dataType: string, more: Partial<BrickSpec> = {}): BrickSpec =>
    ({ type: "input", id: dataType === "number" ? "number" : "text", name: key, dataType, ...more, configs: { key, ...more.configs } }) as BrickSpec;
const form = (...children: BrickSpec[]): BrickSpec => ({ type: "panel", id: "column", name: "Form", children }) as BrickSpec;

describe("checks of the value alone", () => {
    const amount = (validator: "step" | "decimals", value: number) => form(field("n", "number", { validations: [{ validator, value }] }));
    const accepts = (spec: BrickSpec, n: number) => validateFormData(spec, { n }).valid;

    it("counts steps and decimals without floating point surprises", () => {
        for (const n of [0.1, 0.3, 0.7, 1.1, 4.35, 1.15, 8.2, 1000000.1]) expect(accepts(amount("decimals", 2), n)).toBe(true);
        for (const n of [0.3, 0.7, 2.3, 1234.1]) expect(accepts(amount("step", 0.1), n)).toBe(true);
        expect(accepts(amount("step", 0.1), 0.35)).toBe(false);
        expect(accepts(amount("decimals", 2), 0.001)).toBe(false);
    });

    it("refuses a file before it is sent, in the words of the field", () => {
        const brick = {
            configs: { label: { en: "Receipt", fr: "Reçu" } },
            validations: [
                { validator: "fileTypes", value: "image/*" },
                { validator: "maxFileSize", value: 1, message: { en: "{label} too heavy", fr: "{label} trop lourd" } },
            ],
        } as Pick<BrickSpec, "validations" | "configs">;
        const only = ["fileTypes", "maxFileSize"];
        expect(valueRefusal(brick, only, { name: "a.png", type: "image/png", size: 10 })).toBeUndefined();
        expect(valueRefusal(brick, only, { name: "a.png", type: "image/png", size: 2_000_000 }, "fr")).toBe("Reçu trop lourd");
        expect(valueRefusal(brick, only, { name: "a.txt", type: "text/plain", size: 1 }, "en")).toContain("image/*");
    });
});

describe("texts tidied", () => {
    const spec = form(field("code", "string", { configs: { key: "code", trim: true, textCase: "upper" } }));
    const typed = { code: " tg " };

    it("waits for the field to be left, and always runs on a server", () => {
        expect(prepareFormData(spec, typed, { filling: { before: typed, cleared: new Set() } })).toBe(typed);
        expect(prepareFormData(spec, typed, { filling: { before: typed, cleared: new Set(), tidy: true } })).toEqual({ code: "TG" });
        expect(prepareFormData(spec, typed)).toEqual({ code: "TG" });
    });
});

describe("numbers as people write them", () => {
    it("reads what it writes, in French and in English", () => {
        for (const locale of ["fr", "en", "de", undefined]) {
            for (const value of [0, -1234.5, 1234567.891, 12]) {
                expect(parseNumberText(formatNumberText(value, locale), locale)).toBe(value);
                expect(parseNumberText(editNumberText(value, locale), locale)).toBe(value);
            }
        }
        expect(formatNumberText(1234567.5, "fr").replace(/\s/g, " ")).toBe("1 234 567,5");
        expect(parseNumberText("1 234.5", "fr")).toBe(1234.5);
        expect(parseNumberText("12a", "fr")).toBeUndefined();
        expect(parseNumberText("", "fr")).toBeUndefined();
    });
});

describe("answers no other submission may hold", () => {
    afterEach(() => {
        services.uniquenessService = undefined;
    });
    const spec = form(field("code", "string", { validations: [{ validator: "unique" }] }));

    it("tells the host who may give the answer again", () => {
        const never = form(field("code", "string", { validations: [{ validator: "unique", value: "never" }] }));
        expect(collectUniqueChecks(never, { code: "A1" })[0].reuse).toBe("never");
        expect(collectUniqueChecks(spec, { code: "A1" })[0].reuse).toBe("own");
    });

    it("asks the host once for each answer, and keeps what it said", async () => {
        const asked: unknown[] = [];
        services.uniquenessService = {
            isTaken: async (question) => {
                asked.push(question);
                return question.value === "A1";
            },
        };
        let data: Record<string, unknown> = { code: "A1" };
        let answers = 0;
        const keeper = new UniquenessKeeper({ checks: () => collectUniqueChecks(spec, data), context: () => ({ id: 7 }), onAnswer: () => answers++ });
        await Promise.all([keeper.settle(), keeper.settle()]);
        expect(asked).toEqual([{ key: "code", field: "code", value: "A1", reuse: "own", context: { id: 7 } }]);
        expect(keeper.errors()).toEqual({ code: "This value is already taken" });
        expect(answers).toBe(1);

        data = { code: "B2" };
        await keeper.settle();
        expect(keeper.errors()).toEqual({});
        keeper.forget();
        data = { code: "A1" };
        expect(keeper.errors()).toEqual({});
    });

    it("refuses nothing when the host cannot say", async () => {
        services.uniquenessService = { isTaken: () => Promise.reject(new Error("offline")) };
        const keeper = new UniquenessKeeper({ checks: () => collectUniqueChecks(spec, { code: "A1" }), context: () => undefined, onAnswer: () => undefined });
        await keeper.settle();
        expect(keeper.errors()).toEqual({});
    });
});
