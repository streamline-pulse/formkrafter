import { Component, Event, Prop, State, Watch, h } from '@stencil/core';
import type { EventEmitter } from '@stencil/core';
import { collectTranslatableTexts, services } from '@streamline-pulse/formkrafter-core';
import type { BrickSpec, TranslatableText } from '@streamline-pulse/formkrafter-core';
import { fkT } from '../../i18n/i18n';

export interface TranslationApplyDetail {
  sourceLocale: string;
  targetLocale: string;
  /** Only the texts the person kept, as they left them. */
  entries: Array<{ pointer: string; text: string }>;
}

interface Row {
  text: TranslatableText;
  proposal: string;
  keep: boolean;
}

/**
 * The translation of a spec proposed by `services.translationService`, to review: the source
 * and the proposal side by side, each kept (as is or corrected) or refused. Nothing is
 * written here: `translationApply` gives the kept texts to the builder.
 */
@Component({
  tag: 'fk-translation-review',
  styleUrl: 'fk-translation-review.css',
  scoped: true,
})
export class FkTranslationReview {
  @Prop() spec?: BrickSpec;
  @Prop() sourceLocale!: string;
  @Prop() targetLocale!: string;
  @Prop() sourceName?: string;
  @Prop() targetName?: string;
  @Prop() targetDir?: 'ltr' | 'rtl';
  // Re-renders the texts when the chrome language changes.
  @Prop() locale?: string;

  @Event() translationApply!: EventEmitter<TranslationApplyDetail>;
  @Event() translationCancel!: EventEmitter<void>;

  @State() rows: Row[] = [];
  @State() loading = true;
  @State() error?: string;

  private asked = 0;
  private choiceName = `keep-${Math.random().toString(36).slice(2)}`;

  componentWillLoad() {
    void this.propose();
  }

  @Watch('targetLocale')
  @Watch('sourceLocale')
  onLocalesChange() {
    void this.propose();
  }

  private async propose() {
    const asked = ++this.asked;
    const texts = collectTranslatableTexts(this.spec, this.sourceLocale, this.targetLocale);
    this.error = undefined;
    this.rows = [];
    if (texts.length === 0) {
      this.loading = false;
      return;
    }
    const service = services.translationService;
    if (!service) {
      this.loading = false;
      this.error = fkT('translate.failed', { message: 'no translation service' });
      return;
    }
    this.loading = true;
    try {
      const { proposals } = await service.propose({
        sourceLocale: this.sourceLocale,
        targetLocale: this.targetLocale,
        texts,
      });
      if (asked !== this.asked) return;
      const byPointer = new Map(
        (proposals ?? [])
          .filter((p) => p && typeof p.pointer === 'string' && typeof p.text === 'string')
          .map((p) => [p.pointer, p.text])
      );
      this.rows = texts
        .filter((text) => byPointer.has(text.pointer))
        .map((text) => ({ text, proposal: byPointer.get(text.pointer)!, keep: true }));
      if (this.rows.length === 0) this.error = fkT('translate.empty');
    } catch (error) {
      if (asked !== this.asked) return;
      this.error = fkT('translate.failed', {
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      if (asked === this.asked) this.loading = false;
    }
  }

  private update(index: number, patch: Partial<Row>) {
    this.rows = this.rows.map((row, at) => (at === index ? { ...row, ...patch } : row));
  }

  private apply = () => {
    const entries = this.rows
      .filter((row) => row.keep && row.proposal.trim() !== '')
      .map((row) => ({ pointer: row.text.pointer, text: row.proposal }));
    this.translationApply.emit({
      sourceLocale: this.sourceLocale,
      targetLocale: this.targetLocale,
      entries,
    });
  };

  render() {
    const source = this.sourceName ?? this.sourceLocale.toUpperCase();
    const target = this.targetName ?? this.targetLocale.toUpperCase();
    const kept = this.rows.filter((row) => row.keep).length;

    return (
      <section class="fk-translate" data-translation-review="">
        <header class="fk-translate__head">
          <strong>{fkT('translate.title', { language: target })}</strong>
          <span class="fk-translate__hint">{fkT('translate.hint')}</span>
        </header>

        {this.loading ? <p class="fk-translate__status">{fkT('translate.loading')}</p> : null}
        {this.error ? <p class="fk-translate__status fk-translate__status--error">{this.error}</p> : null}

        {this.rows.length > 0 ? (
          <table class="fk-translate__table">
            <thead>
              <tr>
                <th></th>
                <th>{fkT('translate.source', { language: source })}</th>
                <th>{fkT('translate.proposal', { language: target })}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {this.rows.map((row, index) => (
                <tr
                  class={{ 'fk-translate__row': true, 'fk-translate__row--refused': !row.keep }}
                  data-pointer={row.text.pointer}
                >
                  <td class="fk-translate__what">
                    <span>{row.text.brick}</span>
                    <small>{fkT(`translate.kind.${row.text.kind}`)}</small>
                  </td>
                  <td class="fk-translate__source" lang={this.sourceLocale}>
                    {row.text.source}
                  </td>
                  <td>
                    <textarea
                      class="fk-translate__input"
                      lang={this.targetLocale}
                      dir={this.targetDir}
                      disabled={!row.keep}
                      value={row.proposal}
                      onInput={(event) =>
                        this.update(index, { proposal: (event.target as HTMLTextAreaElement).value })
                      }
                    />
                    {row.text.current ? (
                      <small class="fk-translate__current">
                        {fkT('translate.current', { text: row.text.current })}
                      </small>
                    ) : null}
                  </td>
                  <td class="fk-translate__choice">
                    <label>
                      <input
                        type="radio"
                        name={`${this.choiceName}-${index}`}
                        checked={row.keep}
                        data-keep=""
                        onChange={() => this.update(index, { keep: true })}
                      />
                      {fkT('translate.keep')}
                    </label>
                    <label>
                      <input
                        type="radio"
                        name={`${this.choiceName}-${index}`}
                        checked={!row.keep}
                        data-refuse=""
                        onChange={() => this.update(index, { keep: false })}
                      />
                      {fkT('translate.refuse')}
                    </label>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}

        <footer class="fk-translate__actions">
          <button type="button" class="fk-translate__button" data-cancel="" onClick={() => this.translationCancel.emit()}>
            {fkT('translate.cancel')}
          </button>
          <button
            type="button"
            class="fk-translate__button fk-translate__button--primary"
            data-apply=""
            disabled={this.loading || kept === 0}
            onClick={this.apply}
          >
            {fkT('translate.apply')}
          </button>
        </footer>
      </section>
    );
  }
}
