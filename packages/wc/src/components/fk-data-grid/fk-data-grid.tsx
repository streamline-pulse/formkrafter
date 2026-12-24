import { Component, Element, Event, Listen, Method, Prop, State, h } from '@stencil/core';
import type { EventEmitter } from '@stencil/core';
import { ChoiceKeeper, iterateSchemaBricks, validateBrickSpecDataDetailed } from '@streamline-pulse/formkrafter-core';
import type {
  BrickSpec,
  FieldAnnotations,
  Utils,
  ValidationResult,
} from '@streamline-pulse/formkrafter-core';
import { fkT, fkTOr } from '../../i18n/i18n';
import type { BrickReviewChangeDetail } from '../../utils/events';

@Component({
  tag: 'fk-data-grid',
  styleUrl: 'fk-data-grid.css',
  scoped: true,
})
export class FkDataGrid {
  @Element() host!: HTMLElement;

  @Prop() spec!: BrickSpec;
  @Prop() value?: unknown;
  /** Reads the value the form holds now, ahead of `value` until the next render. */
  @Prop() currentValue?: () => unknown;
  @Prop() disabled = false;
  @Prop() readOnly = false;
  @Prop() locale?: string;
  @Prop() utils!: Utils;
  /** Review maps keyed `grid[index].field`, scoped to each row. */
  @Prop() annotations?: FieldAnnotations;
  @Prop() notes?: FieldAnnotations;
  @Prop() reviewable = false;
  @Prop() editableKeys?: string[];
  /** Data map of the enclosing form: its `_`-prefixed context (variables, API base…) reaches the cells. */
  @Prop() dataMap?: Record<string, unknown>;

  @Event() gridValueChange!: EventEmitter<
    Array<Record<string, unknown>> | undefined
  >;
  @Event() brickReviewChange!: EventEmitter<BrickReviewChangeDetail>;

  private gridKey(): string {
    return this.spec.configs?.key ?? 'grid';
  }

  private rowScoped(map: FieldAnnotations | undefined, index: number): FieldAnnotations | undefined {
    if (!map) return undefined;
    const prefix = `${this.gridKey()}[${index}].`;
    const scoped: FieldAnnotations = {};
    for (const [key, value] of Object.entries(map)) {
      if (key.startsWith(prefix)) scoped[key.slice(prefix.length)] = value;
    }
    return scoped;
  }

  // The whole grid is editable when its key is listed; otherwise only the
  // listed cells (`grid[i].field`) are.
  private rowEditableKeys(index: number): string[] | undefined {
    if (this.editableKeys === undefined || this.editableKeys.includes(this.gridKey())) return undefined;
    const prefix = `${this.gridKey()}[${index}].`;
    return this.editableKeys.filter((key) => key.startsWith(prefix)).map((key) => key.slice(prefix.length));
  }

  private rowsLocked(): boolean {
    return this.editableKeys !== undefined && !this.editableKeys.includes(this.gridKey());
  }

  // A report made in a row bubbles up with the cell's full key.
  @Listen('brickReviewChange')
  handleRowReviewChange(event: CustomEvent<BrickReviewChangeDetail>) {
    if (event.target === this.host) return;
    event.stopPropagation();
    const index = this.ids.indexOf(this.idFrom(event));
    if (index < 0) return;
    this.brickReviewChange.emit({
      key: `${this.gridKey()}[${index}].${event.detail.key}`,
      annotation: event.detail.annotation,
    });
  }

  @State() touched: Record<number, Record<string, boolean>> = {};

  private rowSpecCache?: { source: BrickSpec; rowSpec: BrickSpec };

  // A row keeps its id wherever it goes: what is typed in it before the next
  // render, or a file it sends, reaches that row, or nothing once it is removed.
  private ids: number[] = [];
  private nextId = 0;
  /** The ids of the rows on screen, in the order they were drawn. */
  private drawn: number[] = [];

  private rowReaders = new Map<number, () => Record<string, unknown> | undefined>();

  // A row that moves takes the focus of its button along.
  private refocus?: HTMLButtonElement;

  // Every change starts from the rows the form holds, not from those on screen:
  // two changes can come before a render, and the second would undo the first.
  private rows(): Array<Record<string, unknown>> {
    const value = this.currentValue ? this.currentValue() : this.value;
    return Array.isArray(value) ? (value as Array<Record<string, unknown>>) : [];
  }

