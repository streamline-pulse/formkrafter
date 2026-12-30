import { JsRuntimeNotReadyError, jsParser } from "../services/js-runtime.js";
import { applyLogic } from "../utils/logic.js";
import { formatIsoMoment, parseMoment, type MomentBound, type MomentLimit } from "../utils/moments.js";
import { linearRegExp } from "../validators/linear-regexp.js";
import type { Validation } from "../validators/validation.js";

/**
 * Reads the JavaScript of a Form.io `validate.custom` and says it with declarative checks, which
 * the servers run too. Only what keeps its meaning is translated: anything else throws
 * `Untranslatable`, and the converter keeps the code.
 */

export type FieldKind = "string" | "number" | "boolean" | "date" | "datetime" | "other";

type Node = { type: string } & Record<string, unknown>;
type Term = { logic: unknown; kind: FieldKind };

/** What must hold, the negations already pushed down to the leaves. `present` without a field is this one. */
type Condition =
    | { all: Condition[] }
    | { any: Condition[] }
    | { present: string | null; not: boolean }
    | { pattern: string }
    | { limit: "earliest" | "latest"; value: MomentLimit; empty: boolean }
    | { logic: unknown };

type Outcome = { pass: Condition; message?: string };
type Instant = { own: true } | { own: false; at: MomentLimit; timed: boolean };
type Relation = ">" | ">=" | "<" | "<=";

class Untranslatable extends Error {}
const giveUp = (): never => {
    throw new Untranslatable();
};

const NEVER: Condition = { any: [] };
const VALUE = { var: "_value" };
const DAY = 86_400;
const MIRROR: Record<string, string> = { ">": "<", ">=": "<=", "<": ">", "<=": ">=" };
const OPPOSITE: Record<string, string> = {
    ">": "<=", ">=": "<", "<": ">=", "<=": ">",
    "==": "!=", "!=": "==", "===": "!==", "!==": "===",
};
const isRelation = (op: string): op is Relation => op in MIRROR;

const UNIT_NAMES: Array<[unit: "years" | "months" | "days" | "hours" | "minutes", names: string[], times: number]> = [
    ["years", ["y", "year", "years"], 1],
    ["months", ["M", "month", "months"], 1],
    ["days", ["w", "week", "weeks"], 7],
    ["days", ["d", "day", "days"], 1],
    ["hours", ["h", "hour", "hours"], 1],
    ["minutes", ["m", "minute", "minutes"], 1],
];

const isNode = (node: unknown): node is Node => typeof node === "object" && node !== null && "type" in node;
const nodesOf = (list: unknown): Node[] => (list as unknown[]).map((node) => (isNode(node) ? node : giveUp()));
const isNamed = (node: unknown, name: string) => isNode(node) && node.type === "Identifier" && node.name === name;

/** `add` of `moment().add(1, "day")`, with what it is called on; undefined for any other node. */
const methodCall = (node: Node): { on: Node; name: string; args: Node[] } | undefined => {
    const callee = node.type === "CallExpression" ? (node.callee as Node) : undefined;
    if (callee?.type !== "MemberExpression" || callee.computed) return undefined;
    return { on: callee.object as Node, name: (callee.property as Node).name as string, args: nodesOf(node.arguments) };
};

const wholeNumber = (node: Node | undefined): number => {
    if (node?.type === "UnaryExpression" && node.operator === "-") return -wholeNumber(node.argument as Node);
    return node?.type === "Literal" && Number.isSafeInteger(node.value) ? (node.value as number) : giveUp();
};

const literalText = (node: Node): string | undefined => {
    if (node.type === "Literal" && typeof node.value === "string") return node.value;
    if (node.type === "TemplateLiteral" && (node.expressions as unknown[]).length === 0)
        return ((node.quasis as Node[])[0].value as { cooked: string }).cooked;
    return undefined;
};

