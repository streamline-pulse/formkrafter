---
'@streamline-pulse/formkrafter-core': minor
'@streamline-pulse/formkrafter-wc': minor
'@streamline-pulse/formkrafter-react': minor
'@streamline-pulse/formkrafter-vue': minor
'@streamline-pulse/formkrafter-react-native': minor
---

Browsers download the JavaScript parser (acorn, about 35 KB gzipped) only for a form that contains JavaScript: a rule, an
effect, a custom check or a computed list. The renderers wait for it before they show such a form. Servers, workers and
React Native have it from the start, as before, and the sandbox runs the same code under the same limits.

In a browser, code that checks answers without a renderer awaits `prepareJsRuntime(spec)` first. Forgotten,
`validateFormData`, `validateBrickSpecData`, `prepareFormData` and `collectUniqueChecks` throw `JsRuntimeNotReadyError`
for a form with JavaScript, naming the call and what to await; so does `convertFormioForm` for a form with a custom
check: await `loadJsRuntime()`.
