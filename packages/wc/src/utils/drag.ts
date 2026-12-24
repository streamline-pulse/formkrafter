/**
 * Dragging by pointer events, for the mouse, a finger or a pen.
 *
 * Not the browser's own drag and drop, nor a library that listens on `document`: a host may
 * mount the builder in a shadow root, and outside it every event names the host element
 * instead of the brick. Here the source listens on itself, and what is under the pointer is
 * asked of the root the source lives in.
 */

export type DragData = Record<string, unknown>;

export interface DragSourceOptions {
  element: HTMLElement;
  getData: () => DragData;
  /** The text shown beside the pointer while dragging. */
  getLabel: () => string;
  /** A finger drags at once instead of after a long press: for handles, never for a list that scrolls. */
  immediate?: boolean;
  onStart?: () => void;
  onEnd?: () => void;
}

export interface DropTargetOptions {
  element: HTMLElement;
  /** Told when it becomes, and stops being, the innermost target under the pointer. */
  onOver: (over: boolean) => void;
  onDrop: (data: DragData) => void;
}

/** How far the mouse goes, in pixels, before a press is a drag and no longer a click. */
const THRESHOLD = 4;
/** How far a finger may drift during the long press; beyond, it scrolls. */
const TOUCH_SLOP = 10;
const LONG_PRESS_MS = 250;
/** The band along the edge of a scrolling pane where dragging scrolls it, and its top speed per frame. */
const EDGE = 48;
const MAX_SPEED = 16;

const TARGET_ATTRIBUTE = 'data-fk-drop-target';
const targets = new WeakMap<Element, DropTargetOptions>();

export function dropTarget(options: DropTargetOptions): () => void {
  const { element } = options;
  targets.set(element, options);
  element.setAttribute(TARGET_ATTRIBUTE, '');

  return () => {
    if (targets.get(element) !== options) return;
    targets.delete(element);
    element.removeAttribute(TARGET_ATTRIBUTE);
  };
}