const shiftFixed = (at: string, seconds: number): string => {
    const moment = parseMoment(at) ?? giveUp();
    return formatIsoMoment({ kind: seconds % DAY ? "datetime" : moment.kind, at: moment.at + seconds });
};

const shift = (at: MomentLimit, unit: (typeof UNIT_NAMES)[number][0], count: number): MomentLimit => {
    if (count === 0) return at;
    if (typeof at === "string") {
        const seconds = { days: DAY, hours: 3600, minutes: 60, months: 0, years: 0 }[unit];
        return seconds ? shiftFixed(at, count * seconds) : giveUp();
    }
    // A limit moves by its years and months first.
    if ((unit === "years" || unit === "months") && (at.days || at.hours || at.minutes)) return giveUp();
    const { [unit]: before = 0, ...rest } = at;
    return before + count === 0 ? rest : { ...rest, [unit]: before + count };
};

const variablesOf = (logic: unknown): string[] => {
    if (Array.isArray(logic)) return logic.flatMap(variablesOf);
    if (typeof logic !== "object" || logic === null) return [];
    return Object.entries(logic).flatMap(([name, args]) =>
        name === "var" ? [String(args)] : name === "missing" ? (args as string[]) : variablesOf(args)
    );
};

/** What a condition makes of an empty answer; undefined when it depends on something else. */
function onEmpty(condition: Condition): boolean | undefined {
    if ("all" in condition || "any" in condition) {
        const [parts, decisive] = "all" in condition ? [condition.all, false] : [condition.any, true];
        const results = parts.map(onEmpty);
        if (results.includes(decisive)) return decisive;
        return results.includes(undefined) ? undefined : !decisive;
    }
    if ("present" in condition) return condition.present === null ? condition.not : undefined;
    if ("pattern" in condition) return new RegExp(condition.pattern).test("");
    if ("limit" in condition) return condition.empty;
    return variablesOf(condition.logic).every((name) => name === "_value")
        ? applyLogic(condition.logic, { _value: "" }) === true
        : undefined;
}

class Reader {
    private readonly constants = new Map<string, Node>();

    constructor(
        private readonly own: FieldKind,
        private readonly fields: ReadonlyMap<string, FieldKind>
    ) {}

    /** The outcomes left once the statements ran: the first one that does not pass refuses the answer. */
    run(statements: Node[], before: Outcome[]): Outcome[] {
        let outcomes = before;
        for (const statement of statements) {
            if (statement.type === "EmptyStatement") continue;
            if (statement.type === "BlockStatement") outcomes = this.run(nodesOf(statement.body), outcomes);
            else if (statement.type === "VariableDeclaration") {
                for (const { id, init } of nodesOf(statement.declarations)) {
                    const name = (id as Node).name;
                    if (typeof name !== "string" || !isNode(init) || this.constants.has(name)) return giveUp();
                    this.constants.set(name, init);
                }
            } else if (statement.type === "IfStatement") {
                const branch = (node: unknown) => (isNode(node) ? this.run([node], outcomes) : outcomes);
                outcomes = this.choose(statement.test as Node, branch(statement.consequent), branch(statement.alternate));
            } else {
                const assignment = statement.type === "ExpressionStatement" ? (statement.expression as Node) : giveUp();
                if (this.setsMidnight(assignment)) continue;
                if (assignment.type !== "AssignmentExpression" || assignment.operator !== "=" || !isNamed(assignment.left, "valid"))
                    return giveUp();
                outcomes = this.outcomes(assignment.right as Node);
            }
        }
        return outcomes;
    }

    /** `today.setHours(0, 0, 0, 0);` changes the date it is called on. */
    private setsMidnight(node: Node): boolean {
        const call = methodCall(node);
        const init = call?.name === "setHours" ? this.constantOf(call.on) : undefined;
        if (!call || !init) return false;
        this.constants.set(call.on.name as string, { ...node, callee: { ...(node.callee as Node), object: init } });
        return true;
    }

