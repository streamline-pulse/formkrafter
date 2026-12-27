import { h } from '@stencil/core';
import type { VNode } from '@stencil/core';
import { FormulaError, logicProblem, parseFormula, printFormula } from '@streamline-pulse/formkrafter-core';
import { fkT } from '../../i18n/i18n';
import type { FormAnswer } from './fk-property-panel';

/** What is typed in a formula that cannot be kept yet, and why. */
export interface FormulaDraft {
  text: string;
  problem: string;
}

const OWN_NAMES = new Set(['_value', '_today', '_now', 'current', 'accumulator', '']);

const variablesOf = (logic: unknown): string[] => {
  if (Array.isArray(logic)) return logic.flatMap(variablesOf);
  if (typeof logic !== 'object' || logic === null) return [];
  return Object.entries(logic).flatMap(([operation, args]) => {
    if (operation === 'var') return [String(Array.isArray(args) ? args[0] : args).split('.')[0]];
    return variablesOf(args);
  });
};

const read = (text: string, asFormula: boolean): { logic?: unknown; problem?: string } => {
  try {
    const logic: unknown = asFormula ? parseFormula(text) : JSON.parse(text);
    const problem = logicProblem(logic);
    return problem ? { problem: asFormula ? fkT('panel.formula.error.logic') : problem } : { logic };
  } catch (error) {
    if (!(error instanceof FormulaError)) return { problem: fkT('panel.formula.error.json') };
    return { problem: fkT(`panel.formula.error.${error.reason}`, { found: error.found }) };
  }
};

/** A formula as text, or its JsonLogic when no text says it. An unreadable one stays a draft. */
export const formulaField = (options: {
  label: string;
  logic: unknown;
  draft: FormulaDraft | undefined;
  answers: FormAnswer[];
  /** The key of the field, which a calculation cannot read. */
  own?: string;
  onDraft: (draft: FormulaDraft | undefined) => void;
  onCommit: (logic: unknown) => void;
}): VNode[] => {
  const { label, logic, draft, answers, own, onDraft, onCommit } = options;
  const printed = logic == null ? '' : printFormula(logic as Parameters<typeof printFormula>[0]);
  const asFormula = printed !== undefined;
  const text = draft?.text ?? printed ?? JSON.stringify(logic, null, 2);
  const known = new Set(answers.map(({ key }) => key));
  const unknown = [...new Set(variablesOf(logic))].filter((name) => !OWN_NAMES.has(name) && !known.has(name));
  let area: HTMLTextAreaElement | undefined;

  const commit = (next: string) => {
    if (!next.trim()) {
      onDraft(undefined);
      onCommit(undefined);
      return;
    }
    const { logic: found, problem } = read(next, asFormula);
    onDraft(problem === undefined ? undefined : { text: next, problem });
    if (problem === undefined) onCommit(found);
  };

  const insert = (key: string) => {
    if (!area || !key) return;
    const at = area.selectionStart ?? area.value.length;
    const name = printFormula({ var: key }) ?? key;
    const before = area.value.slice(0, at);
    const gap = before && !/[\s(]$/.test(before) ? ' ' : '';
    area.value = `${before}${gap}${name}${area.value.slice(area.selectionEnd ?? at)}`;
    commit(area.value);
  };

  return [
    <textarea
      ref={(node) => (area = node)}
      class="fk-props__input fk-props__input--textarea fk-props__formula"
      spellcheck={false}
      aria-label={label}
      aria-invalid={draft ? 'true' : undefined}
      data-formula=""
      placeholder={fkT('panel.formula.example')}
      value={text}
      onChange={(event) => commit((event.target as HTMLTextAreaElement).value)}
    />,
    draft ? (
      <p class="fk-props__error" role="alert">{draft.problem}</p>
    ) : null,
    !draft && unknown.length ? (
      <p class="fk-props__help" data-formula-unknown="">
        {fkT('panel.formula.unknown', { names: unknown.join(', ') })}
      </p>
    ) : null,
    asFormula ? (
      <select
        class="fk-props__input"
        aria-label={fkT('panel.formula.insert')}
        data-formula-insert=""
        onChange={(event) => {
          const select = event.target as HTMLSelectElement;
          insert(select.value);
          select.value = '';
        }}
      >
        <option value="">{fkT('panel.formula.insert')}</option>
        {answers
          .filter(({ key }) => key !== own)
          .map((answer) => (
            <option value={answer.key}>{answer.label}</option>
          ))}
      </select>
    ) : null,
    asFormula ? (
      <details class="fk-props__advanced">
        <summary>{fkT('panel.formula.help')}</summary>
        <ul class="fk-props__examples">
          {['calc', 'round', 'years', 'if', 'sum', 'text'].map((example) => (
            <li>
              <code>{fkT(`panel.formula.${example}.formula`)}</code> {fkT(`panel.formula.${example}`)}
            </li>
          ))}
        </ul>
      </details>
    ) : (
      <p class="fk-props__help">{fkT('panel.formula.json')}</p>
    ),
  ];
};

const COMPARISONS = ['==', '!=', '>=', '>', '<=', '<'] as const;
type Comparison = (typeof COMPARISONS)[number];

/** The field compared with another one, which says nothing while the other is empty. */
export const comparisonLogic = (operation: Comparison, key: string) => ({
  or: [{ '!!': [{ missing: [key] }] }, { [operation]: [{ var: '_value' }, { var: key }] }],
});

/** The two parts of a comparison `comparisonLogic` wrote; undefined for any other logic. */
export const readComparison = (logic: unknown): { operation: Comparison; key: string } | undefined => {
  const parts = (logic as { or?: unknown[] } | undefined)?.or;
  const compared = Array.isArray(parts) ? parts[1] : undefined;
  if (typeof compared !== 'object' || compared === null) return undefined;
  const operation = COMPARISONS.find((candidate) => candidate in compared);
  const key = operation && (compared as Record<string, Array<{ var?: unknown }>>)[operation]?.[1]?.var;
  if (!operation || typeof key !== 'string') return undefined;
  return JSON.stringify(comparisonLogic(operation, key)) === JSON.stringify(logic) ? { operation, key } : undefined;
};

export const comparisonField = (
  { operation, key }: { operation: Comparison; key: string },
  answers: FormAnswer[],
  own: string | undefined,
  onCommit: (logic: unknown) => void
): VNode => (
  <div class="fk-props__compare">
    <select
      class="fk-props__input"
      aria-label={fkT('panel.compare')}
      data-compare=""
      onChange={(event) => onCommit(comparisonLogic((event.target as HTMLSelectElement).value as Comparison, key))}
    >
      {COMPARISONS.map((candidate) => (
        <option value={candidate} selected={candidate === operation}>{fkT(`panel.compare.${candidate}`)}</option>
      ))}
    </select>
    <select
      class="fk-props__input"
      aria-label={fkT('panel.compare.field')}
      data-compare-field=""
      onChange={(event) => onCommit(comparisonLogic(operation, (event.target as HTMLSelectElement).value))}
    >
      {answers.some((answer) => answer.key === key) ? null : <option value={key} selected>{key}</option>}
      {answers
        .filter((answer) => answer.key !== own)
        .map((answer) => (
          <option value={answer.key} selected={answer.key === key}>{answer.label}</option>
        ))}
    </select>
  </div>
);
