---
"@streamline-pulse/formkrafter-core": minor
"@streamline-pulse/formkrafter-wc": minor
"@streamline-pulse/formkrafter-react": minor
"@streamline-pulse/formkrafter-vue": minor
"@streamline-pulse/formkrafter-react-native": minor
---

More checks, set in the builder and applied again by the server: `step`, `decimals`, `minWords`, `maxWords`, `inOptions`,
`fileTypes`, `maxFileSize`, and the number of rows of a data grid. A file that would be refused is no longer uploaded.
`unique` asks the host through `services.uniquenessService`, and `collectUniqueChecks` gives the server what to look up.

`{label}` in a message is the name of the field (`configs.errorLabel`, or its label). `configs.validateOn` shows the errors
while typing, when the field is left or once the form is submitted. `configs.trim` and `configs.textCase` tidy a text, and
`configs.thousands` sets the thousands of a number apart.

A `stepper` now checks each step before the next one opens; `"validateSteps": false` keeps the former behaviour.
