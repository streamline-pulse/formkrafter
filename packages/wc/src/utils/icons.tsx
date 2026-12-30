import { h } from '@stencil/core';

/*
 * Line icons drawn in currentColor, sized by their container (1em by default).
 * Text glyphs (▾, ⬇, ⧉…) took the size and the metrics of the font: a select's
 * arrow came out 6px wide, and the builder's tools did not match each other.
 */
const PATHS = {
  chevronDown: 'M4 6l4 4 4-4',
  chevronLeft: 'M10 4L6 8l4 4',
  chevronRight: 'M6 4l4 4-4 4',
  calendar: 'M2.5 3.5h11v10h-11zM2.5 6.5h11M5.5 2v3M10.5 2v3',
  undo: 'M6 4L3 7l3 3M3 7h6.5a3.5 3.5 0 010 7H7',
  redo: 'M10 4l3 3-3 3M13 7H6.5a3.5 3.5 0 000 7H9',
  import: 'M8 2v8M5 7l3 3 3-3M3 12v1.5h10V12',
  copy: 'M5.5 5.5h7v8h-7zM3.5 10.5V2.5h7',
  info: 'M8 1.8a6.2 6.2 0 100 12.4A6.2 6.2 0 008 1.8zM8 7.3v3.6M8 5v.1',
  warning: 'M8 2l6.3 11.2H1.7zM8 6.4v3.2M8 11.4v.1',
  success: 'M8 1.8a6.2 6.2 0 100 12.4A6.2 6.2 0 008 1.8zM5.3 8.2l1.9 1.9 3.5-3.9',
  danger: 'M5.4 1.8h5.2l3.6 3.6v5.2l-3.6 3.6H5.4l-3.6-3.6V5.4zM8 4.8v3.8M8 11v.1',
  star: 'M8 1.9l1.9 3.9 4.2.6-3 3 .7 4.2L8 11.6l-3.8 2 .7-4.2-3-3 4.2-.6z',
  download: 'M8 2v8M5 7l3 3 3-3M3 13.5h10',
} as const;

export type FkIconName = keyof typeof PATHS;

export const fkIcon = (name: FkIconName) => (
  <svg
    class="fk-icon"
    viewBox="0 0 16 16"
    width="1em"
    height="1em"
    fill="none"
    stroke="currentColor"
    stroke-width="1.6"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path d={PATHS[name]} />
  </svg>
);
