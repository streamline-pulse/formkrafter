---
"@streamline-pulse/formkrafter-core": minor
"@streamline-pulse/formkrafter-wc": minor
"@streamline-pulse/formkrafter-react-native": minor
---

Content and phone: a new Content category with `heading` (h1–h4 with subtitle), `alert` (info, warning, success, danger notice), `image` (safe sources, alt text or decorative, caption) and `divider`; `content` now reads a limited, injection-safe Markdown (bold, italic, code, links, lists) while plain-text specs render as before. New inputs `rating` (stars), `yes-no` (boolean with custom labels), `consent` (Markdown terms, must be checked when required) and `country` (ISO code picked by localized name). The `phone` brick gains `countryPicker`: a country select with flags and dial codes for every country, the value stored and validated in E.164; specs without the option keep the plain input. Core exports the country list and phone helpers (`listCountries`, `splitPhone`, `toE164`, `isE164`, `formatPhone`) and the Markdown parser (`parseMarkdown`, `safeHref`, `safeImageSrc`); the recap formats phones, countries, ratings and yes/no labels.
