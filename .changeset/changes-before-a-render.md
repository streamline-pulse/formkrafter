---
"@streamline-pulse/formkrafter-core": minor
"@streamline-pulse/formkrafter-wc": minor
"@streamline-pulse/formkrafter-react-native": minor
---

Two changes that follow each other within a few milliseconds are both kept.

- In a data grid, two cells of a row filled before the next render lost the first one: the grid
  built the row again from the value on screen, not from the one the form held. A browser that
  fills a form by itself, a script or a test could trigger it. The grid now starts from what the
  form holds, and a row removed or moved keeps what is typed in it before it is drawn again.
- The other fields made of several inputs or of a list had the same fault and are fixed the same
  way: address, address search, date range, amount with currency, measure, select boxes, multi
  select, tags, zones of a map layer, document reading. In a file field with several files, a file
  removed while another is being sent no longer comes back.
- React Native had the same fault, on the same bricks. There it also happened at the speed of a
  person: what was typed in a grid row while a file was sent or a document read was lost.
- A custom brick gets `currentData()` in its props: the value the form holds now, to start from
  when a new value is built from the previous one.