/** The parent as laid out: through slots and out of shadow roots. */
function layoutParent(element: Element): Element | null {
  if (element.assignedSlot) return element.assignedSlot;
  if (element.parentElement) return element.parentElement;
  const root = element.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

function elementAt(source: Element, x: number, y: number): Element | null {
  return (source.getRootNode() as Document | ShadowRoot).elementFromPoint?.(x, y) ?? null;
}

function targetAt(source: Element, x: number, y: number): DropTargetOptions | undefined {
  // A path only means something in the builder it comes from.
  const builder = source.closest('fk-form-builder');

  for (let at = elementAt(source, x, y); at; at = at.parentElement) {
    const target = targets.get(at);
    if (target) return target.element.closest('fk-form-builder') === builder ? target : undefined;
  }

  return undefined;
}

/** Scrolls the innermost pane whose edge the pointer nears; true when something moved. */
function scrollNearEdge(source: Element, x: number, y: number): boolean {
  const page = document.scrollingElement;

  for (let pane = elementAt(source, x, y) ?? page; pane; pane = layoutParent(pane)) {
    const isPage = pane === page;
    // The palette has nowhere to drop: near its edge, only what holds the form scrolls.
    if (!isPage && pane.contains(source) && !pane.querySelector(`[${TARGET_ATTRIBUTE}]`)) continue;
    if (isPage && isPageFixed()) continue;

    const style = getComputedStyle(pane);
    const box = isPage
      ? { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight }
      : pane.getBoundingClientRect();
    const scrolls = (overflow: string) => isPage || overflow === 'auto' || overflow === 'scroll';

    const dy = scrolls(style.overflowY) ? speed(y, box.top, box.bottom) : 0;
    const dx = scrolls(style.overflowX) ? speed(x, box.left, box.right) : 0;
    if (!dx && !dy) continue;

    const { scrollLeft, scrollTop } = pane;
    pane.scrollBy({ left: dx, top: dy, behavior: 'instant' });
    if (pane.scrollLeft !== scrollLeft || pane.scrollTop !== scrollTop) return true;
  }

  return false;
}

/** Whether the host keeps the page itself from scrolling, which a script could still do. */
function isPageFixed(): boolean {
  const page = getComputedStyle(document.documentElement).overflowY;
  const overflow = page === 'visible' ? getComputedStyle(document.body).overflowY : page;
  return overflow === 'hidden' || overflow === 'clip';
}

function speed(at: number, start: number, end: number): number {
  const edge = Math.min(EDGE, (end - start) / 4);
  if (at < start + edge) return -Math.ceil(MAX_SPEED * Math.min(1, (start + edge - at) / edge));
  if (at > end - edge) return Math.ceil(MAX_SPEED * Math.min(1, (at - end + edge) / edge));
  return 0;
}

/** What follows the pointer. In the top layer, so no pane clips it and no transform shifts it. */
function createGhost(source: HTMLElement, label: string) {
  const ghost = document.createElement('div');
  ghost.textContent = label;
  ghost.setAttribute('aria-hidden', 'true');
  ghost.className = 'fk-drag-ghost';
  Object.assign(ghost.style, {
    position: 'fixed',
    inset: '0 auto auto 0',
    margin: '0',
    maxWidth: '240px',
    padding: '6px 10px',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    border: '1px solid var(--fk-color-primary)',
    borderRadius: 'var(--fk-radius)',
    background: 'var(--fk-color-surface)',
    color: 'var(--fk-color-text)',
    font: '500 0.8rem var(--fk-font)',
    boxShadow: '0 4px 12px var(--fk-color-shadow)',
    pointerEvents: 'none',
    zIndex: '2147483647',
  } satisfies Partial<CSSStyleDeclaration>);

  // Inside the builder, whose theme tokens it reads.
  (source.closest('fk-form-builder') ?? source.parentNode)?.appendChild(ghost);
  if (typeof ghost.showPopover === 'function') {
    ghost.popover = 'manual';
    ghost.showPopover();
  }

  return {
    moveTo(x: number, y: number) {
      ghost.style.transform = `translate(${x + 12}px, ${y + 12}px)`;
    },
    remove: () => ghost.remove(),
  };
}

/**
 * The release of a drag is no click on what was dragged. Given up with the button still down,
 * the drag has its release yet to come.
 */
function swallowClick(released: boolean) {
  const swallow = (event: Event) => {
    event.stopPropagation();
    event.preventDefault();
  };
  const stop = () => setTimeout(() => window.removeEventListener('click', swallow, true));

  window.addEventListener('click', swallow, true);
  if (released) stop();
  else window.addEventListener('pointerup', stop, { capture: true, once: true });
}

export function dragSource(options: DragSourceOptions): () => void {
  const { element } = options;
  let abort: (() => void) | undefined;

  const press = (down: PointerEvent) => {
    if (abort || !down.isPrimary || down.button !== 0) return;

    const byMouse = down.pointerType === 'mouse';
    const waits = !byMouse && !options.immediate;
    const listeners = new AbortController();
    const { signal } = listeners;
    let x = down.clientX;
    let y = down.clientY;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let frame = 0;
    let ghost: ReturnType<typeof createGhost> | undefined;
    let over: DropTargetOptions | undefined;
    let data: DragData = {};

    const aim = (next?: DropTargetOptions) => {
      if (next === over) return;
      over?.onOver(false);
      over = next;
      over?.onOver(true);
    };

    const track = () => {
      ghost?.moveTo(x, y);
      aim(targetAt(element, x, y));
    };

    const scroll = () => {
      if (scrollNearEdge(element, x, y)) track();
      frame = requestAnimationFrame(scroll);
    };

    const start = () => {
      clearTimeout(timer);
      window.getSelection()?.removeAllRanges();
      data = options.getData();
      ghost = createGhost(element, options.getLabel());
      options.onStart?.();
      track();
      frame = requestAnimationFrame(scroll);
    };

    const end = (drop: boolean, released = drop) => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      listeners.abort();
      abort = undefined;
      if (!ghost) return;

      ghost.remove();
      const landed = over;
      aim(undefined);
      swallowClick(released);
      options.onEnd?.();
      if (drop) landed?.onDrop(data);
    };

    abort = () => end(false);

    // The moves keep coming here over a disabled field, a frame or out of the window.
    try {
      element.setPointerCapture(down.pointerId);
    } catch {
      // the pointer is already up, or was never one of the browser's
    }

    const samePointer = (event: PointerEvent) => event.pointerId === down.pointerId;

    window.addEventListener(
      'pointermove',
      (event) => {
        if (!samePointer(event)) return;
        x = event.clientX;
        y = event.clientY;
        if (ghost) return track();

        const travelled = Math.hypot(x - down.clientX, y - down.clientY);
        if (waits) {
          if (travelled > TOUCH_SLOP) end(false);
        } else if (travelled >= THRESHOLD) {
          start();
        }
      },
      { signal }
    );
    window.addEventListener(
      'pointerup',
      (event) => {
        if (!samePointer(event)) return;
        x = event.clientX;
        y = event.clientY;
        if (ghost) track();
        end(true);
      },
      { signal }
    );
    window.addEventListener('pointercancel', (event) => samePointer(event) && end(false, true), {
      signal,
    });
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.key !== 'Escape' || !ghost) return;
        // Escape gives up the drag, not the dialog the builder may be in.
        event.preventDefault();
        event.stopPropagation();
        end(false);
      },
      { signal, capture: true }
    );
    // A drag selects no text, nor carries away one selected before: the browser would take the
    // gesture for its own drag and stop telling of the pointer. Asked of the root, since
    // `selectstart` never leaves a shadow root.
    const root = element.getRootNode();
    for (const type of ['selectstart', 'dragstart']) {
      root.addEventListener(type, (event) => event.preventDefault(), { signal, capture: true });
    }
    // Nor does a long press open a menu.
    window.addEventListener(
      'contextmenu',
      (event) => (byMouse ? end(false) : event.preventDefault()),
      { signal, capture: true }
    );
    // Once dragging, the finger no longer scrolls the page.
    element.addEventListener('touchmove', (event) => ghost && event.cancelable && event.preventDefault(), {
      signal,
      passive: false,
    });

    if (waits) timer = setTimeout(start, LONG_PRESS_MS);
  };

  // Safari only lets a touch be held back when a listener was there before it began.
  const holdable = () => undefined;
  element.addEventListener('pointerdown', press);
  element.addEventListener('touchmove', holdable, { passive: false });

  return () => {
    abort?.();
    element.removeEventListener('pointerdown', press);
    element.removeEventListener('touchmove', holdable);
  };
}
