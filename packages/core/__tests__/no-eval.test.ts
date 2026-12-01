import { afterAll, beforeAll, expect, test } from "bun:test";
import { validateFormData } from "../lib/validators/validator.js";

// A page whose Content Security Policy forbids 'unsafe-eval' refuses both.
const realEval = globalThis.eval;
const RealFunction = globalThis.Function;

beforeAll(() => {
  globalThis.eval = () => {
    throw new EvalError("eval refused by the policy");
  };
  globalThis.Function = new Proxy(RealFunction, {
    apply: () => {
      throw new EvalError("Function refused by the policy");
    },
    construct: () => {
      throw new EvalError("Function refused by the policy");
    },
  });
});

afterAll(() => {
  globalThis.eval = realEval;
  globalThis.Function = RealFunction;
});

test("validation compiles and runs without evaluating code", () => {
  const spec = {
    type: "panel" as const,
    id: "column",
    name: "Form",
    children: [
      {
        type: "input" as const,
        id: "text",
        name: "Name",
        dataType: "string" as const,
        configs: { key: "name" },
        validations: [{ validator: "required" as const }, { validator: "minLength" as const, value: 2 }, { validator: "pattern" as const, value: "^[A-Z]" }],
      },
      {
        type: "input" as const,
        id: "email",
        name: "Email",
        dataType: "string" as const,
        configs: { key: "email" },
        validations: [{ validator: "email" as const }],
      },
      { type: "input" as const, id: "number", name: "Age", dataType: "integer" as const, configs: { key: "age" }, validations: [{ validator: "min" as const, value: 0 }] },
    ],
  };
  expect(validateFormData(spec, { name: "Ada", email: "ada@example.org", age: 36 }, "en")).toEqual({ valid: true, errors: {} });
  const refused = validateFormData(spec, { name: "a", email: "nope", age: -1 }, "en");
  expect(refused.valid).toBe(false);
  expect(Object.keys(refused.errors).sort()).toEqual(["age", "email", "name"]);
  expect(validateFormData(spec, {}, "en").errors.name).toBeTruthy();
});
