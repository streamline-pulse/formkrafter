import { describe, expect, test } from "bun:test";
import { convertFormioForm, type FormioComponent } from "../lib/compat/formio";
import { translateCustom, type FieldKind } from "../lib/compat/formio-custom";
import { validateFormData } from "../lib/validators/validator";
import { prepareFormData } from "../lib/utils/prepare";
import { iterateBricks, defaultFormData } from "../lib/utils/brick-spec";

const FIELDS = new Map<string, FieldKind>([
    ["email", "string"], ["kind", "string"], ["price", "number"], ["count", "number"], ["agree", "boolean"],
    ["start", "date"], ["opened", "datetime"], ["boxes", "other"],
]);
const convert = (component: FormioComponent, ...others: FormioComponent[]) => {
    const { spec, warnings } = convertFormioForm({ components: [component, ...others] });
    const brick = [...iterateBricks(spec)].find(({ brick }) => brick.configs?.key === component.key)!.brick;
    return { spec, warnings, brick, validations: brick.validations ?? [] };
};

describe("validate.custom, the common cases", () => {
    const said = (code: string, own: FieldKind = "string") => translateCustom(code, own, FIELDS)?.validations;

    test("becomes the checks that say the same", () => {
        expect(said("valid = (input === data.email) ? true : 'They differ';")).toEqual([
            { validator: "check", value: { "===": [{ var: "_value" }, { var: "email" }] }, message: "They differ" },
        ]);
        expect(said("valid = !input || /^TG/.test(input) ? true : 'Starts with TG'")).toEqual([
            { validator: "pattern", value: "^TG", message: "Starts with TG" },
        ]);
        expect(said("if (input && input.length < 8) { valid = 'Too short'; } else { valid = true; }")).toEqual([
            { validator: "pattern", value: "^[\\s\\S]{8,}$", message: "Too short" },
        ]);
        expect(said("valid = data.kind !== 'pro' || input > data.price * 2 ? true : 'Too low'", "number")).toEqual([
            {
                validator: "check",
                value: { or: [{ "!==": [{ var: "kind" }, "pro"] }, { ">": [{ var: "_value" }, { "*": [{ var: "price" }, 2] }] }] },
                message: "Too low",
            },
        ]);
    });

    test("a code that refuses an empty answer requires the field", () => {
        expect(said("valid = input ? true : 'Say it'")).toEqual([{ validator: "required", message: "Say it" }]);
        expect(said("valid = input >= 18 ? true : 'Adults only'", "number")).toEqual([
            { validator: "required", message: "Adults only" },
            { validator: "check", value: { ">=": [{ var: "_value" }, 18] }, message: "Adults only" },
        ]);
    });

    const DATES: Array<[code: string, own: FieldKind, limit: unknown]> = [
        ["moment(input).isAfter(moment())", "date", ["earliest", { base: "today", days: 1 }]],
        ["!(new Date(input) > new Date())", "date", ["latest", { base: "today" }]],
        ["moment(input).isSameOrAfter(moment(), 'day')", "date", ["earliest", { base: "today" }]],
        ["moment(input).isBefore(moment(data.start).add(1, 'month'))", "date", ["latest", { base: "field", field: "start", months: 1, days: -1 }]],
        ["!data.start || moment(input).isAfter(data.start)", "date", ["earliest", { base: "field", field: "start", days: 1 }]],
        ["moment(input).isSameOrBefore('2027-01-31')", "date", ["latest", "2027-01-31"]],
        ["moment(input).isBefore('2027-01-31')", "date", ["latest", "2027-01-30"]],
        ["moment().diff(moment(input), 'years') >= 18", "date", ["latest", { base: "today", years: -18 }]],
        ["moment().diff(input, 'years') < 65", "date", ["earliest", { base: "today", years: -65, days: 1 }]],
        ["moment(input).diff(moment().startOf('day'), 'days') >= 3", "date", ["earliest", { base: "today", days: 3 }]],
        ["input > data.opened", "datetime", ["earliest", { base: "field", field: "opened", minutes: 1 }]],
        ["moment(input).isAfter(moment().add(2, 'hours'))", "datetime", ["earliest", { base: "now", hours: 2, minutes: 1 }]],
        ["input < data.opened", "datetime", ["latest", { base: "field", field: "opened", minutes: -1 }]],
        ["moment(input).isBefore(data.start)", "datetime", ["latest", { base: "field", field: "start", days: -1 }]],
    ];
    for (const [code, own, limit] of DATES) {
        test(`${code} (${own})`, () => {
            const found = said(`valid = (${code}) ? true : 'No'`, own)?.filter(({ validator }) => validator !== "required");
            expect(found?.map(({ validator, value }) => [validator, value])).toEqual([limit as [never, unknown]]);
        });
    }

    test("a code that prepares its date first", () => {
        const code = "var today = new Date(); today.setHours(0, 0, 0, 0); if (input && new Date(input) < today) { valid = 'Past'; }";
        expect(said(code, "date")).toEqual([{ validator: "earliest", value: { base: "today" }, message: "Past" }]);
    });

    test("a date in a longer condition is compared by its days", () => {
        const code = "valid = data.kind === 'late' || moment(input).isSameOrAfter(data.start) ? true : 'Too early'";
        expect(said(code, "date")).toEqual([
            {
                validator: "check",
                value: { or: [{ "===": [{ var: "kind" }, "late"] }, { ">=": [{ daysBetween: [{ var: "start" }, { var: "_value" }] }, 0] }] },
                message: "Too early",
            },
        ]);
    });

    test("anything else stays JavaScript, in full", () => {
        for (const code of [
            "valid = instance.isUnique(input) ? true : 'x'",
            "valid = data.boxes.a ? true : 'x'",
            "valid = data.unknown === input ? true : 'x'",
            "valid = /abc/i.test(input) ? true : 'x'",
            "valid = input || data.email ? true : 'One of them'",
            "valid = !input ? true : 'x'",
            "for (const a of input) valid = a === 'x'",
            "let n = 1; n = 2; valid = input > n",
            "fetch('/x'); valid = true",
            "valid = moment(input).isSame(moment(), 'week')",
            "valid = (",
        ]) expect([code, said(code)]).toEqual([code, undefined]);
        expect(said("valid = input.length === 4 ? true : 'x'", "number")).toBeUndefined();
    });

    // The code itself, run on answers, is the reference.
    const REFERENCE: Array<[own: FieldKind, type: string, code: string]> = [
        ["string", "textfield", "valid = (input.length >= 3 && input.length <= 5) ? true : 'size';"],
        ["string", "textfield", "valid = input.length === 6 || 'six';"],
        ["string", "textfield", "valid = ['TG', 'GH'].includes(input.substring(0, 2)) && !input.endsWith('0') ? true : 'code';"],
        ["string", "textfield", "valid = input.indexOf('@') === -1 ? true : 'no address';"],
        ["string", "textfield", "if (input === 'root') { valid = 'reserved'; } else if (input === data.email) { valid = 'same'; }"],
        ["string", "textfield", "if (data.kind == 'pro' && input != 'TG1') valid = 'pro'; else valid = true;"],
        ["string", "textfield", "const min = 4; valid = !(input.length < min) ? true : `short`;"],
        ["string", "textfield", "valid = data.kind === '' || input.startsWith(data.kind === 'x' ? 'a' : 'b') ? true : 'k'"],
        ["string", "textfield", "valid = data.kind == null ? true : input !== 'root' ? true : 'k'"],
        ["string", "textfield", "const no = 'digits'; valid = input.match(/^\\d+$/) !== null ? true : no;"],
        ["string", "textfield", "valid = input === 'root' ? 'a' : (input === 'TG1' ? 'b' : true)"],
        ["number", "number", "valid = (input % 5 === 0 && input > 0) ? true : 'five';"],
        ["number", "number", "valid = input <= data.price - data.count ? true : 'left';"],
        ["number", "number", "valid = (input + data.count) <= 100 ? true : 'sum';"],
        ["number", "number", "if (input > 10 || input < -10) { valid = 'range'; }"],
        ["number", "number", "valid = !(input > data.price && data.agree) ? true : 'agreed';"],
        ["number", "number", "valid = `${input}`.substr(0, 1) !== '9' ? true : 'nine'"],
    ];
    const ANSWERS: Record<string, unknown[]> = {
        string: ["TG1", "GH200", "abcdef", "ab", "a@b", "root", "a@b.tg", "TG1234560"],
        number: [5, 10, 7, -5, -11, 90, 99, 2.5, 0],
    };
    const OTHERS = [
        { email: "a@b.tg", kind: "pro", price: 20, count: 5, agree: true },
        { email: "root", kind: "x", price: 0, count: 0, agree: false },
        { price: 100, count: 10 },
    ];
    for (const [own, type, code] of REFERENCE) {
        test(`same verdict as: ${code}`, () => {
            const translated = translateCustom(code, own, FIELDS);
            if (code.includes("? 'a' : 'b'")) return expect(translated).toBeUndefined();
            expect(translated).toBeDefined();
            const run = new Function("input", "data", "row", `let valid = true; ${code}\n; return valid;`);
            const { spec } = convert(
                { type, key: "own", validate: { custom: code } },
                { type: "textfield", key: "email" }, { type: "textfield", key: "kind" }, { type: "number", key: "price" },
                { type: "number", key: "count" }, { type: "checkbox", key: "agree" }
            );
            for (const input of ANSWERS[own]) {
                for (const others of OTHERS) {
                    const verdict = run(input, others, others);
                    const { errors } = validateFormData(spec, { ...others, own: input }, "en");
                    expect([input, others, errors.own ?? true]).toEqual([input, others, verdict]);
                }
            }
        });
    }
});

