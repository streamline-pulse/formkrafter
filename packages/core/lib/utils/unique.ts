import type { BrickSpec } from "./brick-spec.js";
import { labelled, rowScope } from "./brick-spec.js";
import { isEmptyValue, withoutEmpty } from "./calculate.js";
import { resolveLocalizedText } from "./localized-text.js";
import { getAffectedProperties, requireJsRuntime } from "../brick/utils.js";
import { defaultValidationMessage } from "../validators/default-messages.js";
import { services } from "../services/index.js";

/**
 * Who may give a `unique` answer again: `own`, whoever gave it, once what they gave it for is over;
 * `never`, nobody. The value of the validation, `own` when it says nothing else.
 */
export type UniqueReuse = "own" | "never";

/** An answer that no other submission may hold (`unique`), for the host to look up. */
export interface UniqueCheck {
    /** Where the answer is, as errors are keyed: `code`, or `items[0].code`. */
    key: string;
    /** The field it answers: `code`, or `items.code`. */
    field: string;
    value: unknown;
    message: string;
    /** The host applies it: it alone knows who answers, and what is over. */
    reuse: UniqueReuse;
}

type Data = Record<string, unknown>;

const isUnique = (brick: BrickSpec) => brick.validations?.find(({ validator }) => validator === "unique");
const uniqueCache = new WeakMap<BrickSpec, boolean>();

const hasUnique = (spec: BrickSpec): boolean => {
    let found = uniqueCache.get(spec);
    if (found === undefined) {
        found = isUnique(spec) !== undefined || (spec.children ?? []).some(hasUnique);
        uniqueCache.set(spec, found);
    }
    return found;
};

/**
 * The answers to look up before a submission is accepted: the fields that carry `unique`, neither
 * empty nor hidden, rows of collections included. FormKrafter cannot know the other submissions:
 * the host compares each value with those it holds.
 */
export function collectUniqueChecks(spec: BrickSpec, data: unknown, locale?: string, context?: Data): UniqueCheck[] {
    if (!hasUnique(spec)) return [];
    requireJsRuntime(spec, "collectUniqueChecks");
    const checks: UniqueCheck[] = [];

    const walk = (brick: BrickSpec, present: Data, scope: Data, at: string, field: string, parentHidden: boolean) => {
        const hidden = parentHidden || (!!brick.rules?.length && getAffectedProperties(brick.rules, scope)?.hidden === true);
        const key = brick.type === "panel" ? undefined : brick.configs?.key;
        const validation = isUnique(brick);
        if (hidden) return;
        if (key && brick.type === "input" && validation && !isEmptyValue(present[key])) {
            const message = resolveLocalizedText(validation.message, locale);
            checks.push({
                key: `${at}${key}`,
                field: `${field}${key}`,
                value: present[key],
                message: labelled(typeof message === "string" ? message : defaultValidationMessage("unique", locale), brick, locale),
                reuse: validation.value === "never" ? "never" : "own",
            });
        }
        if (brick.type === "collection") {
            const rows = key ? present[key] : undefined;
            if (!Array.isArray(rows)) return;
            rows.forEach((row, index) => {
                const cells = withoutEmpty(typeof row === "object" && row !== null ? (row as Data) : {});
                for (const child of brick.children ?? [])
                    walk(child, cells, rowScope(brick, scope, cells), `${at}${key}[${index}].`, `${field}${key}.`, false);
            });
            return;
        }
        for (const child of brick.children ?? []) walk(child, present, scope, at, field, hidden);
    };

    const present = withoutEmpty(typeof data === "object" && data !== null ? (data as Data) : {});
    walk(spec, present, { ...present, ...context }, "", "", false);
    return checks;
}

const sameAnswer = ({ field, value }: UniqueCheck): string => JSON.stringify([field, value]);

/** The answers given twice in the same submission, on two rows of a table: the later ones, with their message. */
export function repeatedAnswers(checks: UniqueCheck[]): Record<string, string> {
    const seen = new Set<string>();
    const errors: Record<string, string> = {};
    for (const check of checks) {
        if (typeof check.value === "object") continue;
        const answer = sameAnswer(check);
        if (seen.has(answer)) errors[check.key] = check.message;
        seen.add(answer);
    }
    return errors;
}

/**
 * Asks the host (`services.uniquenessService`) which answers are already taken, and remembers what
 * it said. An answer that could not be looked up refuses nothing: the server looks again.
 */
export class UniquenessKeeper {
    private taken = new Map<string, boolean>();
    private asked = new Map<string, Promise<void>>();

    constructor(private readonly options: { checks: () => UniqueCheck[]; context: () => Data | undefined; onAnswer: () => void }) {}

    /** What was said may no longer hold: another record is open. */
    forget(): void {
        this.taken.clear();
    }

    /** The answers known to be taken, with their message. */
    errors(checks = this.options.checks()): Record<string, string> {
        if (!this.taken.size) return {};
        return Object.fromEntries(
            checks
                .filter((check) => this.taken.get(sameAnswer(check)) === true)
                .map(({ key, message }) => [key, message])
        );
    }

    /** Looks up the answers that were not yet. */
    async settle(): Promise<void> {
        const service = services.uniquenessService;
        if (!service) return;
        const waiting = this.options
            .checks()
            .filter((check) => !this.taken.has(sameAnswer(check)))
            .map((check) => {
                const answer = sameAnswer(check);
                const { message: _message, ...question } = check;
                const asked =
                    this.asked.get(answer) ??
                    service
                        .isTaken({ ...question, context: this.options.context() })
                        .then((taken) => {
                            this.taken.set(answer, taken === true);
                            if (taken === true) this.options.onAnswer();
                        })
                        .catch(() => undefined)
                        .finally(() => this.asked.delete(answer));
                this.asked.set(answer, asked);
                return asked;
            });
        await Promise.all(waiting);
    }
}
