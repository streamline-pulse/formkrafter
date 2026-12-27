---
"@streamline-pulse/formkrafter-core": minor
"@streamline-pulse/formkrafter-wc": minor
"@streamline-pulse/formkrafter-react": minor
"@streamline-pulse/formkrafter-vue": minor
"@streamline-pulse/formkrafter-react-native": minor
---

Dates that make sense. `date`, `datetime`, `time` and `date-range` values must exist (31 February is refused), and four
checks limit them: `earliest` and `latest`, fixed or counted from today, now or another answer (`{ base: "today", years: -18 }`),
`closedWeekdays` and `closedDates` (days of every year and periods included). The builder sets them, and the server applies them again.

Dates are typed, or picked in FormKrafter's own calendar (`fk-date-input`, and its counterpart in React Native), which greys
out what the checks refuse and says why, works with the keyboard and fits a phone. `setFkTimeZone` says where "today" is
read; `validateFormData` takes the same `{ timeZone, now }`.

The rules and the checks of a data grid's row now read the answers around it.
