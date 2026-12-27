import type { RulesLogic } from "json-logic-js";

/**
 * The formulas authors write (`quantity * price`, `days(arrival, departure)`), kept in the spec as
 * JsonLogic so that every renderer and validator evaluates the same expression.
 */

export class FormulaError extends Error {
    constructor(
        /** `end`, `unexpected`, `function`, `arguments`, `list` or `text`. */
        readonly reason: "end" | "unexpected" | "function" | "arguments" | "list" | "text",
        /** Where it stops being a formula, in characters. */
        readonly at: number,
        /** The piece that was not understood. */
        readonly found = ""
    ) {
        super(`${reason}${found ? ` "${found}"` : ""} at ${at + 1}`);
        this.name = "FormulaError";
    }
}

type Logic = string | number | boolean | { [operation: string]: unknown };
type Token = { kind: "number" | "text" | "name" | "key" | "sign" | "end"; text: string; at: number };

// Any letter of any language: whatever is not a digit, a space or a sign.
const NAME = /[^\s0-9.+\-*/%&()=<>,!"'[\]][^\s+\-*/%&()=<>,!"'[\]]*/y;
const NUMBER = /[0-9]+(?:\.[0-9]+)?/y;
const SIGN = /<=|>=|<>|!=|==|[-+*/%&()=<>,]/y;

const WORDS: Record<string, string> = { today: "_today", now: "_now", value: "_value" };
const RESERVED = new Set([...Object.keys(WORDS), "and", "or", "not", "true", "false"]);

const tokensOf = (source: string): Token[] => {
    const tokens: Token[] = [];
    let at = 0;
    const take = (pattern: RegExp): string | undefined => {
        pattern.lastIndex = at;
        return pattern.exec(source)?.[0];
    };
    while (at < source.length) {
        const start = at;
        const char = source[at];
        if (/\s/.test(char)) {
            at++;
            continue;
        }
        if (char === '"' || char === "'" || char === "[") {
            const end = source.indexOf(char === "[" ? "]" : char, at + 1);
            if (end < 0) throw new FormulaError("text", start, source.slice(start));
            tokens.push({ kind: char === "[" ? "key" : "text", text: source.slice(at + 1, end), at: start });
            at = end + 1;
            continue;
        }
        const number = take(NUMBER);
        const name = number === undefined ? take(NAME) : undefined;
        const text = number ?? name ?? take(SIGN);
        if (text === undefined) throw new FormulaError("unexpected", start, char);
        tokens.push({ kind: number !== undefined ? "number" : name !== undefined ? "name" : "sign", text, at: start });
        at += text.length;
    }
    return [...tokens, { kind: "end", text: "", at: source.length }];
};

const COMPARISONS: Record<string, string> = { "=": "==", "==": "==", "!=": "!=", "<>": "!=", "<": "<", "<=": "<=", ">": ">", ">=": ">=" };

/** The functions that are an operation of their own: name, operation, and how many arguments it takes. */
const FUNCTIONS: Record<string, { operation: string; min: number; max: number }> = {
    if: { operation: "if", min: 3, max: 3 },
    min: { operation: "min", min: 1, max: Infinity },
    max: { operation: "max", min: 1, max: Infinity },
    round: { operation: "round", min: 1, max: 2 },
    days: { operation: "daysBetween", min: 2, max: 2 },
    months: { operation: "monthsBetween", min: 2, max: 2 },
    years: { operation: "yearsBetween", min: 2, max: 2 },
};

const variable = (logic: unknown): string | undefined => {
    const name = typeof logic === "object" && logic !== null ? (logic as { var?: unknown }).var : undefined;
    return typeof name === "string" && Object.keys(logic as object).length === 1 ? name : undefined;
};

/** Every variable of `logic` under another name; the rows of a sum are read as `current`. */
const renamed = (logic: unknown, rename: (args: unknown) => unknown): unknown => {
    if (Array.isArray(logic)) return logic.map((item) => renamed(item, rename));
    if (typeof logic !== "object" || logic === null) return logic;
    return Object.fromEntries(
        Object.entries(logic).map(([operation, args]) => [operation, operation === "var" ? rename(args) : renamed(args, rename)])
    );
};

const ACCUMULATOR = { var: "accumulator" };

const sumOf = (list: string, cell: unknown): Logic => ({
    reduce: [{ var: list }, { "+": [ACCUMULATOR, renamed(cell, (name) => (typeof name === "string" ? [`current.${name}`, 0] : name))] }, 0],
});
const countOf = (list: string): Logic => ({ reduce: [{ var: list }, { "+": [ACCUMULATOR, 1] }, 0] });

class Parser {
    private index = 0;
    constructor(private readonly tokens: Token[]) {}

    private get token(): Token {
        return this.tokens[this.index];
    }

    private fail(): never {
        const { kind, at, text } = this.token;
        throw new FormulaError(kind === "end" ? "end" : "unexpected", at, text);
    }

    private accept(kind: Token["kind"], text?: string): Token | undefined {
        const token = this.token;
        if (token.kind !== kind || (text !== undefined && token.text.toLowerCase() !== text)) return undefined;
        this.index++;
        return token;
    }

    whole(): Logic {
        const logic = this.any();
        if (this.token.kind !== "end") this.fail();
        return logic;
    }

    private chain(word: string, next: () => Logic): Logic {
        const parts = [next()];
        while (this.accept("name", word)) parts.push(next());
        return parts.length === 1 ? parts[0] : { [word]: parts };
    }

    private any = (): Logic => this.chain("or", () => this.chain("and", this.negation));

    private negation = (): Logic => (this.accept("name", "not") ? { "!": [this.negation()] } : this.comparison());

    private comparison(): Logic {
        const left = this.sum();
        const operation = this.token.kind === "sign" ? COMPARISONS[this.token.text] : undefined;
        if (!operation) return left;
        this.index++;
        return { [operation]: [left, this.sum()] };
    }

    private sequence(signs: Record<string, string>, next: () => Logic): Logic {
        let left = next();
        let flat: string | undefined;
        for (;;) {
            const operation = this.token.kind === "sign" ? signs[this.token.text] : undefined;
            if (!operation) return left;
            this.index++;
            const right = next();
            if (flat === operation) ((left as Record<string, unknown[]>)[operation] as unknown[]).push(right);
            else left = { [operation]: [left, right] };
            flat = operation === "+" || operation === "*" || operation === "cat" ? operation : undefined;
        }
    }

    private sum = (): Logic =>
        this.sequence({ "+": "+", "-": "-", "&": "cat" }, () => this.sequence({ "*": "*", "/": "/", "%": "%" }, this.signed));

    private signed = (): Logic => {
        if (!this.accept("sign", "-")) return this.atom();
        const value = this.signed();
        return typeof value === "number" ? -value : { "-": [value] };
    };

    private atom(): Logic {
        const { kind, text, at } = this.token;
        if (kind === "end") this.fail();
        this.index++;
        if (kind === "number") return Number(text);
        if (kind === "text") return text;
        if (kind === "key") return { var: text };
        if (kind === "sign") {
            if (text !== "(") {
                this.index--;
                this.fail();
            }
            const inside = this.any();
            if (!this.accept("sign", ")")) this.fail();
            return inside;
        }
        if (this.token.kind === "sign" && this.token.text === "(") return this.call(text, at);
        const word = text.toLowerCase();
        if (word === "true" || word === "false") return word === "true";
        if (RESERVED.has(word) && !(word in WORDS)) {
            this.index--;
            this.fail();
        }
        return { var: WORDS[word] ?? text };
    }

    private call(name: string, at: number): Logic {
        this.index++;
        const args: Logic[] = [];
        if (!this.accept("sign", ")")) {
            do args.push(this.any());
            while (this.accept("sign", ","));
            if (!this.accept("sign", ")")) this.fail();
        }
        const word = name.toLowerCase();
        const count = (min: number, max = min) => {
            if (args.length < min || args.length > max) throw new FormulaError("arguments", at, name);
        };
        const key = (index: number): string => {
            const found = variable(args[index]);
            if (found === undefined) throw new FormulaError("list", at, name);
            return found;
        };
        switch (word) {
            case "sum": {
                count(1, 2);
                const list = key(0);
                if (args.length === 2) return sumOf(list, args[1]);
                const dot = list.lastIndexOf(".");
                if (dot < 1) throw new FormulaError("list", at, name);
                return sumOf(list.slice(0, dot), { var: list.slice(dot + 1) });
            }
            case "count":
                count(1);
                return countOf(key(0));
            case "default":
                count(2);
                if (typeof args[1] === "object") throw new FormulaError("arguments", at, name);
                return { var: [key(0), args[1]] };
            case "empty":
                count(1);
                return { "!!": [{ missing: [key(0)] }] };
            case "contains":
                count(2);
                return { in: [args[1], args[0]] };
        }
        const known = Object.prototype.hasOwnProperty.call(FUNCTIONS, word) ? FUNCTIONS[word] : undefined;
        if (!known) throw new FormulaError("function", at, name);
        count(known.min, known.max);
        return { [known.operation]: args };
    }
}

/**
 * Reads a formula: `+ - * / %`, `&` between texts, `= != < <= > >=`, `and or not`, parentheses, the
 * keys of the fields (`[a-key]` for one that is not a plain word), `today`, `now`, `value`, and the
 * functions `if min max round days months years sum count default empty contains`. Throws a `FormulaError`.
 */
export function parseFormula(source: string): RulesLogic {
    return new Parser(tokensOf(source)).whole() as RulesLogic;
}

const LEVELS: Record<string, number> = { or: 1, and: 2, "!": 3, "==": 4, "!=": 4, "<": 4, "<=": 4, ">": 4, ">=": 4, "+": 5, "-": 5, cat: 5, "*": 6, "/": 6, "%": 6 };
const SIGNS: Record<string, string> = { "==": "=", cat: "&" };

const named = (key: string): string => {
    const word = Object.keys(WORDS).find((name) => WORDS[name] === key);
    if (word) return word;
    const plain = new RegExp(`^${NAME.source}$`).test(key) && !RESERVED.has(key.toLowerCase());
    return plain ? key : `[${key}]`;
};

const written = (logic: unknown, above = 0): string => {
    if (typeof logic === "number" || typeof logic === "boolean") return String(logic);
    if (typeof logic === "string") return logic.includes('"') ? `'${logic}'` : `"${logic}"`;
    if (typeof logic !== "object" || logic === null || Array.isArray(logic)) throw new Error("not a formula");
    const [operation, raw] = Object.entries(logic)[0] ?? [];
    const args = Array.isArray(raw) ? raw : [raw];
    if (operation === "var") return args.length === 1 ? named(String(args[0])) : `default(${named(String(args[0]))}, ${written(args[1])})`;
    if (operation === "in") return `contains(${written(args[1])}, ${written(args[0])})`;
    if (operation === "!!") return `empty(${named(String((args[0] as { missing: string[] }).missing[0]))})`;
    if (operation === "reduce") {
        const list = named(String((args[0] as { var: string }).var));
        const cell = (args[1] as { "+": unknown[] })["+"][1];
        if (cell === 1) return `count(${list})`;
        const row = renamed(cell, (name) => String((name as unknown[])[0]).replace(/^current\./, ""));
        const field = variable(row);
        return field && !field.includes(".") && !named(field).startsWith("[") && !list.startsWith("[") ? `sum(${list}.${field})` : `sum(${list}, ${written(row)})`;
    }
    const call = Object.keys(FUNCTIONS).find((name) => FUNCTIONS[name].operation === operation);
    if (call) return `${call}(${args.map((arg) => written(arg)).join(", ")})`;
    const level = LEVELS[operation];
    if (level === undefined) throw new Error("not a formula");
    const text =
        args.length === 1
            ? `${operation === "!" ? "not " : operation}${written(args[0], operation === "!" ? level : 7)}`
            : args.map((arg, index) => written(arg, index ? level + 1 : level)).join(` ${SIGNS[operation] ?? operation} `);
    return level < above ? `(${text})` : text;
};

const sameLogic = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** The formula of an expression; undefined for JsonLogic that no formula writes, which is then edited as JSON. */
export function printFormula(logic: unknown): string | undefined {
    try {
        const text = written(logic);
        return sameLogic(parseFormula(text), logic) ? text : undefined;
    } catch {
        return undefined;
    }
}
