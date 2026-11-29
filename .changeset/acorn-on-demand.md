---
"@streamline-pulse/formkrafter-core": minor
"@streamline-pulse/formkrafter-wc": minor
"@streamline-pulse/formkrafter-react-native": minor
---

The JavaScript sandbox's parser (acorn) now loads on demand: the core's eager bundle drops from about 104 KB to 71 KB gzipped, the web components' from 108 KB to 75 KB, and forms without JavaScript never download it. `fk-form-render` waits for it before the first render of a spec with JavaScript rules, code effects, custom validators or JS options, so evaluation stays synchronous and rules never flash in a wrong state; the rules editor waits for it before checking code. Core exports `loadJsRuntime`, `prepareJsRuntime(spec)`, `isJsRuntimeReady`, `installJsRuntime`, `specUsesJavaScript` and `JsRuntimeNotReadyError`, `JsRunnerService` gains an optional `ready()`, and the new `@streamline-pulse/formkrafter-core/js-runtime` entry installs acorn eagerly. Node and Bun load it synchronously, so server-side `validateFormData` is unchanged; React Native installs it eagerly. Breaking for direct callers in a browser: `runSandboxed`, `evalBrickCode` and `validateJs` called before `await loadJsRuntime()` fail with `JsRuntimeNotReadyError` (and start the load) instead of running.
