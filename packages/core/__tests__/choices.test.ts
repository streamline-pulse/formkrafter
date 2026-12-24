import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { ChoiceKeeper, parseOptionsRef, resolveOptionsRef, writeOptionsRef } from "../lib/utils/choices.js";
import { iterateSchemaBricks } from "../lib/utils/brick-spec.js";
import type { BrickSpec } from "../lib/utils/brick-spec.js";
import { services } from "../lib/services/index.js";

const select = (key: string, configs: Record<string, unknown>, id = "select"): BrickSpec =>
    ({ type: "input", id, name: key, dataType: id === "select" ? "string" : "array", configs: { key, ...configs } }) as BrickSpec;

const spec = {
    type: "panel",
    id: "column",
    name: "Form",
    children: [
        select("country", { optionsSource: "catalog", optionsRef: "country" }),
        select("region", { optionsSource: "catalog", optionsRef: "region?country={country}" }),
        select("town", { optionsSource: "catalog", optionsRef: "town?region={region}" }),
        select("forms", { optionsSource: "catalog", optionsRef: "legal_form?country={country}" }, "multi-select"),
        select("size", { optionsSource: "js", optionsCode: "return dataMap.country === 'GH' ? ['L'] : ['S', 'L'];" }),
    ],
} as BrickSpec;

const LISTS: Record<string, unknown[]> = {
    "region?country=TG": ["maritime", "kara"],
    "region?country=GH": ["ashanti"],
    "region?country=": [],
    "town?region=maritime": ["lome"],
    "town?region=ashanti": ["kumasi"],
    "town?region=": [],
    "legal_form?country=TG": ["sarl", "association"],
    "legal_form?country=GH": ["association", { value: "sarl", label: "SARL", retired: true }],
    "legal_form?country=": ["association"],
};

const former = services.optionSourceService;
let offline = false;
let asked: string[] = [];

beforeEach(() => {
    offline = false;
    asked = [];
    services.optionSourceService = {
        fetchOptions: async (ref: string) => {
            asked.push(ref);
            if (offline || !LISTS[ref]) throw new Error("unreachable");
            return LISTS[ref];
        },
    };
});
afterEach(() => {
    services.optionSourceService = former;
});

const form = (data: Record<string, unknown>) => {
    const held = { data };
    const keeper: ChoiceKeeper = new ChoiceKeeper({
        bricks: () => iterateSchemaBricks(spec),
        scope: () => held.data,
        write: (patch) => change(patch),
    });
    const change = (patch: Record<string, unknown>) => {
        const before = held.data;
        held.data = { ...before, ...patch };
        keeper.changed(before, held.data);
    };
    return { held, keeper, change };
};
const kept = (data: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined));

describe("a choice whose parent changed", () => {
    test("goes, with those that followed it, and one still offered stays", async () => {
        const { held, keeper, change } = form({ country: "TG", region: "maritime", town: "lome", forms: ["sarl", "association"], size: "S" });
        change({ country: "GH" });
        await keeper.settle();
        expect(kept(held.data)).toEqual({ country: "GH", forms: ["association"] });
    });

    test("goes when the parent is emptied", async () => {
        const { held, keeper, change } = form({ country: "TG", region: "maritime", town: "lome" });
        change({ country: undefined });
        await keeper.settle();
        expect(kept(held.data)).toEqual({});
    });

    test("stays while its list cannot be read, and is looked at again afterwards", async () => {
        const { held, keeper, change } = form({ country: "TG", region: "maritime" });
        offline = true;
        change({ country: "GH" });
        await keeper.settle();
        expect(held.data.region).toBe("maritime");
        offline = false;
        await keeper.settle();
        expect(held.data.region).toBeUndefined();
    });

    test("stays when the parent comes back before the list is read", async () => {
        const { held, keeper, change } = form({ country: "TG", region: "maritime" });
        change({ country: "GH" });
        change({ country: "TG" });
        await keeper.settle();
        expect(held.data.region).toBe("maritime");
    });

    test("picked together with the parent stays when the new list has it", async () => {
        const { held, keeper, change } = form({ country: "TG", region: "maritime" });
        change({ country: "GH", region: "ashanti" });
        await keeper.settle();
        expect(held.data.region).toBe("ashanti");
    });
});

describe("a form opened with saved answers", () => {
    test("keeps a choice its list no longer has, whatever else changes", async () => {
        const { held, keeper, change } = form({ country: "GH", forms: ["sarl"], size: "XL" });
        change({ other: "x" });
        await keeper.settle();
        expect(held.data.forms).toEqual(["sarl"]);
        expect(held.data.size).toBe("XL");
        expect(asked).toEqual([]);
    });

    test("keeps what was loaded while a list was being read", async () => {
        const { held, keeper, change } = form({ country: "TG", region: "maritime" });
        change({ country: "GH" });
        const before = held.data;
        held.data = { country: "GH", region: "old-region" };
        keeper.loaded(before, held.data);
        await keeper.settle();
        expect(held.data.region).toBe("old-region");
    });
});

describe("optionsRef", () => {
    test("takes the answers as values of its query", () => {
        expect(resolveOptionsRef("town?region={region}&q={name}", { region: "Côte & Sud" })).toBe("town?region=C%C3%B4te%20%26%20Sud&q=");
        expect(resolveOptionsRef("{_api}/towns", { _api: "https://x.test/a" })).toBe("https://x.test/a/towns");
    });

    test("is read apart and written back", () => {
        const ref = "legal_form?country={country}&account_type=sole%20trader";
        const parts = parseOptionsRef(ref);
        expect(parts).toEqual({ catalog: "legal_form", filters: { country: { field: "country" }, account_type: { value: "sole trader" } } });
        expect(writeOptionsRef(parts)).toBe(ref);
        expect(writeOptionsRef({ catalog: "bank", filters: { country: { value: "" } } })).toBe("bank");
        expect(parseOptionsRef("country")).toEqual({ catalog: "country", filters: {} });
    });
});
