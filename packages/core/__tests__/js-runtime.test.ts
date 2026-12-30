import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { evalBrickCode, prepareJsRuntime, specUsesJavaScript } from "../lib/brick/utils";
import { convertFormioForm } from "../lib/compat/formio";
import { services } from "../lib/services/index";
import { JsRuntimeNotReadyError, isJsRuntimeReady, loadJsRuntime } from "../lib/services/js-runtime";
import { runSandboxed } from "../lib/services/sandbox-interpreter";
import type { BrickSpec } from "../lib/utils/brick-spec";
import { partIsValid } from "../lib/utils/checked-when";
import { prepareFormData } from "../lib/utils/prepare";
import { collectUniqueChecks } from "../lib/utils/unique";
import { validateBrickSpecData, validateBrickSpecDataDetailed, validateFormData } from "../lib/validators/validator";

const store = (globalThis as unknown as Record<symbol, { parse?: unknown; loading?: unknown }>)[Symbol.for("formkrafter.core.jsRuntime")];

const form = (child: object): BrickSpec =>
  ({ type: "panel", id: "column", name: "Form", children: [{ type: "input", dataType: "number", id: "number", name: "a", configs: { key: "a" }, ...child }] }) as BrickSpec;

const custom = () => form({ validations: [{ validator: "custom", customValidator: "return value > 1 || 'Too low';" }] });

describe("a form that uses JavaScript", () => {
  const effect = { property: { target: "value", type: "code" }, code: "return 1;" };

  test("has it in a rule, an effect, a check or a list, in a table too", () => {
    const uses = [
      { rules: [{ name: "r", type: "javaScript", code: "return true;" }] },
      { rules: [{ name: "r", type: "jsonLogic", logic: true, effects: [effect] }] },
      { validations: [{ validator: "custom", customValidator: "return true;" }] },
      { configs: { key: "a", optionsSource: "js", optionsCode: "return [];" } },
    ];
    for (const child of uses) {
      expect(specUsesJavaScript(form(child))).toBe(true);
      expect(specUsesJavaScript(form({ type: "collection", children: form(child).children }))).toBe(true);
    }
  });

  test("JsonLogic, empty code and other lists are none", () => {
    const child = {
      rules: [{ name: "l", type: "jsonLogic", logic: { "==": [1, 1] } }, { name: "e", type: "javaScript", code: "" }],
      configs: { key: "a", optionsSource: "remote", optionsCode: "return [];" },
    };
    expect(specUsesJavaScript(form(child))).toBe(false);
  });
});

describe("in a browser, before the parser is loaded", () => {
  let saved: typeof store;

  beforeEach(() => {
    saved = { ...store };
    delete store.parse;
    delete store.loading;
  });
  afterEach(() => void Object.assign(store, saved));

  test("a forgotten prepareJsRuntime is told by name, never taken for refused answers", async () => {
    const spec = form({ validations: [{ validator: "custom", customValidator: "return true;" }, { validator: "unique" }], configs: { key: "a", clearWhenHidden: true } });
    const calls = {
      validateFormData: () => validateFormData(spec, { a: 1 }),
      validateBrickSpecDataDetailed: () => validateBrickSpecDataDetailed(spec, { a: 1 }),
      prepareFormData: () => prepareFormData(spec, { a: 1 }),
      collectUniqueChecks: () => collectUniqueChecks(spec, { a: 1 }),
    };
    for (const [name, call] of Object.entries(calls)) {
      expect(call).toThrow(JsRuntimeNotReadyError);
      expect(call).toThrow(`${name}: this form contains JavaScript`);
      expect(call).toThrow("Await prepareJsRuntime(spec) before the call.");
    }
    expect(() => validateBrickSpecData(spec, { a: 1 })).toThrow(JsRuntimeNotReadyError);
    expect(partIsValid(spec, ["a"], { dataMap: { a: 1 } })).toBe(false);

    await prepareJsRuntime(spec);
    for (const call of Object.values(calls)) expect(call).not.toThrow();
  });

  test("in a table too", () => {
    const table = form({ type: "collection", children: custom().children });
    expect(() => validateFormData(table, { a: [{ a: 1 }] })).toThrow(JsRuntimeNotReadyError);
  });

  test("once awaited, the answers are checked", async () => {
    await prepareJsRuntime(custom());
    expect(validateFormData(custom(), { a: 1 }).errors).toEqual({ a: "Too low" });
    expect(validateFormData(custom(), { a: 2 }).valid).toBe(true);
  });

  test("a form without JavaScript is checked at once and loads nothing", async () => {
    const plain = form({ validations: [{ validator: "min", value: 2 }] });
    expect(validateFormData(plain, { a: 2 }).valid).toBe(true);
    await prepareJsRuntime(plain);
    expect(isJsRuntimeReady()).toBe(false);
  });

  test("code says why it cannot run", async () => {
    expect(() => runSandboxed("return 1;")).toThrow(JsRuntimeNotReadyError);
    expect(evalBrickCode("return 1;")).toBeInstanceOf(JsRuntimeNotReadyError);
    expect(services.jsRunnerService.validateJs("return 1;").error).toBeInstanceOf(JsRuntimeNotReadyError);
    await loadJsRuntime();
    expect(runSandboxed("return 1;")).toBe(1);
  });

  test("a Form.io custom check is not given up as one without equivalent", async () => {
    const formio = { components: [{ type: "number", key: "a", input: true, validate: { custom: "valid = input > 3 ? true : 'No';" } }] };
    expect(() => convertFormioForm(formio as never)).toThrow(JsRuntimeNotReadyError);
    await loadJsRuntime();
    expect(convertFormioForm(formio as never).spec.children?.[0].validations?.length).toBeGreaterThan(0);
  });

  test("a runner of the host's own needs no parser", () => {
    const kept = services.jsRunnerService;
    services.jsRunnerService = { eval: () => true, validateJs: () => ({ valid: true }) };
    try {
      expect(validateFormData(custom(), { a: 1 }).valid).toBe(true);
    } finally {
      services.jsRunnerService = kept;
    }
  });
});