    private outcomes(node: Node): Outcome[] {
        const constant = this.constantOf(node);
        if (constant) return this.outcomes(constant);
        const text = literalText(node);
        if (text !== undefined) return text ? [{ pass: NEVER, message: text }] : giveUp();
        if (node.type === "Literal" && node.value === true) return [];
        if (node.type === "ConditionalExpression")
            return this.choose(node.test as Node, this.outcomes(node.consequent as Node), this.outcomes(node.alternate as Node));
        if (node.type === "LogicalExpression" && node.operator === "||") {
            const message = literalText(node.right as Node);
            if (message) return [{ pass: this.condition(node.left as Node), message }];
        }
        return [{ pass: this.condition(node) }];
    }

    private choose(test: Node, yes: Outcome[], no: Outcome[]): Outcome[] {
        const refuses = (outcomes: Outcome[]) => outcomes.some(({ pass }) => pass === NEVER);
        // Beside a branch that always refuses, the other one needs no guard: the answer is refused either way.
        const guard = (outcomes: Outcome[], not: boolean, other: Outcome[]) =>
            outcomes.map(({ pass, message }) => {
                if (pass !== NEVER && refuses(other)) return { pass, message };
                const otherwise = this.condition(test, not);
                return { pass: pass === NEVER ? otherwise : { any: [otherwise, pass] }, message };
            });
        return [...guard(yes, true, no), ...guard(no, false, yes)];
    }

    private condition(node: Node, not = false): Condition {
        const constant = this.constantOf(node);
        if (constant) return this.condition(constant, not);
        if (node.type === "Literal" && typeof node.value === "boolean") return node.value !== not ? { all: [] } : NEVER;
        if (node.type === "UnaryExpression" && node.operator === "!") return this.condition(node.argument as Node, !not);
        if (node.type === "LogicalExpression" && node.operator !== "??") {
            const parts = [node.left, node.right].map((side) => this.condition(side as Node, not));
            return (node.operator === "&&") !== not ? { all: parts } : { any: parts };
        }
        if (node.type === "BinaryExpression" && (node.operator as string) in OPPOSITE)
            return this.comparison(node.operator as string, node.left as Node, node.right as Node, not);

        const call = methodCall(node);
        if (call) {
            const found = this.question(call, node, not);
            if (found) return found;
        }
        if (node.type === "CallExpression" && isNamed(node.callee, "Boolean"))
            return this.condition(nodesOf(node.arguments)[0] ?? giveUp(), not);
        const { logic } = this.term(node);
        const variable = variablesOf(logic);
        if (typeof logic === "object" && logic !== null && "var" in logic)
            return { present: variable[0] === "_value" ? null : variable[0], not };
        return { logic: { [not ? "!" : "!!"]: [logic] } };
    }

    /** The methods that answer yes or no. */
    private question(call: { on: Node; name: string; args: Node[] }, node: Node, not: boolean): Condition | undefined {
        const { on, name, args } = call;
        if (name === "test" && on.regex) return this.matches(on, args[0], not);
        if (name === "match" && args[0]?.regex) return this.matches(args[0], on, not);
        if (name === "isValid" && this.isOwn(on)) return { present: null, not };
        const relation = ({ isAfter: ">", isSameOrAfter: ">=", isBefore: "<", isSameOrBefore: "<=" } as Record<string, Relation>)[name];
        if (relation) {
            const byDay = args.length > 1;
            if (byDay && !["d", "day", "days"].includes(literalText(args[1]) ?? "")) return giveUp();
            const other = args.length ? this.instant(args[0]) : this.now();
            return this.limit(relation, this.instant(on), other, not, byDay);
        }
        if (name === "includes") return { logic: this.isIn(on, args[0], not) };
        if (name === "startsWith" || name === "endsWith") {
            const [text, part] = [this.text(this.term(on)), literalText(args[0] ?? giveUp())];
            if (!part || args.length > 1) return giveUp();
            const taken = name === "startsWith" ? [text, 0, part.length] : [text, -part.length];
            return { logic: { [not ? "!=" : "=="]: [{ substr: taken }, part] } };
        }
        return node.type === "CallExpression" ? undefined : giveUp();
    }

