---
"@streamline-pulse/formkrafter-core": minor
"@streamline-pulse/formkrafter-wc": minor
---

Bricks can be dragged wherever the builder is mounted, and placed without dragging.

- In a shadow root, as a host made of Web Components mounts it, no brick could be dragged:
  the library behind it listened on the document, which there sees the host element instead of
  the brick. The builder now drags by pointer events on the bricks themselves, and no longer
  depends on `@atlaskit/pragmatic-drag-and-drop`.
- A builder the host takes out of the page and puts back keeps its drag and drop; it was lost
  for good before.
- A finger drags too: a long press on the palette, so a slide still scrolls it, or at once by
  the handle of a brick. Near an edge, the pane that holds the form scrolls. Escape gives up.
- A click on a palette brick, or Enter and Space from the keyboard, adds it in the selected
  container, after the selected brick, or last. The up and down arrows on a handle move its
  brick among its siblings. The actions of a brick are reached with Tab, and stay shown on the
  selected one.
- Two texts of the builder change to say so: `empty.hint` and `actions.move`.
