import type { Options } from "acorn";
import { isJsRuntimeReady, jsParser } from "./js-runtime.js";
import { runSandboxed } from "./sandbox-interpreter.js";

export interface JsValidationResult {
  valid: boolean;
  error?: Error;
}

export interface JsRunnerService {
  eval(js: string, scope?: Record<string, unknown>): unknown;
  validateJs(js: string, options?: Options): JsValidationResult;
  /** False while the service cannot run code yet; one that always can leaves it out. */
  isReady?(): boolean;
}

export class SandboxJsRunnerService implements JsRunnerService {
  isReady = isJsRuntimeReady;

  validateJs(
    js: string,
    options: Options = { ecmaVersion: "latest", allowReturnOutsideFunction: true }
  ): JsValidationResult {
    try {
      jsParser()(js, options);
      return { valid: true };
    } catch (error) {
      return {
        valid: false,
        error: error instanceof Error ? error : new Error(String(error)),
      };
    }
  }

  eval(js: string, scope: Record<string, unknown> = {}): unknown {
    return runSandboxed(js, scope);
  }
}