    private comparison(op: string, left: Node, right: Node, not: boolean): Condition {
        const constants = [this.constantOf(left), this.constantOf(right)];
        if (constants[0] || constants[1]) return this.comparison(op, constants[0] ?? left, constants[1] ?? right, not);
        const isPlain = (node: Node) => node.type === "Literal" || node.type === "UnaryExpression" || isNamed(node, "undefined");
        if (isPlain(left) && !isPlain(right)) return this.comparison(MIRROR[op] ?? op, right, left, not);
        const asked = not ? OPPOSITE[op] : op;

        if (left.type === "MemberExpression" && !left.computed && isNamed(left.property, "length"))
            return this.length(asked, left.object as Node, wholeNumber(right));

        const call = methodCall(left);
        if (call?.name === "indexOf" && isPlain(right)) {
            const found = `${asked[0]}${asked === "===" || asked === "!==" ? "=" : asked.slice(1)}${wholeNumber(right)}`;
            if (["!=-1", ">-1", ">=0"].includes(found)) return { logic: this.isIn(call.on, call.args[0], false) };
            if (["==-1", "<0", "<=-1"].includes(found)) return { logic: this.isIn(call.on, call.args[0], true) };
            return giveUp();
        }
        if (call?.name === "diff") return this.gap(asked, call.on, call.args, wholeNumber(right), not);

        const isNothing = right.type === "Literal" ? right.value === null || right.value === "" : isNamed(right, "undefined");
        if (isNothing) {
            if (isRelation(op)) return giveUp();
            if (call?.name === "match") return this.condition(left, asked.startsWith("="));
            const { logic } = this.term(left);
            const [name] = typeof logic === "object" && logic !== null && "var" in logic ? variablesOf(logic) : [giveUp()];
            const empty = asked.startsWith("=");
            if (name === "_value") return { present: null, not: empty };
            return { logic: { [empty ? "!!" : "!"]: [{ missing: [name] }] } };
        }

        if (isRelation(op) && [left, right].some((side) => this.isOwn(side)) && this.isDate(this.own))
            return this.limit(op, this.instant(left), this.instant(right), not);

        const [a, b] = [this.term(left), this.term(right)];
        // Form.io keeps the value of a choice as a number or a text; here it is a text.
        const mixes = (a.kind === "number") !== (b.kind === "number");
        if (isRelation(op)) return { logic: not ? { "!": [{ [op]: [a.logic, b.logic] }] } : { [op]: [a.logic, b.logic] } };
        return { logic: { [mixes ? asked.slice(0, 2) : asked]: [a.logic, b.logic] } };
    }

    private constantOf(node: Node): Node | undefined {
        return node.type === "Identifier" ? this.constants.get(node.name as string) : undefined;
    }

    private isDate(kind: FieldKind): boolean {
        return kind === "date" || kind === "datetime";
    }

    private isOwn(node: Node): boolean {
        try {
            return this.instant(node).own;
        } catch {
            return false;
        }
    }

    private isIn(list: Node, item: Node | undefined, not: boolean): unknown {
        const resolved = this.constantOf(list) ?? list;
        const values =
            resolved.type === "ArrayExpression"
                ? nodesOf(resolved.elements).map((element) => this.term(element))
                : undefined;
        const sought = this.term(item ?? giveUp());
        const kinds = new Set(values?.map(({ kind }) => kind));
        // `in` compares strictly, as `includes` does; the values of a choice are texts here.
        const asText = values && kinds.size === 1 && kinds.has("number") && sought.kind === "string";
        const held = values
            ? values.map(({ logic }) => (asText ? String(logic) : logic))
            : this.text(this.term(resolved));
        const found = { in: [values ? sought.logic : this.text(sought), held] };
        return not ? { "!": [found] } : found;
    }

