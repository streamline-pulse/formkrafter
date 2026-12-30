import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { evalBrickCode, prepareJsRuntime, specUsesJavaScript } from "../lib/brick/utils";
import { convertFormioForm } from "../lib/compat/formio";
import { services } from "../lib/services/index";
import { JsRuntimeNotReadyError, isJsRuntimeReady, loadJsRuntime } from "../lib/services/js-runtime";
import { runSandboxed } from "../lib/services/sandbox-interpreter";
import type { BrickSpec } from "../lib/utils/brick-spec";
import { validateFormData } from "../lib/validators/validator";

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

  test("answers are refused, never accepted unchecked", async () => {
    const early = validateFormData(custom(), { a: 1 });
    expect(early.valid).toBe(false);
    expect(Object.keys(early.errors)).toEqual(["$schema"]);
    expect(early.warnings?.[0]).toContain("loadJsRuntime");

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
