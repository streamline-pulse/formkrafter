import type { parse } from "acorn";

type Parse = typeof parse;

interface Store {
  parse?: Parse;
  loading?: Promise<void>;
}

// One parser for the page, however many copies of the core its bundles hold.
const KEY = Symbol.for("formkrafter.core.jsRuntime");
const globalStore = globalThis as unknown as Record<symbol, Store | undefined>;
const store: Store = (globalStore[KEY] ??= {});

/**
 * Thrown in a browser by code that needs JavaScript before its parser is loaded. `caller` is the function that
 * checks or reads a form and was called too early.
 */
export class JsRuntimeNotReadyError extends Error {
  constructor(caller?: string) {
    super(
      caller
        ? `${caller}: this form contains JavaScript, and a browser downloads what reads it on demand. Await prepareJsRuntime(spec) before the call.`
        : "The JavaScript parser is not loaded yet: await loadJsRuntime() first."
    );
    this.name = "JsRuntimeNotReadyError";
  }
}

export const installJsRuntime = (parser: Parse): void => {
  store.parse = parser;
};

export const isJsRuntimeReady = (): boolean => store.parse !== undefined;

/**
 * Loads the parser the sandbox reads JavaScript with. Only the browser build waits for it: a
 * server and React Native have it from the start. Forms load it by themselves when they need it.
 */
export const loadJsRuntime = (): Promise<void> => {
  if (store.parse) return Promise.resolve();
  store.loading ??= import("acorn").then(
    (acorn) => installJsRuntime(acorn.parse),
    (error: unknown) => {
      // The next call asks for it again: the network may be back.
      store.loading = undefined;
      throw error;
    }
  );
  return store.loading;
};

export const jsParser = (): Parse => {
  if (!store.parse) throw new JsRuntimeNotReadyError();
  return store.parse;
};