    private matches(regex: Node, tested: Node | undefined, not: boolean): Condition {
        const { pattern, flags } = regex.regex as { pattern: string; flags: string };
        const isValue = this.own === "string" && this.text(this.term(tested ?? giveUp())) === VALUE;
        if (not || !isValue || /[^gu]/.test(flags)) return giveUp();
        linearRegExp(pattern);
        return { pattern };
    }

    /** How long this answer is, which JsonLogic cannot count: a pattern does. */
    private length(op: string, of: Node, count: number): Condition {
        if (this.own !== "string" || this.text(this.term(of)) !== VALUE || count < 0 || count > 1000) return giveUp();
        const sizes: Record<string, string | undefined> = {
            ">=": `${count},`,
            ">": `${count + 1},`,
            "<=": `0,${count}`,
            "<": count > 0 ? `0,${count - 1}` : undefined,
            "==": `${count}`,
            "===": `${count}`,
        };
        const size = sizes[op] ?? (count === 0 && op.startsWith("!") ? "1," : giveUp());
        return { pattern: `^[\\s\\S]{${size}}$` };
    }

    private term(node: Node): Term {
        const constant = this.constantOf(node);
        if (constant) return this.term(constant);
        const { value } = node;
        if (node.type === "Literal" && !node.regex && ["string", "number", "boolean"].includes(typeof value))
            return { logic: value, kind: typeof value as FieldKind };
        if (isNamed(node, "input") || isNamed(node, "value")) return { logic: VALUE, kind: this.known(this.own) };

        if (node.type === "MemberExpression") {
            const { object, property } = node as unknown as { object: Node; property: Node };
            const name = node.computed ? literalText(property) : (property.name as string);
            if (!name || !(isNamed(object, "data") || isNamed(object, "row"))) return giveUp();
            return { logic: { var: name }, kind: this.known(this.fields.get(name) ?? "other") };
        }
        if (node.type === "TemplateLiteral") {
            const quasis = nodesOf(node.quasis).map((quasi) => (quasi.value as { cooked: string }).cooked);
            const parts = nodesOf(node.expressions).map((part) => this.term(part));
            if (parts.length === 1 && quasis.every((quasi) => !quasi)) return { logic: this.text(parts[0]), kind: "string" };
            const pieces = quasis.flatMap((quasi, index) => [quasi, parts[index]?.logic]).filter((piece) => piece !== undefined && piece !== "");
            return { logic: { cat: pieces }, kind: "string" };
        }
        if (node.type === "UnaryExpression" && (node.operator === "-" || node.operator === "+")) {
            const { logic, kind } = this.term(node.argument as Node);
            if (typeof logic === "number") return { logic: node.operator === "-" ? -logic : logic, kind };
            return { logic: { [node.operator]: [logic] }, kind: "number" };
        }
        if (node.type === "BinaryExpression" && ["+", "-", "*", "/", "%"].includes(node.operator as string)) {
            const sides = [node.left, node.right].map((side) => this.term(side as Node));
            if (node.operator !== "+" || sides.every(({ kind }) => kind === "number"))
                return { logic: { [node.operator as string]: sides.map(({ logic }) => logic) }, kind: "number" };
            return sides.some(({ kind }) => kind === "string") ? { logic: { cat: sides.map(({ logic }) => logic) }, kind: "string" } : giveUp();
        }
        if (node.type !== "CallExpression") return giveUp();

        const args = nodesOf(node.arguments);
        if (args.length === 1 && isNamed(node.callee, "String")) return { logic: this.text(this.term(args[0])), kind: "string" };
        if (args.length === 1 && (isNamed(node.callee, "Number") || isNamed(node.callee, "parseFloat")))
            return { logic: { "+": [this.term(args[0]).logic] }, kind: "number" };
        const call = methodCall(node) ?? giveUp();
        if (call.name === "toString" && !args.length) return { logic: this.text(this.term(call.on)), kind: "string" };
        const text = this.text(this.term(call.on));
        const [from, to] = call.name === "charAt" ? [wholeNumber(args[0]), wholeNumber(args[0]) + 1] : args.map(wholeNumber);
        const count = to === undefined ? undefined : call.name === "substr" ? to : to - from;
        if (!["substring", "substr", "slice", "charAt"].includes(call.name) || !(from >= 0) || (count !== undefined && count <= 0))
            return giveUp();
        return { logic: { substr: count === undefined ? [text, from] : [text, from, count] }, kind: "string" };
    }

