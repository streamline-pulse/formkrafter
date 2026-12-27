import { describe, expect, test } from "bun:test";
import type { FormulaError } from "../lib/utils/formula";
import { parseFormula, printFormula } from "../lib/utils/formula";
import { applyLogic, logicProblem, logicScope, roundTo } from "../lib/utils/logic";
import { calculate } from "../lib/utils/calculate";

const scope = {
    quantity: 3,
    price: 2.5,
    arrival: "2026-12-29",
    departure: "2027-02-01",
    name: "Ama",
    items: [{ amount: 10, qty: 2 }, { amount: "", qty: 5 }, { amount: 5.5, qty: 1 }],
};
const run = (formula: string, dataType = "number", decimals?: number) =>
    calculate({ logic: parseFormula(formula), decimals }, dataType, scope, { now: "2026-12-27T10:30" });

describe("formulas", () => {
    test("compute what an author writes", () => {
        expect(run("quantity * price")).toBe(7.5);
        expect(run("1 + 2 * 3 - 4 / 2")).toBe(5);
        expect(run("(1 + 2) * -3")).toBe(-9);
        expect(run("if(quantity >= 3 and price < 3, 100, 0)")).toBe(100);
        expect(run("days(arrival, departure)")).toBe(34);
        expect(run("months(arrival, departure)")).toBe(1);
        expect(run("years(\"2008-02-29\", today)")).toBe(18);
        expect(run("round(price / 3, 2)")).toBe(0.83);
        expect(run("sum(items.amount)")).toBe(15.5);
        expect(run("sum(items, amount * qty)")).toBe(25.5);
        expect(run("count(items)")).toBe(3);
        expect(run('name & " " & quantity', "string")).toBe("Ama 3");
        expect(run('contains("a,b", "b") or empty(name)', "boolean")).toBe(true);
    });

    test("stay empty while an answer is missing, unless a default stands for it", () => {
        expect(run("quantity - discount")).toBeUndefined();
        expect(run("max(quantity, discount)")).toBeUndefined();
        expect(run("quantity - if(quantity > 1, discount, 0)")).toBeUndefined();
        expect(run("quantity - default(discount, 1)")).toBe(2);
        expect(run("days(arrival, nothing) - 1")).toBeUndefined();
        expect(run("quantity / 0")).toBeUndefined();
        expect(run('nights & " nights"', "string")).toBeUndefined();
        expect(run('default(nights, "?") & " nights"', "string")).toBe("? nights");
    });

    test("are written back as they were", () => {
        for (const text of [
            "quantity * price",
            "a - (b - c)",
            "(a + b) * c / d",
            "a + b + c",
            "not (a and b) or c = 1",
            "if(a >= 2, \"x\", 'say \"y\"')",
            "days(arrival, departure) + 1",
            "sum(items.amount) * 1.18",
            "sum(items, amount * qty)",
            "count(items)",
            "default(discount, 0)",
            "empty(a) and not empty(b)",
            "[my-key] & [today]",
            "years(birth, today) >= 18",
            "value <= stay.to",
            "montant_payé - réduction",
        ])
            expect(printFormula(parseFormula(text))).toBe(text);
    });

    test("JsonLogic that no formula writes is left to the JSON editor", () => {
        expect(printFormula({ map: [{ var: "items" }, { var: "amount" }] })).toBeUndefined();
        expect(printFormula({ "===": [1, 1] })).toBeUndefined();
        expect(printFormula(null)).toBeUndefined();
    });

    test("say where they stop making sense", () => {
        const failure = (text: string) => {
            try {
                parseFormula(text);
            } catch (error) {
                return [(error as FormulaError).reason, (error as FormulaError).at, (error as FormulaError).found];
            }
        };
        expect(failure("a +")).toEqual(["end", 3, ""]);
        expect(failure("a + * b")).toEqual(["unexpected", 4, "*"]);
        expect(failure("total(a)")).toEqual(["function", 0, "total"]);
        expect(failure("round()")).toEqual(["arguments", 0, "round"]);
        expect(failure("sum(amount)")).toEqual(["list", 0, "sum"]);
        expect(failure("\"open")).toEqual(["text", 0, "\"open"]);
        expect(failure("a b")).toEqual(["unexpected", 2, "b"]);
        expect(failure("")).toEqual(["end", 0, ""]);
    });
});

describe("logic", () => {
    test("an unknown operation is a problem of the form, wherever it is", () => {
        expect(logicProblem({ "+": [1, { sqrt: [4] }] })).toBe('unknown operation "sqrt"');
        expect(logicProblem({ "+": [1, 2] })).toBeUndefined();
        expect(logicProblem("a")).toBe("must be a JsonLogic expression");
        expect(applyLogic({ sqrt: [4] }, {})).toBeUndefined();
    });

    test("amounts are rounded half away from zero", () => {
        expect(roundTo(1.005, 2)).toBe(1.01);
        expect(roundTo(-2.5)).toBe(-3);
        expect(roundTo(2.4999)).toBe(2);
        expect(roundTo(1234567890123.45, 2)).toBe(1234567890123.45);
        expect(roundTo(1e21, 2)).toBe(1e21);
    });

    test("today is read on the form's clock", () => {
        expect(logicScope({ a: 1 }, { now: "2026-12-27T23:59" })).toEqual({ a: 1, _today: "2026-12-27", _now: "2026-12-27T23:59" });
    });
});
