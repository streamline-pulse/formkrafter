import { evalBrickCode } from "../brick/utils.js";
import { services } from "../services/index.js";
import type { BrickSpec } from "./brick-spec.js";
import { normalizeOptions } from "./options.js";
import type { SelectOption } from "./options.js";
import { interpolateTemplate, parseHeaderLines, resolvePath } from "./remote.js";

type Scope = Record<string, unknown>;

/**
 * The catalog an `optionsRef` names once the answers it follows are filled in:
 * `towns?region={region}` with `region: "maritime"` is `towns?region=maritime`. An answer goes
 * in as one value of the query, whatever it holds; one not given yet leaves it empty.
 */
export function resolveOptionsRef(template: string, dataMap?: Scope): string {
    const query = template.indexOf("?");
    if (query < 0) return interpolateTemplate(template, dataMap);
    return (
        interpolateTemplate(template.slice(0, query), dataMap) +
        template.slice(query).replace(/\{([\w.]+)\}/g, (_, token: string) => {
            const value = dataMap && resolvePath(dataMap, token);
            return value === undefined || value === null ? "" : encodeURIComponent(String(value));
        })
    );
}

/** One filter of an `optionsRef`: it follows a field of the form, or is always the same. */
export type OptionsFilter = { field: string } | { value: string };

export interface OptionsRefParts {
    catalog: string;
    filters: Record<string, OptionsFilter>;
}

const decoded = (text: string): string => {
    try {
        return decodeURIComponent(text.replace(/\+/g, " "));
    } catch {
        return text;
    }
};

/** What an `optionsRef` says, read apart: the catalog and what each of its filters follows. */
export function parseOptionsRef(ref: string): OptionsRefParts {
    const query = ref.indexOf("?");
    const filters: Record<string, OptionsFilter> = {};
    if (query >= 0) {
        for (const pair of ref.slice(query + 1).split("&")) {
            if (!pair) continue;
            const at = pair.indexOf("=");
            const raw = at < 0 ? "" : pair.slice(at + 1);
            const field = /^\{([\w.]+)\}$/.exec(raw);
            filters[decoded(at < 0 ? pair : pair.slice(0, at))] = field
                ? { field: field[1] }
                : { value: decoded(raw) };
        }
    }
    return { catalog: query < 0 ? ref : ref.slice(0, query), filters };
}

/** The `optionsRef` of these parts; a filter without a field nor a value is left out. */
export function writeOptionsRef({ catalog, filters }: OptionsRefParts): string {
    const query = Object.entries(filters)
        .filter(([, filter]) => ("field" in filter ? filter.field : filter.value) !== "")
        .map(
            ([name, filter]) =>
                `${encodeURIComponent(name)}=${"field" in filter ? `{${filter.field}}` : encodeURIComponent(filter.value)}`
        );
    return query.length ? `${catalog}?${query.join("&")}` : catalog;
}

/** A list of choices that depends on the other answers, as they are now. */
interface ChoiceList {
    /** Says whether two lists are the same without reading them. */
    signature: string;
    /** Rejects when the list could not be read: nobody knows then what is in it. */
    read(): Promise<SelectOption[]>;
}

/** The list of a select or multi-select, when it can depend on other answers. */
function choiceListOf(brick: BrickSpec, scope: Scope): ChoiceList | undefined {
    const configs = brick.configs ?? {};
    const text = (name: string) => {
        const value = configs[name];
        return typeof value === "string" && value !== "" ? value : undefined;
    };
    const options = (raw: unknown) => normalizeOptions(raw, text("labelKey"), text("valueKey"));

    switch (configs.optionsSource) {
        case "catalog": {
            const template = text("optionsRef");
            if (!template) return undefined;
            const ref = resolveOptionsRef(template, scope);
            return {
                signature: ref,
                read: async () => options(await services.optionSourceService.fetchOptions(ref)),
            };
        }
        case "remote": {
            const template = text("optionsUrl");
            // A server that searches gives a part of its list only: a value missing there may exist.
            if (!template || text("searchParam")) return undefined;
            const url = interpolateTemplate(template, scope);
            const headers = parseHeaderLines(configs.optionsHeaders, scope);
            const path = text("optionsPath");
            return {
                signature: `${url}|${JSON.stringify(headers ?? {})}`,
                read: async () =>
                    options(
                        await services.dataSourceService.fetchOptions(url, {
                            ...(headers && { headers }),
                            ...(path && { path }),
                        })
                    ),
            };
        }
        case "dataMap": {
            const path = text("optionsPath");
            if (!path || scope[path] === undefined) return undefined;
            const list = options(scope[path]);
            return { signature: JSON.stringify(list), read: async () => list };
        }
        case "js": {
            const code = text("optionsCode");
            if (!code) return undefined;
            const result = evalBrickCode(code, scope);
            if (result instanceof Error) return undefined;
            const list = options(result);
            return { signature: JSON.stringify(list), read: async () => list };
        }
        default:
            return undefined;
    }
}