    private known(kind: FieldKind): FieldKind {
        return kind === "other" ? giveUp() : kind;
    }

    private text({ logic, kind }: Term): unknown {
        return kind === "number" ? { cat: [logic] } : logic;
    }

    private now(): Instant {
        return { own: false, at: { base: "now" }, timed: true };
    }

    instant(node: Node): Instant {
        const constant = this.constantOf(node);
        if (constant) return this.instant(constant);
        const text = literalText(node);
        if (text !== undefined) return fixedInstant(text);

        const isMoment = node.type === "CallExpression" && isNamed(node.callee, "moment");
        if (isMoment || (node.type === "NewExpression" && isNamed(node.callee, "Date"))) {
            const args = nodesOf(node.arguments);
            if (!args.length) return this.now();
            // A second argument says how the text is written: dates are ISO here, but a text of the code is not.
            return args.length === 1 || literalText(args[0]) === undefined ? this.instant(args[0]) : giveUp();
        }
        const call = methodCall(node);
        if (!call) {
            const { logic, kind } = this.term(node);
            if (!this.isDate(kind) || typeof logic !== "object" || logic === null || !("var" in logic)) return giveUp();
            return logic === VALUE
                ? { own: true }
                : { own: false, at: { base: "field", field: logic.var as string }, timed: kind === "datetime" };
        }
        if (call.name === "now" && isNamed(call.on, "Date")) return this.now();

        const from = this.instant(call.on);
        if (["toDate", "valueOf", "getTime", "clone"].includes(call.name)) return from;
        const toDay =
            (call.name === "startOf" && ["day", "days", "d"].includes(literalText(call.args[0]) ?? "")) ||
            (call.name === "format" && literalText(call.args[0]) === "YYYY-MM-DD") ||
            (call.name === "setHours" && call.args.length > 0 && call.args.every((part) => wholeNumber(part) === 0));
        if (toDay) return this.dayOf(from);
        if (from.own || (call.name !== "add" && call.name !== "subtract") || call.args.length !== 2) return giveUp();
        const { unit, times } = unitOf(call.args[1]);
        const count = wholeNumber(call.args[0]) * times * (call.name === "add" ? 1 : -1);
        return { ...from, at: shift(from.at, unit, count), timed: from.timed || unit === "hours" || unit === "minutes" };
    }

    private dayOf(instant: Instant): Instant {
        if (instant.own) return this.own === "date" ? instant : giveUp();
        if (!instant.timed) return instant;
        const { at } = instant;
        if (typeof at === "string") return { own: false, at: at.slice(0, 10), timed: false };
        if (at.base !== "now" || at.hours || at.minutes) return giveUp();
        return { own: false, at: { ...at, base: "today" }, timed: false };
    }

