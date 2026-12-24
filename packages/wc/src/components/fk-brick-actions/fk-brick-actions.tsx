import { Component, Element, Event, Prop, State, h } from '@stencil/core';
import type { EventEmitter } from '@stencil/core';
import { dragSource, dropTarget } from '../../utils/drag';
import { toBrickDropDetail } from '../../utils/drop';
import type { BrickDropDetail, BrickPathDetail, BrickStepDetail } from '../../utils/events';
import { fkT } from '../../i18n/i18n';
import { fkIcon } from '../../utils/icons';

@Component({
  tag: 'fk-brick-actions',
  styleUrl: 'fk-brick-actions.css',
  scoped: true,
})
export class FkBrickActions {
  @Element() host!: HTMLElement;

  @Prop() path!: string;
  /** What the brick is called, shown while it is dragged. */
  @Prop() label?: string;
  @Prop() selected = false;

  @Event() brickRemove!: EventEmitter<BrickPathDetail>;
  @Event() brickDuplicate!: EventEmitter<BrickPathDetail>;
  @Event() brickDrop!: EventEmitter<BrickDropDetail>;
  @Event() brickSelect!: EventEmitter<BrickPathDetail>;
  @Event() brickStep!: EventEmitter<BrickStepDetail>;

  @State() isDragging = false;
  @State() isDropTarget = false;

  private handleEl?: HTMLElement;
  private cleanups: Array<() => void> = [];

  componentDidLoad() {
    this.register();
  }

  // Loading happens once, but a brick leaves the page and comes back: when the host moves
  // the builder, or when its container renders again.
  connectedCallback() {
    if (this.handleEl) this.register();
  }

  private register() {
    this.unregister();
    if (!this.host.isConnected) return;

    if (this.handleEl) {
      this.cleanups.push(
        dragSource({
          element: this.handleEl,
          immediate: true,
          getData: () => ({ kind: 'move-brick', path: this.path }),
          getLabel: () => this.label ?? '',
          onStart: () => (this.isDragging = true),
          onEnd: () => (this.isDragging = false),
        })
      );
    }

    this.cleanups.push(
      dropTarget({
        element: this.host,
        onOver: (over) => (this.isDropTarget = over),
        onDrop: (data) => {
          const { parentPath, index } = this.place();
          const detail = toBrickDropDetail(data, parentPath, index);
          if (detail) this.brickDrop.emit(detail);
        },
      })
    );
  }

  private place(): { parentPath: string; index: number } {
    const segments = this.path.split('.');
    return {
      parentPath: segments.slice(0, -1).join('.'),
      index: Number(segments[segments.length - 1]),
    };
  }

  // The arrows move the brick among its siblings, the handle keeping the focus.
  private onHandleKeyDown = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    this.brickStep.emit({ path: this.path, step });
  };

  disconnectedCallback() {
    this.unregister();
  }

  private unregister() {
    this.cleanups.forEach((cleanup) => cleanup());
    this.cleanups = [];
  }

  render() {
    return (
      <div
        class={{
          'fk-actions': true,
          'fk-actions--dragging': this.isDragging,
          'fk-actions--drop-before': this.isDropTarget,
          'fk-actions--selected': this.selected,
        }}
        onClick={(event) => {
          event.stopPropagation();
          this.brickSelect.emit({ path: this.path });
        }}
      >
        <div class="fk-actions__toolbar">
          <button
            type="button"
            class="fk-actions__button fk-actions__handle"
            ref={(el) => (this.handleEl = el)}
            title={fkT('actions.move')}
            aria-label={fkT('actions.move')}
            aria-keyshortcuts="ArrowUp ArrowDown"
            onKeyDown={this.onHandleKeyDown}
          >
            ⠿
          </button>
          <button
            type="button"
            class="fk-actions__button"
            title={fkT('actions.duplicate')}
            onClick={(event) => {
              event.stopPropagation();
              this.brickDuplicate.emit({ path: this.path });
            }}
          >
            {fkIcon('copy')}
          </button>
          <button
            type="button"
            class="fk-actions__button fk-actions__button--danger"
            title={fkT('actions.delete')}
            onClick={(event) => {
              event.stopPropagation();
              this.brickRemove.emit({ path: this.path });
            }}
          >
            ✕
          </button>
        </div>
        <slot></slot>
      </div>
    );
  }
}
