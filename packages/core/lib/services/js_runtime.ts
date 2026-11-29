import type { Options, Program } from "acorn";

/**
 * The JavaScript parser behind the sandbox, loaded on demand.
 *
 * acorn is a third of the core bundle and only forms with JavaScript rules,
 * custom validators or `optionsSource: "js"` need it, so the core reaches it
 * through a dynamic import. Evaluation stays synchronous: renderers call
 * `prepareJsRuntime(spec)` before their first render, and environments that
 * bundle everything anyway (React Native, servers) install acorn eagerly with
 * `installJsRuntime` or the `@streamline-pulse/formkrafter-core/js-runtime`
 * entry.
 */
export type JsParse = (input: string, options: Options) => Program;

export class JsRuntimeNotReadyError extends Error {
  constructor() {
    super(
      "The JavaScript runtime is still loading: await loadJsRuntime() first, " +
        'or import "@streamline-pulse/formkrafter-core/js-runtime".'
    );
    this.name = "JsRuntimeNotReadyError";
  }
}

interface Store {
  parse?: JsParse;
  loading?: Promise<void>;
  syncTried?: boolean;
}

// One parser per page, even when several copies of the core are bundled.
const STORE_KEY = Symbol.for("formkrafter.core.jsRuntime");
const globalStore = globalThis as unknown as Record<symbol, Store | undefined>;
const store: Store = (globalStore[STORE_KEY] ??= {});

export const installJsRuntime = (acorn: { parse: JsParse }): void => {
  store.parse = acorn.parse;
};

export const isJsRuntimeReady = (): boolean => store.parse !== undefined;

export const loadJsRuntime = (): Promise<void> => {
  if (store.parse) return Promise.resolve();

  store.loading ??= import("acorn").then(
    (acorn) => installJsRuntime(acorn),
    (error: unknown) => {
      store.loading = undefined;
      throw error;
    }
  );

  return store.loading;
};

type Require = ((id: string) => unknown) & { resolve(id: string): string };
type NodeProcess = {
  cwd?: () => string;
  getBuiltinModule?: (id: string) => { createRequire?: (from: string) => Require } | undefined;
};

/**
 * Servers validate submissions synchronously and cannot wait for an import.
 * Node and Bun can load acorn synchronously, resolved next to the core the
 * app depends on; browsers and React Native skip this (no getBuiltinModule).
 */
const installSync = (): void => {
  if (store.syncTried) return;
  store.syncTried = true;

  const proc = (globalThis as { process?: NodeProcess }).process;
  const createRequire = proc?.getBuiltinModule?.("node:module")?.createRequire;
  if (!createRequire || !proc?.cwd) return;

  try {
    const fromApp = createRequire(`${proc.cwd()}/`);
    let from = fromApp;
    try {
      from = createRequire(fromApp.resolve("@streamline-pulse/formkrafter-core/package.json"));
    } catch {
      // The app does not resolve the core by name (workspace, bundled): try acorn directly.
    }
    installJsRuntime(from("acorn") as { parse: JsParse });
  } catch {
    // acorn is not resolvable from here: fall back to the asynchronous load.
  }
};

/** The parser, or a JsRuntimeNotReadyError once the load has been started. */
export const requireJsParse = (): JsParse => {
  if (!store.parse) installSync();
  if (store.parse) return store.parse;

  void loadJsRuntime().catch(() => undefined);
  throw new JsRuntimeNotReadyError();
};
