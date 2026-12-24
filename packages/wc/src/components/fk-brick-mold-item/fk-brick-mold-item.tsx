import { Component, Element, Event, Host, Prop, State, h } from '@stencil/core';
import type { EventEmitter } from '@stencil/core';
import { dragSource } from '../../utils/drag';
import type { BrickAddDetail } from '../../utils/events';
import type { BrickMold } from '@streamline-pulse/formkrafter-core';
import { fkTOr } from '../../i18n/i18n';

@Component({
  tag: 'fk-brick-mold-item',
  styleUrl: 'fk-brick-mold-item.css',
  scoped: true,
})
export class FkBrickMoldItem {
  @Element() host!: HTMLElement;

  @Prop() brickMold!: BrickMold;

  /** Asked for by a click or the keyboard, with no place given. */
  @Event() brickAdd!: EventEmitter<BrickAddDetail>;

  @State() isDragging = false;

  private cleanup?: () => void;

  // Each time it enters the page: a host may move the builder, and loading happens once.
  connectedCallback() {
    this.cleanup = dragSource({
      element: this.host,
      getData: () => ({
        kind: 'new-brick',
        moldType: this.brickMold.type,
        moldId: this.brickMold.id,
      }),
      getLabel: () => this.name(),
      onStart: () => (this.isDragging = true),
      onEnd: () => (this.isDragging = false),
    });
  }

  disconnectedCallback() {
    this.cleanup?.();
  }

  private name(): string {
    return fkTOr(`brick.${this.brickMold.id}.name`, this.brickMold.name);
  }

  private add = () => this.brickAdd.emit({ mold: this.brickMold });

  private onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (!event.repeat) this.add();
  };

  render() {
    return (
      <Host role="button" tabindex="0" onClick={this.add} onKeyDown={this.onKeyDown}>
        <div
          class={{ 'fk-mold': true, 'fk-mold--dragging': this.isDragging }}
          title={this.name()}
        >
          <span class="fk-mold__name">{this.name()}</span>
        </div>
      </Host>
    );
  }
}