const isEmpty = (value: unknown) =>
    value === undefined || value === null || value === "" || (Array.isArray(value) && value.length === 0);

export interface ChoiceKeeperForm {
    /** The bricks whose choices are kept right: those of the form, or of one row. */
    bricks(): Iterable<BrickSpec>;
    /** The answers as they are now, context included; `undefined` for a row that is gone. */
    scope(row: string): Scope | undefined;
    /** Writes answers a list no longer offers: `undefined`, or the choices still valid. */
    write(patch: Scope, row: string): void;
}

/**
 * Takes away a choice that became wrong because an answer its list follows changed: the town once
 * the region is another, the legal form once the country is.
 *
 * Only a change somebody makes starts it. A form opened with saved answers keeps every one of
 * them, even one its list no longer offers, and a list that could not be read (offline, an error)
 * takes nothing away: it is read again at the next change and before the form is sent.
 */
export class ChoiceKeeper {
    private pending = new Map<string, Set<string>>();
    private running = new Map<string, Promise<void>>();

    constructor(private readonly form: ChoiceKeeperForm) {}

    /** Somebody changed the answers from `before` to `after`. */
    changed(before: Scope, after: Scope, row = ""): void {
        let found = false;
        for (const brick of this.form.bricks()) {
            const key = brick.configs?.key;
            if (brick.type !== "input" || !key || !("optionsSource" in (brick.configs ?? {}))) continue;
            if (isEmpty(after[key])) {
                this.pending.get(row)?.delete(key);
                continue;
            }
            const list = choiceListOf(brick, after);
            if (!list || list.signature === choiceListOf(brick, before)?.signature) continue;
            if (!this.pending.has(row)) this.pending.set(row, new Set());
            this.pending.get(row)!.add(key);
            found = true;
        }
        if (found || this.pending.size) void this.settle();
    }

    /** Other answers were loaded in place of `before`: those are kept as they come. */
    loaded(before: Scope, after: Scope): void {
        const keys = this.pending.get("");
        for (const key of keys ?? []) if (before[key] !== after[key]) keys!.delete(key);
    }

    /** Reads the lists that changed and takes away what they no longer offer. */
    async settle(): Promise<void> {
        // Taking a choice away may change the list of another one, hence the rounds.
        for (let round = 0; round < 10; round++) {
            const asked = [...this.pending].flatMap(([row, keys]) => [...keys].map((key) => this.check(key, row)));
            if (!asked.length) return;
            const waiting = this.count();
            await Promise.all(asked);
            if (this.count() >= waiting) return;
        }
    }

    private count(): number {
        let count = 0;
        for (const keys of this.pending.values()) count += keys.size;
        return count;
    }

    private brick(key: string): BrickSpec | undefined {
        for (const brick of this.form.bricks()) {
            if (brick.type === "input" && brick.configs?.key === key) return brick;
        }
        return undefined;
    }

    private check(key: string, row: string): Promise<void> {
        const scope = this.form.scope(row);
        const brick = this.brick(key);
        const list = scope && brick && choiceListOf(brick, scope);
        if (!list) {
            this.done(key, row);
            return Promise.resolve();
        }
        const id = JSON.stringify([row, key, list.signature]);
        let running = this.running.get(id);
        if (!running) {
            running = list
                .read()
                .then((options) => this.compare(brick, key, row, list.signature, options))
                // Unread: the choice stays, and its list is asked for again later.
                .catch(() => undefined)
                .finally(() => this.running.delete(id));
            this.running.set(id, running);
        }
        return running;
    }

    private compare(brick: BrickSpec, key: string, row: string, signature: string, options: SelectOption[]): void {
        if (!this.pending.get(row)?.has(key)) return;
        const scope = this.form.scope(row);
        // The answers moved on while the list was read: its successor is on its way.
        if (scope && choiceListOf(brick, scope)?.signature !== signature) return;
        this.done(key, row);
        if (!scope) return;
        const offered = new Set(options.filter((option) => !option.retired).map((option) => option.value));
        const held = scope[key];
        if (Array.isArray(held)) {
            const left = held.filter((value) => offered.has(String(value)));
            if (left.length < held.length) this.form.write({ [key]: left.length ? left : undefined }, row);
        } else if (!isEmpty(held) && !offered.has(String(held))) {
            this.form.write({ [key]: undefined }, row);
        }
    }

    private done(key: string, row: string): void {
        const keys = this.pending.get(row);
        keys?.delete(key);
        if (keys && !keys.size) this.pending.delete(row);
    }
}
