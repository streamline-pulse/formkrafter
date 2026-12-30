import { Component, Event, Host, Prop, h } from '@stencil/core';
import type { EventEmitter, VNode } from '@stencil/core';
import {
  effectiveValidations,
  getAffectedProperties,
  isCalculated,
  resolveLocalizedRecord,
} from '@streamline-pulse/formkrafter-core';
import type {
  BrickSpec,
  FieldAnnotation,
  FieldAnnotations,
  Utils,
  Validation,
} from '@streamline-pulse/formkrafter-core';
import { getBrick } from '../../registry/registry';
import { getBrickData, wrapBrickData } from '../../utils/brick-data';
import type { WcBrickProps } from '../../registry/create-brick';
import type {
  BrickConfigsChangeDetail,
  BrickPathDetail,
  BrickRulesChangeDetail,
  BrickStylesChangeDetail,
  BrickReviewChangeDetail,
  BrickValidationsChangeDetail,
} from '../../utils/events';

// `layout.span`: how many columns of its row the brick takes (1 to 12).
const layoutSpan = (spec: BrickSpec): number => {
  const span = Math.round(Number(spec.layout?.span));
  return Number.isFinite(span) ? Math.min(12, Math.max(1, span)) : 1;
};

// A row, column or group whose bricks are all hidden is hidden too: it would
// otherwise stay as an empty cell, or a legend over nothing, and keep its gap.
const LAYOUT_PANELS = new Set(['row', 'column', 'group']);

const isShown = (spec: BrickSpec, dataMap?: Record<string, unknown>): boolean => {
  if (getAffectedProperties(spec.rules, dataMap).hidden === true) return false;
  if (spec.type !== 'panel' || !LAYOUT_PANELS.has(spec.id) || !spec.children?.length) return true;
  return spec.children.some((child) => isShown(child, dataMap));
};

@Component({
  tag: 'fk-brick-render',
  shadow: false,
})
export class FkBrickRender {
  @Prop() brickSpec!: BrickSpec;
  @Prop() rootSpec?: BrickSpec;
  @Prop() data?: Record<string, unknown>;
  /** Reads the data its owner (the form, or a grid row) holds now, ahead of `data` until the next render. */
  @Prop() readData?: () => Record<string, unknown> | undefined;
  @Prop() dataMap?: Record<string, unknown>;
  @Prop() path: string = '0';
  @Prop() editable: boolean = false;
  @Prop() readOnly: boolean = false;
  @Prop() disabled: boolean = false;
  @Prop() selectedPath?: string;
  @Prop() errors: Record<string, string> = {};
  @Prop() annotations?: FieldAnnotations;
  @Prop() notes?: FieldAnnotations;
  @Prop() editableKeys?: string[];
  @Prop() reviewable: boolean = false;
  @Prop() locale?: string;
  @Prop() utils!: Utils;

  @Event() brickDataChange!: EventEmitter<Record<string, unknown>>;
  @Event() brickConfigsChange!: EventEmitter<BrickConfigsChangeDetail>;
  @Event() brickStylesChange!: EventEmitter<BrickStylesChangeDetail>;
  @Event() brickValidationsChange!: EventEmitter<BrickValidationsChangeDetail>;
  @Event() brickRulesChange!: EventEmitter<BrickRulesChangeDetail>;
  @Event() brickRemove!: EventEmitter<BrickPathDetail>;
  @Event() brickDuplicate!: EventEmitter<BrickPathDetail>;
  @Event() brickReviewChange!: EventEmitter<BrickReviewChangeDetail>;

  // Random rather than counted: a page may hold two copies of this package.
  private fieldId = `fk-${Math.random().toString(36).slice(2)}`;

  private currentData = (): unknown =>
    getBrickData(this.brickSpec, this.readData ? this.readData() : this.data);

