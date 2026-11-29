import type { Options } from "acorn";
import {
  acornReady,
  parseForValidation,
  type JsRunnerService,
  type JsValidationResult,
} from "./js_runner_service.js";

export class UnsafeEvalJsRunnerService implements JsRunnerService {
  validateJs(js: string, options?: Options): JsValidationResult {
    return parseForValidation(js, options);
  }

  eval(js: string, scope: Record<string, unknown> = {}): unknown {
    const prelude = Object.entries(scope)
      .map(([name, value]) => `const ${name} = ${JSON.stringify(value)};`)
      .join("\n");
    const fn = `(() => {${prelude}\n${js}})();`;

    const validation = this.validateJs(fn, { ecmaVersion: "latest" });
    if (!validation.valid) throw validation.error;

    return eval(fn);
  }

  ready(): Promise<void> | undefined {
    return acornReady();
  }
}
