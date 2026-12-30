---
'@streamline-pulse/formkrafter-core': patch
'@streamline-pulse/formkrafter-wc': patch
'@streamline-pulse/formkrafter-react': patch
'@streamline-pulse/formkrafter-vue': patch
'@streamline-pulse/formkrafter-react-native': patch
---

The buttons of `radio`, `yes-no` and `rating` keep one answer per field wherever they stand: rows of a grid, a grid
within a grid, two grids, two forms of one page. Rows shared a group name, so choosing in one emptied the others on
screen. The `name` of these inputs is no longer the key of the field. A brick of your own finds the same guarantee in `props.fieldId`.
