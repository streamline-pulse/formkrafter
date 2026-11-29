import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  evalBrickCode,
  getAffectedProperties,
  prepareJsRuntime,
  specUsesJavaScript,
} from "../lib/brick/utils";
import {
  JsRuntimeNotReadyError,
  isJsRuntimeReady,
  loadJsRuntime,
} from "../lib/services/js_runtime";
import { services } from "../lib/services/index";
import type { BrickSpec } from "../lib/utils/brick-spec";
import type { Rule } from "../lib/rules/rule";

type Store = { parse?: unknown; loading?: unknown; syncTried?: boolean };
const store = (globalThis as unknown as Record<symbol, Store>)[
  Symbol.for("formkrafter.core.jsRuntime")
];

const hideWhenJs: Rule = {
  name: "hide",
  type: "javaScript",
  code: "return dataMap.qty > 1;",
  effects: [{ property: { target: "hidden", type: "boolean" }, boolean: true }],
};

const form = (child: Partial<BrickSpec>): BrickSpec => ({
  type: "panel",
  id: "root",
  name: "root",
  children: [{ type: "input", id: "a", name: "a", configs: { key: "a" }, ...child } as BrickSpec],
});

describe("specUsesJavaScript", () => {
  test("finds JavaScript rules, code effects, custom validators and JS options", () => {
    expect(specUsesJavaScript(form({ rules: [hideWhenJs] }))).toBe(true);
    expect(
      specUsesJavaScript(
        form({
          rules: [
            {
              name: "v",
              type: "jsonLogic",
              logic: true,
              effects: [{ property: { target: "value", type: "code" }, code: "return 1;" }],
            },
          ],
        })
      )
    ).toBe(true);
    expect(
      specUsesJavaScript(
        form({ validations: [{ validator: "custom", customValidator: "return true;" }] })
      )
    ).toBe(true);
    expect(
      specUsesJavaScript(form({ configs: { key: "a", optionsSource: "js", optionsCode: "return [];" } }))
    ).toBe(true);
  });

  test("ignores JSON Logic, empty code and other option sources", () => {
    expect(specUsesJavaScript(undefined)).toBe(false);
    expect(
      specUsesJavaScript(
        form({
          rules: [{ name: "l", type: "jsonLogic", logic: { "==": [1, 1] } }, { name: "e", type: "javaScript", code: "" }],
          configs: { key: "a", optionsSource: "remote", optionsCode: "return [];" },
        })
      )
    ).toBe(false);
    expect(prepareJsRuntime(form({}))).toBeUndefined();
  });
});

describe("on-demand acorn", () => {
  let saved: Store;

  beforeEach(() => {
    saved = { ...store };
    // A browser: no synchronous fallback, nothing loaded yet.
    delete store.parse;
    delete store.loading;
    store.syncTried = true;
  });

  afterEach(() => {
    Object.assign(store, saved);
  });

  test("evaluation reports not-ready, then runs once prepared", async () => {
    expect(isJsRuntimeReady()).toBe(false);
    expect(evalBrickCode("return 1;")).toBeInstanceOf(JsRuntimeNotReadyError);
    // A rule that cannot run yet does not apply its effect.
    expect(getAffectedProperties([hideWhenJs], { qty: 2 }).hidden).toBeUndefined();

    const pending = prepareJsRuntime(form({ rules: [hideWhenJs] }));
    expect(pending).toBeInstanceOf(Promise);
    await pending;

    expect(isJsRuntimeReady()).toBe(true);
    expect(evalBrickCode("return dataMap.qty * 2;", { qty: 21 })).toBe(42);
    expect(getAffectedProperties([hideWhenJs], { qty: 2 }).hidden).toBe(true);
    expect(prepareJsRuntime(form({ rules: [hideWhenJs] }))).toBeUndefined();
  });

  test("validateJs reports not-ready instead of passing", async () => {
    const result = services.jsRunnerService.validateJs("return 1;");
    expect(result.valid).toBe(false);
    expect(result.error).toBeInstanceOf(JsRuntimeNotReadyError);

    await loadJsRuntime();
    expect(services.jsRunnerService.validateJs("return 1;").valid).toBe(true);
    expect(services.jsRunnerService.validateJs("return (;").valid).toBe(false);
  });

  test("a failed evaluation starts the load on its own", async () => {
    evalBrickCode("return 1;");
    expect(store.loading).toBeInstanceOf(Promise);
    await store.loading;
    expect(evalBrickCode("return 2;")).toBe(2);
  });

  test("Node and Bun install acorn synchronously, for server-side validation", () => {
    store.syncTried = false;
    expect(evalBrickCode("return 3;")).toBe(3);
    expect(store.loading).toBeUndefined();
  });
});
