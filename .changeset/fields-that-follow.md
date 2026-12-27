---
"@streamline-pulse/formkrafter-core": minor
"@streamline-pulse/formkrafter-wc": minor
"@streamline-pulse/formkrafter-react": minor
"@streamline-pulse/formkrafter-vue": minor
"@streamline-pulse/formkrafter-react-native": minor
---

Fields that follow the others, the same way in the browser, on the phone and on the server. A rule's `required` effect is now
enforced everywhere, `check` compares an answer with the others through JSON Logic, and a field can carry several patterns.
`configs.calculate` computes a value, which the person may overwrite when it says so, and `configs.clearWhenHidden` empties
what a rule hides. A date can start at today or some days away (`{ base: "today", days: 1 }`).

The builder sets all of it, with calculations and comparisons written as formulas (`quantity * price`), and its rules editor
speaks the language of the builder. On the server, `prepareFormData` makes the calculations again before `validateFormData`.
A rule that requires a field through JavaScript is refused by the Rust and Python validators.
