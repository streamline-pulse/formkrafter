import type { BrickSpec } from '@streamline-pulse/formkrafter-core';

/** The field the focus just went out of; undefined while it moves inside the same field. */
export const fieldLeft = (event: FocusEvent): { spec: BrickSpec; element: HTMLElement } | undefined => {
  const element = (event.target as HTMLElement | null)?.closest?.('fk-brick-render') as HTMLFkBrickRenderElement | null;
  const spec = element?.brickSpec;
  if (!element || spec?.type !== 'input' || !spec.configs?.key) return undefined;
  const next = event.relatedTarget as Node | null;
  return next && element.contains(next) ? undefined : { spec, element };
};

/** Shows the errors of the tables of a step or a tab that cannot be left. */
export const showRowErrors = (part?: Element | null) => {
  for (const grid of Array.from(part?.querySelectorAll('fk-data-grid') ?? [])) {
    void (grid as HTMLFkDataGridElement).validateRows();
  }
};

let pressed = false;
let watching = false;
let waiting: Array<() => void> = [];

const release = () => {
  pressed = false;
  const jobs = waiting;
  waiting = [];
  for (const job of jobs) job();
};

/** Knows from then on whether a mouse button is held down. */
export const watchPresses = () => {
  if (watching || typeof window === 'undefined') return;
  watching = true;
  window.addEventListener('mousedown', () => (pressed = true), true);
  for (const end of ['mouseup', 'dragend', 'contextmenu']) window.addEventListener(end, release, true);
};

/**
 * Pressing a button leaves the field before it: an error shown at that instant would push the
 * button away from the pointer, and the click would be lost. It waits for the button to be released.
 */
export const whenReleased = (job: () => void) => {
  if (pressed) waiting.push(job);
  else job();
};
