import { Component, Event, Prop, State, h } from '@stencil/core';
import type { EventEmitter } from '@stencil/core';
import { services, valueRefusal } from '@streamline-pulse/formkrafter-core';
import type { UploadedFile, Validation } from '@streamline-pulse/formkrafter-core';
import { fkT, fkTOr } from '../../i18n/i18n';

@Component({
  tag: 'fk-file-input',
  styleUrl: 'fk-file-input.css',
  scoped: true,
})
export class FkFileInput {
  @Prop() value?: UploadedFile | UploadedFile[];
  /** Reads the value the form holds now, ahead of `value` until the next render. */
  @Prop() currentValue?: () => unknown;
  @Prop() disabled = false;
  @Prop() validations?: Validation[];
  @Prop() configs?: Record<string, unknown>;
  @Prop() locale?: string;
  @Prop() uploadUrl?: string;
  @Prop() multiple = false;

  @Event() fileValueChange!: EventEmitter<
    UploadedFile | UploadedFile[] | undefined
  >;

  @State() pending: { key: string; name: string; size: number }[] = [];
  @State() removingUrl?: string;
  @State() uploadError?: string;

  private inputEl?: HTMLInputElement;

  private get uploading(): boolean {
    return this.pending.length > 0;
  }

  private get files(): UploadedFile[] {
    return this.listOf(this.value);
  }

  private listOf(value?: UploadedFile | UploadedFile[]): UploadedFile[] {
    if (Array.isArray(value)) return value;
    return value ? [value] : [];
  }

  // The list may have changed while a file was sent, or since the last render.
  private heldFiles(): UploadedFile[] | undefined {
    return this.currentValue
      ? this.listOf(this.currentValue() as UploadedFile | UploadedFile[] | undefined)
      : undefined;
  }

  private emitFiles(files: UploadedFile[]) {
    if (this.multiple) {
      this.fileValueChange.emit(files.length ? files : undefined);
    } else {
      this.fileValueChange.emit(files[0]);
    }
  }

  private formatSize(size: number): string {
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  }

  private handleFile = async (event: globalThis.Event) => {
    const input = event.target as HTMLInputElement;
    const selected = Array.from(input.files ?? []);
    if (!selected.length) return;

    // A file that would be refused is not sent.
    const refusals = selected.map((file) =>
      valueRefusal(
        { validations: this.validations, configs: this.configs },
        ['fileTypes', 'maxFileSize'],
        { name: file.name, type: file.type, size: file.size },
        this.locale
      )
    );
    const allowed = selected.filter((_, index) => refusals[index] === undefined);
    const chosen = this.multiple ? allowed : allowed.slice(0, 1);
    this.uploadError =
      selected.flatMap((file, index) => (refusals[index] === undefined ? [] : [`${file.name} — ${refusals[index]}`])).join('\n') ||
      undefined;
    if (!chosen.length) {
      input.value = '';
      return;
    }
    const stamp = Date.now();
    this.pending = chosen.map((file, index) => ({
      key: `${stamp}:${index}`,
      name: file.name,
      size: file.size,
    }));

    const kept = this.multiple ? [...this.files] : [];
    try {
      for (const [index, file] of chosen.entries()) {
        const uploaded = await services.fileUploadService.upload(file, { url: this.uploadUrl });
        kept.push(uploaded);
        this.pending = this.pending.filter((item) => item.key !== `${stamp}:${index}`);
        const held = this.multiple ? this.heldFiles() : undefined;
        this.emitFiles(held ? [...held, uploaded] : [...kept]);
      }
    } catch (error) {
      this.uploadError =
        error instanceof Error ? error.message : String(error);
    } finally {
      this.pending = [];
      input.value = '';
    }
  };

  private handleRemove = async (file: UploadedFile) => {
    this.removingUrl = file.url;
    this.uploadError = undefined;

    try {
      await services.fileUploadService.remove?.(file, { url: this.uploadUrl });
    } catch (error) {
      this.uploadError = error instanceof Error ? error.message : String(error);
    } finally {
      this.removingUrl = undefined;
      this.emitFiles((this.heldFiles() ?? this.files).filter((item) => item !== file));
    }
  };

  private renderFile(file: UploadedFile) {
    const removing = this.removingUrl !== undefined && this.removingUrl === file.url;

    return (
      <div class="fk-file__selected" key={`${file.url}:${file.name}`}>
        <span class="fk-file__icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
          </svg>
        </span>
        <span class="fk-file__meta">
          <span class="fk-file__name" title={file.name}>
            {file.name}
          </span>
          <span class="fk-file__size">{this.formatSize(file.size)}</span>
        </span>
        <button
          type="button"
          class="fk-file__remove"
          title={fkT('file.remove')}
          disabled={this.disabled || removing}
          onClick={(event) => {
            event.preventDefault();
            void this.handleRemove(file);
          }}
        >
          {removing ? '…' : '✕'}
        </button>
      </div>
    );
  }

  private renderPending(item: { key: string; name: string; size: number }) {
    return (
      <div class="fk-file__selected fk-file__selected--pending" key={item.key} aria-busy="true">
        <span class="fk-file__spinner" aria-hidden="true" />
        <span class="fk-file__meta">
          <span class="fk-file__name" title={item.name}>
            {item.name}
          </span>
          <span class="fk-file__size">
            {this.formatSize(item.size)} · {fkT('file.uploading')}
          </span>
        </span>
      </div>
    );
  }

  private accepted(): string | undefined {
    const types = this.validations?.find(({ validator }) => validator === 'fileTypes')?.value;
    return (this.configs?.accept as string) || (typeof types === 'string' ? types : undefined);
  }

  render() {
    const files = this.files;
    const showChoose = this.multiple || (files.length === 0 && !this.uploading);

    return (
      <div class="fk-file">
        {files.map((file) => this.renderFile(file))}
        {this.pending.map((item) => this.renderPending(item))}

        {showChoose ? (
          <button
            type="button"
            class="fk-file__choose"
            disabled={this.disabled || this.uploading}
            onClick={(event) => {
              event.preventDefault();
              this.inputEl?.click();
            }}
          >
            {this.multiple && (files.length || this.uploading)
              ? fkTOr('file.addAnother', '+ Add a file')
              : fkT('file.choose')}
          </button>
        ) : null}

        <input
          class="fk-file__native"
          type="file"
          accept={this.accepted()}
          multiple={this.multiple}
          disabled={this.disabled}
          ref={(element) => (this.inputEl = element)}
          onChange={this.handleFile}
        />

        {this.uploadError ? (
          <span class="fk-field__error fk-file__error" role="alert">
            {this.uploadError}
          </span>
        ) : null}
      </div>
    );
  }
}