    /** `left relation right`, one of them being this answer, as an earliest or a latest date. */
    private limit(written: Relation, left: Instant, right: Instant, not: boolean, byDay = false): Condition {
        if (left.own === right.own) return giveUp();
        const [other, facing] = left.own ? [right, written] : [left, MIRROR[written]];
        const relation = (not ? OPPOSITE[facing] : facing) as Relation;
        if (other.own) return giveUp();
        const isAfter = relation.startsWith(">");
        const isStrict = relation.length === 1;
        const found = (value: MomentLimit): Condition => ({ limit: isAfter ? "earliest" : "latest", value, empty: not });

        const follows = (at: MomentLimit, base: MomentBound["base"]) => typeof at === "object" && at.base === base;
        if (this.own === "date" || byDay) {
            const day = this.dayOf(other);
            if (day.own) return giveUp();
            // Now is later than the start of today: only tomorrow comes after it.
            const isPast = other.timed && !byDay;
            if (isPast && !follows(other.at, "now")) return giveUp();
            const days = isPast ? Number(isAfter) : isStrict ? (isAfter ? 1 : -1) : 0;
            return found(shift(day.at, "days", days));
        }
        if (this.own !== "datetime") return giveUp();
        if (!other.timed) {
            if (isAfter === isStrict) return giveUp();
            return found(isAfter ? other.at : shift(other.at, "days", -1));
        }
        const minutes = follows(other.at, "now") ? Number(isAfter) : isStrict ? (isAfter ? 1 : -1) : 0;
        return found(shift(other.at, "minutes", minutes));
    }

    /** `left.diff(right, unit)` compared with a whole number. */
    private gap(op: string, left: Node, [right, name, exact]: Node[], count: number, not: boolean): Condition {
        const least = op === ">" || op === "<=" ? count + 1 : count;
        if (!isRelation(op) || !right || !name || exact || least < 1) return giveUp();
        const [from, to] = [this.instant(left), this.instant(right)];
        const { unit, times } = unitOf(name);
        const moved = (instant: Instant, sign: number): Instant =>
            instant.own ? giveUp() : { ...instant, at: shift(instant.at, unit, sign * least * times), timed: instant.timed || unit === "hours" || unit === "minutes" };
        const isEnough = op.startsWith(">");
        const condition = from.own
            ? this.limit(isEnough ? ">=" : "<", from, moved(to, 1), false)
            : this.limit(isEnough ? "<=" : ">", to, moved(from, -1), false);
        return { ...condition, empty: not } as Condition;
    }

    private toLogic(condition: Condition): unknown {
        if ("all" in condition) return condition.all.length ? { and: condition.all.map((part) => this.toLogic(part)) } : giveUp();
        if ("any" in condition) return condition.any.length ? { or: condition.any.map((part) => this.toLogic(part)) } : giveUp();
        if ("logic" in condition) return condition.logic;
        if ("present" in condition) return { [condition.not ? "!" : "!!"]: [{ var: condition.present ?? "_value" }] };
        if ("pattern" in condition || this.own !== "date") return giveUp();

        const { value, limit } = condition;
        const { days = 0, ...bound } = typeof value === "string" ? { base: value } : value;
        const from = typeof value === "string" ? value : { var: value.base === "today" ? "_today" : value.field };
        if (Object.keys(bound).some((name) => name !== "base" && name !== "field")) return giveUp();
        return { [limit === "earliest" ? ">=" : "<="]: [{ daysBetween: [from, VALUE] }, days] };
    }

    /** The checks that stand for a condition, for an answer that is not empty: the others are not checked. */
    checks(condition: Condition): Array<Omit<Validation, "message">> {
        if ("all" in condition) return condition.all.flatMap((part) => this.checks(part));
        if ("present" in condition && condition.present === null)
            return condition.not ? giveUp() : [{ validator: "required" }];
        if ("pattern" in condition) return [{ validator: "pattern", value: condition.pattern }];
        if ("limit" in condition) return [{ validator: condition.limit, value: condition.value }];
        if (!("any" in condition)) return [{ validator: "check", value: this.toLogic(condition) }];

        const ownPresence = condition.any.filter((part) => "present" in part && part.present === null) as Array<{ not: boolean }>;
        if (ownPresence.some(({ not }) => !not)) return giveUp();
        const rest = condition.any.filter((part) => !("present" in part && part.present === null));
        // A limit that follows an empty field already says nothing.
        const limits = rest.filter((part) => "limit" in part);
        const limit = limits.length === 1 ? limits[0] : undefined;
        const followed = limit && "limit" in limit && typeof limit.value === "object" ? limit.value.field : undefined;
        const left = rest.filter((part) => !(followed && "present" in part && part.not && part.present === followed));
        if (left.length === 1) return this.checks(left[0]);
        return [{ validator: "check", value: this.toLogic({ any: left }) }];
    }
}

