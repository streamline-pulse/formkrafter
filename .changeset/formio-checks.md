---
"@streamline-pulse/formkrafter-core": minor
---

`convertFormioForm` takes over the limits of dates (`minDate`, `maxDate`, disabled days, `defaultDate`), the number of choices
and rows, `decimalLimit`, `delimiter`, `case`, `filePattern`, `fileMaxSize`, `unique`, `onlyAvailableItems`, `errorLabel`,
`errors` and `validateOn`. A `pattern` is read from the first character to the last, as Form.io does, and the `minLength` of a
data grid counts its rows.

`validate.custom` is translated into declarative checks when they say the same thing, so the Rust and Python validators accept
the form. What is not taken over gives a warning with the key of the field.
