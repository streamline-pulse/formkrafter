---
"@streamline-pulse/formkrafter-core": patch
---

Validation no longer evaluates code: the schema of a form is checked by reading it instead of being
compiled by Ajv into a function. A page whose Content Security Policy refuses `unsafe-eval` now renders
and validates forms; verdicts and messages are unchanged, held by the parity fixtures. The core bundle
shrinks from 404 KB to 161 KB.