describe("the other settings of a field", () => {
    test("the limits of a date, and the days it is closed", () => {
        const { validations, warnings, brick } = convert(
            {
                type: "datetime", key: "end", enableTime: false, defaultDate: "moment().add(1, 'week')",
                datePicker: {
                    minDate: "moment(data.start).add(1, 'day')", maxDate: "2027-12-31T00:00:00+01:00", disableWeekends: true,
                    disable: "2027-01-01, 2027-08-01 - 2027-08-15",
                },
                validate: { customMessage: "{{field}}: no later than {{maxDate}}" },
            },
            { type: "datetime", key: "start", enableTime: false }
        );
        expect(warnings).toEqual([]);
        expect(brick.configs?.defaultValue).toEqual({ base: "today", days: 7 });
        expect(validations.map(({ validator, value }) => [validator, value])).toEqual([
            ["earliest", { base: "field", field: "start", days: 1 }],
            ["latest", "2027-12-31"],
            ["closedWeekdays", [6, 7]],
            ["closedDates", ["2027-01-01", { from: "2027-08-01", to: "2027-08-15" }]],
        ]);
        expect(validations[1].message).toBe("{label}: no later than {value}");
    });

    test("a day, a date with its time, a time alone", () => {
        const day = convert({ type: "day", key: "born", defaultValue: "02/28/1990", maxDate: "moment()", fields: { year: { minYear: 1900 } } });
        expect(day.brick.configs?.defaultValue).toBe("1990-02-28");
        expect(day.validations).toEqual([
            { validator: "latest", value: { base: "today" } },
            { validator: "earliest", value: "1900-01-01" },
        ]);
        const both = convert({ type: "datetime", key: "at", defaultValue: "2027-01-02T10:30:00.000Z", widget: { minDate: "moment()" } });
        expect(both.brick.configs?.defaultValue).toBe("2027-01-02T10:30");
        expect(both.validations).toEqual([{ validator: "earliest", value: { base: "now" } }]);
        expect(convert({ type: "datetime", key: "hour", enableDate: false }).brick.id).toBe("time");
        expect(convert({ type: "day", key: "none", defaultValue: "00/00/0000" }).brick.configs?.defaultValue).toBeUndefined();
        const { spec } = convert({ type: "datetime", key: "a", enableTime: false, defaultValue: "moment()" });
        expect(defaultFormData(spec, { now: "2026-12-27T10:00" })).toEqual({ a: "2026-12-27" });
    });

    test("numbers, texts, choices, files and rows", () => {
        const number = convert({ type: "number", key: "n", delimiter: true, decimalLimit: 2 });
        expect(number.brick.configs?.thousands).toBe(true);
        expect(number.validations).toEqual([{ validator: "decimals", value: 2 }]);

        const text = convert({ type: "textfield", key: "t", case: "uppercase", validateOn: "blur", errorLabel: "Code", errors: { minWords: "{{ field }}: {{min}}" }, validate: { minWords: 2, pattern: "[A-Z]+|[0-9]+" } });
        expect(text.brick.configs).toMatchObject({ textCase: "upper", validateOn: "blur", errorLabel: "Code" });
        expect(text.validations).toEqual([
            { validator: "minWords", value: 2, message: "{label}: 2" },
            { validator: "pattern", value: "^(?:[A-Z]+|[0-9]+)$" },
        ]);
        expect(prepareFormData(text.spec, { t: "ab cd" })).toEqual({ t: "AB CD" });

        const choice = convert({ type: "selectboxes", key: "s", values: ["a", "b"], validate: { minSelectedCount: 1, onlyAvailableItems: true } });
        expect(choice.validations).toEqual([{ validator: "minItems", value: 1 }, { validator: "inOptions" }]);

        const file = convert({ type: "file", key: "f", filePattern: "*.pdf,image/*", fileMaxSize: "500KB" });
        expect(file.validations).toEqual([
            { validator: "fileTypes", value: ".pdf, image/*" },
            { validator: "maxFileSize", value: 500 / 1024 },
        ]);

        const grid = convert({ type: "datagrid", key: "g", validate: { minLength: 1, maxLength: 3 }, components: [{ type: "textfield", key: "x" }] });
        expect(grid.validations).toEqual([{ validator: "minItems", value: 1 }, { validator: "maxItems", value: 3 }]);
    });

    test("what is not taken over is said", () => {
        const cases: Array<[Partial<FormioComponent>, string]> = [
            [{ type: "datetime", datePicker: { minDate: "moment(instance.x)" } }, "minDate"],
            [{ type: "datetime", datePicker: { disableFunction: "date.getDay() === 1" } }, "disableFunction"],
            [{ type: "datetime", datePicker: { disable: "first Monday" } }, "disabled dates"],
            [{ type: "datetime", defaultDate: "moment(data.start)" }, "default date"],
            [{ type: "file", filePattern: "!*.exe" }, "filePattern"],
            [{ type: "file", fileMinSize: "1MB" }, "fileMinSize"],
            [{ type: "select", dataSrc: "url", data: { url: "/x" }, validate: { onlyAvailableItems: true } }, "onlyAvailableItems"],
            [{ type: "number", calculateValue: "value = data.a + 1" }, "calculateValue"],
            [{ validate: { json: { "==": [1, 1] } } }, "validate.json"],
            [{ unique: true }, "uniquenessService"],
            [{ validate: { custom: "valid = input === data.start ? true : 'x'" } }, "once the field is filled"],
            [{ validate: { custom: "valid = instance.ok()" } }, "kept as JavaScript"],
        ];
        for (const [component, said] of cases) {
            const { warnings } = convert({ key: "k", ...component }, { type: "textfield", key: "start" });
            expect([said, warnings.filter((warning) => warning.includes(said)).length]).toEqual([said, 1]);
        }
    });
});
