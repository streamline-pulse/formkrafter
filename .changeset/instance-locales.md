---
"@streamline-pulse/formkrafter-core": minor
"@streamline-pulse/formkrafter-wc": minor
---

Forms follow the languages a host offers, not only French and English.

- English ships as a table of its own (`enFkTranslations`) beside the French one; a host gives
  the table of any other language with `registerFkTranslations(locale, table)` and sets the
  page language and its fallbacks with `setFkLocale('ee', ['fr', 'en'])`.
- `registerValidationMessages` is exported by the web components too, so a host gives the
  default validation messages of any language, as its server words them.
- Localized texts of a spec and the default validation messages resolve along that chain
  before taking their first entry; option labels may be localized tables too.
- The builder offers the host's content languages (`setFkContentLocales`) when given no
  `locales`, names them, counts what each still lacks, marks an untranslated text with its
  source, and edits right-to-left languages right to left.
- With a `services.translationService`, the builder offers "Translate to…": the proposal is
  reviewed side by side in `fk-translation-review`, each text kept, corrected or refused, and
  only the kept ones are written, as one change that can be undone. Keys and values are never
  part of the texts to translate (`collectTranslatableTexts`, `translateSpec`).