  private matchIds(count: number) {
    while (this.ids.length < count) this.ids.push(this.nextId++);
    this.ids.length = count;
  }

  private idFrom(event: globalThis.Event): number {
    const row = (event.target as HTMLElement).closest('[data-grid-row]');
    return this.drawn[Number(row?.getAttribute('data-grid-row') ?? -1)] ?? -1;
  }

  private rowReader(id: number): () => Record<string, unknown> | undefined {
    let reader = this.rowReaders.get(id);
    if (!reader) {
      reader = () => this.rows()[this.ids.indexOf(id)];
      this.rowReaders.set(id, reader);
    }
    return reader;
  }

  private rowSpec(): BrickSpec {
    if (this.rowSpecCache?.source !== this.spec) {
      this.rowSpecCache = {
        source: this.spec,
        rowSpec: {
          type: 'panel',
          id: 'grid-row',
          name: 'Row',
          configs: { key: 'row' },
          children: this.spec.children ?? [],
        },
      };
    }

    return this.rowSpecCache.rowSpec;
  }

  private rowErrors(row: Record<string, unknown>): Record<string, string> {
    const present = Object.fromEntries(
      Object.entries(row).filter(
        ([, value]) => value !== '' && value !== null && value !== undefined
      )
    );

    return validateBrickSpecDataDetailed(this.rowSpec(), present, this.locale)
      .errors;
  }

  private visibleRowErrors(id: number, row: Record<string, unknown>): Record<string, string> {
    const touched = this.touched[id] ?? {};
    const errors: Record<string, string> = {};

    for (const [key, message] of Object.entries(this.rowErrors(row))) {
      if (touched[key]) errors[key] = message;
    }

    return errors;
  }

  @Listen('brickDataChange')
  handleRowChange(event: CustomEvent<Record<string, unknown>>) {
    event.stopPropagation();

    const id = this.idFrom(event);
    const index = this.ids.indexOf(id);
    if (index < 0) return;

    const rowTouched = { ...(this.touched[id] ?? {}) };
    for (const key of Object.keys(event.detail)) rowTouched[key] = true;
    this.touched = { ...this.touched, [id]: rowTouched };

    this.writeRow(id, event.detail);
  }

  private writeRow(id: number, patch: Record<string, unknown>) {
    const index = this.ids.indexOf(id);
    if (index < 0) return;
    const before = this.rows()[index] ?? {};
    const after = { ...before, ...patch };
    this.gridValueChange.emit(
      this.rows().map((row, i) => (i === index ? after : row))
    );
    this.choices.changed(
      { ...this.contextMap(), ...before },
      { ...this.contextMap(), ...after },
      String(id)
    );
  }

  private choices = new ChoiceKeeper({
    bricks: () => iterateSchemaBricks(this.rowSpec()),
    scope: (id) => {
      const row = this.rows()[this.ids.indexOf(Number(id))];
      return row && { ...this.contextMap(), ...row };
    },
    write: (patch, id) => this.writeRow(Number(id), patch),
  });

  /** Waits for the choices of the rows whose list changed to be compared with it. */
  @Method()
  async settleChoices(): Promise<void> {
    await this.choices.settle();
  }

  @Method()
  async validateRows(): Promise<ValidationResult> {
    const rows = this.rows();
    this.matchIds(rows.length);
    const gridKey = this.spec.configs?.key ?? 'grid';
    const allTouched: Record<number, Record<string, boolean>> = {};
    const errors: Record<string, string> = {};

    rows.forEach((row, index) => {
      const rowTouched: Record<string, boolean> = {};
      for (const child of this.spec.children ?? []) {
        if (child.configs?.key) rowTouched[child.configs.key] = true;
      }
      allTouched[this.ids[index]] = rowTouched;

      for (const [key, message] of Object.entries(this.rowErrors(row))) {
        errors[`${gridKey}[${index}].${key}`] = message;
      }
    });

    this.touched = allTouched;

    return { valid: Object.keys(errors).length === 0, errors };
  }

  private addRow = (event: MouseEvent) => {
    event.preventDefault();
    this.gridValueChange.emit([...this.rows(), {}]);
  };