  render() {
    const spec = this.brickSpec;
    if (!spec) return null;

    const brick = getBrick(spec.type, spec.id);
    if (!brick) {
      return <fk-brick-not-found>{`${spec.type}:${spec.id}`}</fk-brick-not-found>;
    }

    const editing = this.editable && (spec.editable ?? true);
    const affected = getAffectedProperties(spec.rules, this.dataMap);

    // The host stays in its row, group or column: hide it, not only its content,
    // so a hidden field takes no column and no gap.
    if (!editing && !isShown(spec, this.dataMap)) return <Host hidden />;

    const isContainer = spec.type === 'panel' || spec.type === 'collection';

    const childNodes: VNode[] = (spec.children ?? []).map((childSpec, index) => (
      <fk-brick-render
        brickSpec={childSpec}
        rootSpec={this.rootSpec ?? this.brickSpec}
        data={this.data}
        readData={this.readData}
        dataMap={this.dataMap}
        errors={this.errors}
        annotations={this.annotations}
        notes={this.notes}
        editableKeys={this.editableKeys}
        reviewable={this.reviewable}
        locale={this.locale}
        path={`${this.path}.${index}`}
        editable={this.editable}
        readOnly={this.readOnly}
        disabled={this.disabled}
        selectedPath={this.selectedPath}
        utils={this.utils}
      />
    ));

    // Only fields carry data, so only they are locked, annotated or reviewed.
    const key = spec.configs?.key;
    const isField = !!key && (spec.type === 'input' || spec.type === 'collection');
    const lockedByKeys =
      isField &&
      this.editableKeys !== undefined &&
      !this.editableKeys.includes(key) &&
      !this.editableKeys.some((entry) => entry.startsWith(`${key}[`));
    const annotation: FieldAnnotation | undefined = isField ? this.annotations?.[key] : undefined;
    const note: FieldAnnotation | undefined = isField ? this.notes?.[key] : undefined;
    const review = isField && this.reviewable && !editing
      ? {
          value: annotation ?? {},
          onChange: (next: FieldAnnotation) => this.brickReviewChange.emit({ key, annotation: next }),
        }
      : undefined;

    if (editing && isContainer) {
      childNodes.push(<fk-drop-area path={this.path} data-path={this.path} />);
    }

    const props: WcBrickProps = {
      brickSpec: spec,
      configsForm: spec.configsForm,
      configs: resolveLocalizedRecord(spec.configs, this.locale),
      locale: this.locale,
      styles: spec.styles ?? {},
      data: getBrickData(spec, this.data),
      currentData: this.currentData,
      dataMap: this.dataMap,
      rootSpec: this.rootSpec ?? this.brickSpec,
      errors: this.errors,
      error: spec.configs?.key ? this.errors[spec.configs.key] : undefined,
      disabled: editing ? false : this.disabled || affected.disabled === true,
      readOnly: editing ? false : this.readOnly || lockedByKeys || isCalculated(spec),
      annotation,
      note,
      review,
      annotations: this.annotations,
      notes: this.notes,
      reviewable: this.reviewable && !editing,
      editableKeys: this.editableKeys,
      path: this.path,
      fieldId: this.fieldId,
      editable: editing,
      children: childNodes,
      validations: editing ? spec.validations : effectiveValidations(spec, affected.required),
      rules: spec.rules,
      utils: this.utils,
      onDataChange: (value) => {
        const wrapped = wrapBrickData(spec, value);
        if (wrapped !== undefined) this.brickDataChange.emit(wrapped);
      },
      onDataPatch: (patch) => {
        if (patch && Object.keys(patch).length) this.brickDataChange.emit(patch);
      },
      onConfigsChange: (configs, changedPath) =>
        this.brickConfigsChange.emit({ configs, path: changedPath ?? this.path }),
      onStylesChange: (styles, changedPath) =>
        this.brickStylesChange.emit({
          styles: styles as Record<string, unknown>,
          path: changedPath ?? this.path,
        }),
      onValidationsChange: (validations: Validation[], changedPath?: string) =>
        this.brickValidationsChange.emit({
          validations,
          path: changedPath ?? this.path,
        }),
      onRulesChange: (rules, changedPath) =>
        this.brickRulesChange.emit({ rules, path: changedPath ?? this.path }),
      onDelete: (path) => this.brickRemove.emit({ path }),
      onDuplicate: (path) => this.brickDuplicate.emit({ path }),
    };

    const node = (editing ? brick.renderBuilder(props) : brick.render(props)) as VNode;
    const span = layoutSpan(spec);
    const hostStyle = span > 1 ? { '--fk-span': String(span) } : undefined;

    if (!editing || this.path === '0') return <Host style={hostStyle}>{node}</Host>;

    return (
      <Host style={hostStyle}>
        <fk-brick-actions
          path={this.path}
          data-path={this.path}
          label={String(props.configs?.label || spec.name)}
          selected={this.path === this.selectedPath}
        >
          {node}
        </fk-brick-actions>
      </Host>
    );
  }
}
