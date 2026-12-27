import { afterEach, describe, expect, test } from "bun:test";
import {
    addMonths,
    dayNumber,
    isoDay,
    localNow,
    parseMoment,
    parseTypedDate,
    formatIsoMoment,
    setFkTimeZone,
} from "../lib/utils/moments";
import { dayRules } from "../lib/validators/checks";
import { validateFormData } from "../lib/validators/validator";
import type { BrickSpec } from "../lib/utils/brick-spec";
import type { Validation } from "../lib/validators/validation";

const field = (key: string, validations: Validation[], id = "date"): BrickSpec => ({
    type: "input",
    dataType: "string",
    id,
    name: key,
    configs: { key },
    validations,
});
const form = (...children: BrickSpec[]): BrickSpec => ({ type: "panel", id: "column", name: "Form", children });

afterEach(() => setFkTimeZone(undefined));

describe("today is read in the time zone of the host", () => {
    // 23:30 in Lomé (UTC), already the next day in Nairobi, still the 21st in New York.
    const now = new Date("2026-12-21T23:30:00Z");

    test("localNow", () => {
        const at = (timeZone?: string) => formatIsoMoment(localNow({ now, timeZone }));
        expect(at("Africa/Lome")).toBe("2026-12-21T23:30");
        expect(at("Africa/Nairobi")).toBe("2026-12-22T02:30");
        expect(at("America/New_York")).toBe("2026-12-21T18:30");
        setFkTimeZone("Africa/Nairobi");
        expect(at()).toBe("2026-12-22T02:30");
    });

    test("a limit that follows today", () => {
        const spec = form(field("visit", [{ validator: "earliest", value: { base: "today" } }]));
        const valid = (timeZone: string) =>
            validateFormData(spec, { visit: "2026-12-21" }, "en", undefined, { now, timeZone }).valid;
        expect(valid("Africa/Lome")).toBe(true);
        expect(valid("Africa/Nairobi")).toBe(false);
    });
});

test("a month added keeps to the end of a shorter month", () => {
    const from = (text: string, months: number) => isoDay(addMonths(dayNumber(parseMoment(text)!), months));
    expect(from("2027-01-31", 1)).toBe("2027-02-28");
    expect(from("2028-02-29", -12)).toBe("2027-02-28");
    expect(from("2026-12-15", 1)).toBe("2027-01-15");
});

test("a typed date is read in the order of its language", () => {
    expect(parseTypedDate("5/3/1990", "DD/MM/YYYY")).toBe("1990-03-05");
    expect(parseTypedDate("05031990", "DD/MM/YYYY")).toBe("1990-03-05");
    expect(parseTypedDate("05.03.1990", "DD/MM/YYYY")).toBe("1990-03-05");
    expect(parseTypedDate("1990-03-05", "DD/MM/YYYY")).toBe("1990-03-05");
    expect(parseTypedDate("19900305", "YYYY-MM-DD")).toBe("1990-03-05");
    for (const text of ["", "5/3", "5/3/90", "31/02/1990", "1/1/1/1990", "hello"]) {
        expect(parseTypedDate(text, "DD/MM/YYYY")).toBeUndefined();
    }
});

describe("dayRules, what a picker greys out", () => {
    const clock = { now: "2026-12-21T10:00" };

    test("the narrowest limits win, and the refusal is the message of the check", () => {
        const rules = dayRules(
            [
                { validator: "earliest", value: { base: "today" } },
                { validator: "earliest", value: { base: "field", field: "start", days: 1 }, message: "After the start" },
                { validator: "latest", value: "2027-01-31" },
                { validator: "closedWeekdays", value: [6, 7] },
                { validator: "closedDates", value: ["01-01", { from: "2027-01-11", to: "2027-01-12" }] },
            ],
            "date",
            { scope: { start: "2026-12-28" }, clock },
            "fr"
        );
        expect([rules.min, rules.max]).toEqual(["2026-12-29", "2027-01-31"]);
        expect(rules.refusal("2026-12-28")).toBe("After the start");
        expect(rules.refusal("2026-12-20")).toBe("Au plus tôt : 21/12/2026");
        expect(rules.refusal("2027-02-01")).toBe("Au plus tard : 31/01/2027");
        expect(rules.refusal("2027-01-02")).toBe("Ce jour de la semaine n’est pas disponible");
        expect(rules.refusal("2027-01-01")).toBe("Cette date n’est pas disponible");
        expect(rules.refusal("2027-01-12")).toBe("Cette date n’est pas disponible");
        expect(rules.refusal("2027-01-13")).toBeUndefined();
    });

    test("an hour of the day does not close a day of a date and time", () => {
        const rules = dayRules(
            [
                { validator: "earliest", value: "08:00" },
                { validator: "latest", value: { base: "now", days: 1 } },
            ],
            "datetime",
            { clock }
        );
        expect([rules.min, rules.max]).toEqual([undefined, "2026-12-22T10:00"]);
        expect(rules.refusal("2026-12-22")).toBeUndefined();
        expect(rules.refusal("2026-12-23")).toBeDefined();
    });

    test("a limit that cannot be read closes nothing here: the validation refuses the form", () => {
        const broken: Validation[] = [{ validator: "earliest", value: "tomorrow" }];
        expect(dayRules(broken, "date").refusal("2026-12-21")).toBeUndefined();
        expect(validateFormData(form(field("visit", broken)), { visit: "2026-12-21" }).valid).toBe(false);
    });
});
