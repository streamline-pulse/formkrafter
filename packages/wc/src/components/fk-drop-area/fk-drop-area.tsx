import { Component, Element, Event, Prop, State, h } from '@stencil/core';
import type { EventEmitter } from '@stencil/core';
import { dropTarget } from '../../utils/drag';
import { toBrickDropDetail } from '../../utils/drop';
import type { BrickDropDetail } from '../../utils/events';
import { fkT } from '../../i18n/i18n';

@Component({
  tag: 'fk-drop-area',
  styleUrl: 'fk-drop-area.css',
  scoped: true,
})
export class FkDropArea {
  @Element() host!: HTMLElement;

  @Prop() path!: string;
  @Prop() empty = false;

  @Event() brickDrop!: EventEmitter<BrickDropDetail>;

  @State() isOver = false;

  private cleanup?: () => void;

  // Each time it enters the page: a host may move the builder, and loading happens once.
  connectedCallback() {
    this.cleanup = dropTarget({
      element: this.host,
      onOver: (over) => (this.isOver = over),
      onDrop: (data) => {
        const detail = toBrickDropDetail(data, this.path);
        if (detail) this.brickDrop.emit(detail);
      },
    });
  }

  disconnectedCallback() {
    this.cleanup?.();
  }

  render() {
    return (
      <div
        class={{
          'fk-drop': true,
          'fk-drop--over': this.isOver,
          'fk-drop--empty': this.empty,
        }}
      >
        {this.empty ? (
          <div class="fk-drop__empty">
            <p class="fk-drop__title">{fkT('empty.title')}</p>
            <span class="fk-drop__hint">{fkT('empty.hint')}</span>
          </div>
        ) : (
          <span class="fk-drop__hint">{fkT('drop.hint')}</span>
        )}
      </div>
    );
  }
}
