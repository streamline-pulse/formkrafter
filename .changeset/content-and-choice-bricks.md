---
'@streamline-pulse/formkrafter-core': minor
'@streamline-pulse/formkrafter-wc': minor
'@streamline-pulse/formkrafter-react': minor
'@streamline-pulse/formkrafter-vue': minor
'@streamline-pulse/formkrafter-react-native': minor
---

Bricks to explain a form, and bricks to choose.

- A Content category: `heading` (h1 to h4, with a subtitle), `alert` (information, warning, success, danger), `image`
  (safe addresses only, an alternative text or marked as decorative, a caption) and `divider`.
- `content` takes a small part of Markdown with `format: 'markdown'`: bold, italic, code, links and lists. A form written
  before keeps what it shows: plain text without `format`, cleaned HTML with `format: 'html'`.
- `rating` (stars), `yes-no`, `consent` (a text to accept) and `country` (an ISO code, chosen by its name in the language
  of the form).
- `countryPicker` on `phone`: the country beside the number, stored together as `+2290197123456`. A phone without it is
  the free text it was; the ones added from the palette have it.
- A list with a search box finds « Bénin » when « benin » is typed, and keys pressed in a row (an arrow, Enter, Tab) no
  longer lose the focus while it closes.
- `lintSpec` reports `image-without-text`, and lets an image sit in a row.

What an app may notice:

- a required `consent` must be `true`. An app that had registered its own brick under this id accepted `false`;
- an app that had its own `country` brick must store ISO codes, and its own `rating` brick is checked from 1 to
  `configs.stars` when that is set. A brick the app registers still replaces the drawing of the default one.
