import type { Options } from "acorn";
import { isJsRuntimeReady, loadJsRuntime, requireJsParse } from "./js_runtime.js";
import { runSandboxed } from "./sandbox_interpreter.js";

export interface JsValidationResult {
  valid: boolean;
  error?: Error;
}

export interface JsRunnerService {
  eval(js: string, scope?: Record<string, unknown>): unknown;
  validateJs(js: string, options?: Options): JsValidationResult;
  /**
   * Resolves once `eval` and `validateJs` can run; `undefined` when they
   * already can. Runners without asynchronous setup can leave it out.
   */
  ready?(): Promise<void> | undefined;
}

export const parseForValidation = (
  js: string,
  options: Options = { ecmaVersion: "latest", allowReturnOutsideFunction: true }
): JsValidationResult => {
  try {
    requireJsParse()(js, options);
    return { valid: true };
  } catch (error) {
    return {
      valid: false,
      error: error instanceof Error ? error : new Error(String(error)),
    };
  }
};

export const acornReady = (): Promise<void> | undefined =>
  isJsRuntimeReady() ? undefined : loadJsRuntime();

export class SandboxJsRunnerService implements JsRunnerService {
  validateJs(js: string, options?: Options): JsValidationResult {
    return parseForValidation(js, options);
  }

  eval(js: string, scope: Record<string, unknown> = {}): unknown {
    return runSandboxed(js, scope);
  }

  ready(): Promise<void> | undefined {
    return acornReady();
  }
}