const unitOf = (node: Node) => {
    const name = literalText(node);
    const [unit, , times] = UNIT_NAMES.find(([, names]) => names.includes(name ?? "")) ?? giveUp();
    return { unit, times };
};

const fixedInstant = (text: string): Instant => {
    const local = localMoment(text) ?? giveUp();
    return { own: false, at: local, timed: local.includes("T") };
};

/** `2026-05-01T10:30` of a date Form.io wrote with seconds and an offset; undefined when it is not a date. */
export function localMoment(text: string): string | undefined {
    const match = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?\s*(?:Z|[+-]\d{2}:?\d{2})?)?$/.exec(text.trim());
    const local = match && (match[2] ? `${match[1]}T${match[2]}` : match[1]);
    return local && parseMoment(local) ? local : undefined;
}

const programOf = (code: string): Node[] => nodesOf((jsParser()(code, { ecmaVersion: "latest" }) as unknown as Node).body);

/** Runs a reading; undefined when the code says something the checks cannot. */
const attempt = <T>(read: () => T): T | undefined => {
    try {
        return read();
    } catch (error) {
        // Not a code without equivalent: nobody has read it.
        if (error instanceof JsRuntimeNotReadyError) throw error;
        return undefined;
    }
};

export interface TranslatedCustom {
    validations: Validation[];
    /** What the code says of an empty answer depends on the others, and an empty answer is not checked. */
    skipsEmpty: boolean;
}

/** The checks that stand for a `validate.custom`; undefined when some of it has no equivalent. */
export function translateCustom(
    code: string,
    own: FieldKind,
    fields: ReadonlyMap<string, FieldKind>
): TranslatedCustom | undefined {
    return attempt(() => {
        const reader = new Reader(own, fields);
        const validations: Validation[] = [];
        let skipsEmpty = false;
        for (const { pass, message } of reader.run(programOf(code), [])) {
            const isRequired = validations.some(({ validator }) => validator === "required");
            const checks = reader.checks(pass).filter(({ validator }, index, all) =>
                validator !== "required" || (!isRequired && all.findIndex((check) => check.validator === "required") === index)
            );
            const empty = onEmpty(pass);
            skipsEmpty ||= empty === undefined;
            if (empty === false && !isRequired && !checks.some(({ validator }) => validator === "required"))
                checks.unshift({ validator: "required" });
            validations.push(...checks.map((check) => (message === undefined ? check : { ...check, message })));
        }
        return { validations, skipsEmpty };
    });
}

/** A limit written as a date, or as `moment().add(1, "days")`; undefined when it cannot be said without code. */
export function translateLimit(
    written: unknown,
    own: "date" | "datetime",
    fields: ReadonlyMap<string, FieldKind>
): MomentLimit | undefined {
    if (typeof written !== "string") return undefined;
    const fixed = localMoment(written);
    if (fixed) return own === "date" ? fixed.slice(0, 10) : fixed;
    return attempt(() => {
        const [statement, ...others] = programOf(written);
        if (statement.type !== "ExpressionStatement" || others.length) return giveUp();
        const instant = new Reader(own, fields).instant(statement.expression as Node);
        if (instant.own) return giveUp();
        const { at } = instant;
        if (own === "datetime" || !instant.timed) return at;
        if (typeof at === "string") return at.slice(0, 10);
        // The calendar of a date reads the day of the limit.
        return at.hours || at.minutes ? giveUp() : { ...at, base: at.base === "now" ? "today" : at.base };
    });
}
