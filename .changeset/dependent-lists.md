---
"@streamline-pulse/formkrafter-core": minor
"@streamline-pulse/formkrafter-wc": minor
"@streamline-pulse/formkrafter-react": minor
"@streamline-pulse/formkrafter-vue": minor
"@streamline-pulse/formkrafter-react-native": minor
---

Dependent lists, and the OHADA company number of 2019.

- A choice its list no longer has is removed when the answer the list follows changes, in the form and in the rows of a grid. Saved answers are never touched when a form is opened, and a list that cannot be read changes nothing.
- The builder sets the filter of a catalog list by choosing a field or a value; the written `optionsRef` is still there. `contextFields` names the answers the host gives beside the fields.
- An option with `retired: true` is no longer offered, and still shows its label in the answers that have it.
- An answer goes into an `optionsRef` query encoded. React Native fills in the ref too, and shows the label of a saved choice before the list is opened.
- `ohada-rccm` accepts the 2019 nomenclature (`TG-LFW-01-2014-G10-00020`) as well as the older one, whatever spaces and dashes are typed.
- New in the core: `ChoiceKeeper`, `parseOptionsRef`, `resolveOptionsRef`, `writeOptionsRef`.