  private moveRow(id: number, delta: number, button: HTMLButtonElement) {
    const rows = [...this.rows()];
    this.matchIds(rows.length);
    const index = this.ids.indexOf(id);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= rows.length) return;

    rows.splice(target, 0, ...rows.splice(index, 1));
    this.ids.splice(target, 0, ...this.ids.splice(index, 1));
    const root = this.host.getRootNode() as Document | ShadowRoot;
    if (root.activeElement === button) this.refocus = button;

    this.gridValueChange.emit(rows);
  }

  private removeRow(id: number) {
    const rows = this.rows();
    this.matchIds(rows.length);
    const index = this.ids.indexOf(id);
    if (index < 0) return;
    this.ids.splice(index, 1);
    this.rowReaders.delete(id);

    const kept = rows.filter((_, i) => i !== index);
    this.gridValueChange.emit(kept.length ? kept : undefined);
  }

  // Moving a row in the page takes the focus away from its button, and the
  // first and last rows have only one way to go.
  componentDidRender() {
    const button = this.refocus;
    this.refocus = undefined;
    if (!button?.isConnected) return;
    const both = Array.from(button.parentElement?.querySelectorAll('.fk-grid__move') ?? []) as HTMLButtonElement[];
    const next = button.disabled ? both.find((item) => !item.disabled) : button;
    next?.focus();
  }

  private contextMap(): Record<string, unknown> {
    return Object.fromEntries(Object.entries(this.dataMap ?? {}).filter(([key]) => key.startsWith('_')));
  }

  render() {
    const children = this.spec.children ?? [];
    const rows = this.rows();
    this.matchIds(rows.length);
    this.drawn = [...this.ids];

    return (
      <div class="fk-grid">
        {rows.length === 0 ? (
          <p class="fk-grid__empty">{fkT('grid.empty')}</p>
        ) : null}

        {rows.map((row, index) => ({ row, index, id: this.drawn[index] })).map(({ row, index, id }) => (
          <div class="fk-grid__row" data-grid-row={index} key={id}>
            <div class="fk-grid__cells">
              {children.map((child, childIndex) => (
                <fk-brick-render
                  brickSpec={child}
                  data={row}
                  readData={this.rowReader(id)}
                  dataMap={{ ...this.contextMap(), ...row }}
                  errors={this.visibleRowErrors(id, row)}
                  annotations={this.rowScoped(this.annotations, index)}
                  notes={this.rowScoped(this.notes, index)}
                  reviewable={this.reviewable}
                  editableKeys={this.rowEditableKeys(index)}
                  locale={this.locale}
                  readOnly={this.readOnly}
                  disabled={this.disabled && !this.readOnly}
                  path={`grid.${index}.${childIndex}`}
                  utils={this.utils}
                />
              ))}
            </div>
            <div class="fk-grid__row-actions">
              <button
                type="button"
                class="fk-grid__move"
                title={fkTOr('grid.moveUp', 'Move row up')}
                aria-label={fkTOr('grid.moveUp', 'Move row up')}
                disabled={this.disabled || this.rowsLocked() || index === 0}
                onClick={(event) => {
                  event.preventDefault();
                  this.moveRow(id, -1, event.currentTarget as HTMLButtonElement);
                }}
              >
                ↑
              </button>
              <button
                type="button"
                class="fk-grid__move"
                title={fkTOr('grid.moveDown', 'Move row down')}
                aria-label={fkTOr('grid.moveDown', 'Move row down')}
                disabled={this.disabled || this.rowsLocked() || index === rows.length - 1}
                onClick={(event) => {
                  event.preventDefault();
                  this.moveRow(id, 1, event.currentTarget as HTMLButtonElement);
                }}
              >
                ↓
              </button>
              <button
                type="button"
                class="fk-grid__remove"
                title={fkT('grid.removeRow')}
                aria-label={fkT('grid.removeRow')}
                disabled={this.disabled || this.rowsLocked()}
                onClick={(event) => {
                  event.preventDefault();
                  this.removeRow(id);
                }}
              >
                ✕
              </button>
            </div>
          </div>
        ))}

        <button
          type="button"
          class="fk-grid__add"
          disabled={this.disabled || this.rowsLocked()}
          onClick={this.addRow}
        >
          {fkT('grid.addRow')}
        </button>
      </div>
    );
  }
}
