import {
  ChoiceKeeper,
  UniquenessKeeper,
  collectUniqueChecks,
  defaultFormData,
  expandSpec,
  hasNestedForms,
  iterateBricks,
  iterateSchemaBricks,
  prepareFormData,
  sameValue,
  validateFormData,
} from '@streamline-pulse/formkrafter-core'
import type {
  BrickSpec,
  ValidationResult,
} from '@streamline-pulse/formkrafter-core'

export interface FormEngineSnapshot {
  data: Record<string, unknown>
  errors: Record<string, string>
  spec: BrickSpec
  expanding: boolean
  expandError?: string
  validationEpoch: number
}

export interface FormEngineCallbacks {
  onDataChange?: (
    data: Record<string, unknown>,
    isValid: boolean,
    errors: Record<string, string>,
  ) => void
  onSubmit?: (
    data: Record<string, unknown>,
    isValid: boolean,
    errors: Record<string, string>,
  ) => void
  onValidityChange?: (valid: boolean, errors: Record<string, string>) => void
}

export interface FormEngineOptions extends FormEngineCallbacks {
  spec: BrickSpec
  data?: Record<string, unknown>
  context?: Record<string, unknown>
  locale?: string
  /** A form that is only read shows the answers as they were given. */
  readOnly?: boolean
}

export class FormEngine {
  callbacks: FormEngineCallbacks

  private spec: BrickSpec
  private locale?: string
  private readOnly?: boolean
  private context?: Record<string, unknown>
  private data: Record<string, unknown>
  private touched: Record<string, boolean> = {}
  /** The fields of the steps that could not be left. */
  private checked = new Set<string>()
  private expandedSpec?: BrickSpec
  private expanding = false
  private expandError?: string
  private validationEpoch = 0
  private validationCache?: ValidationResult

  private listeners = new Set<() => void>()

  private lastValidity?: string

  private emitValidity(valid?: boolean, errors?: Record<string, string>): void {
    if (!this.callbacks.onValidityChange) return

    const verdict =
      valid === undefined || errors === undefined
        ? this.runValidation()
        : { valid, errors }
    const signature = `${verdict.valid}|${Object.keys(verdict.errors).sort().join(',')}`
    if (signature === this.lastValidity) return

    this.lastValidity = signature
    this.callbacks.onValidityChange(verdict.valid, verdict.errors)
  }

  private seeded(data?: Record<string, unknown>): Record<string, unknown> {
    this.cleared = new Set()
    return this.settled({ ...defaultFormData(this.effectiveSpec()), ...data })
  }

  /** The hidden fields this form emptied: shown again, they start again. */
  private cleared = new Set<string>()

  /** The answers once the calculated fields and the hidden ones have followed a change. */
  private settled(
    data: Record<string, unknown>,
    before?: Record<string, unknown>,
    tidy = false,
  ): Record<string, unknown> {
    if (this.readOnly || !this.effectiveSpec()) return data
    return prepareFormData(this.effectiveSpec(), data, {
      context: this.context,
      filling: { before, cleared: this.cleared, tidy },
    })
  }

  private snapshot!: FormEngineSnapshot

  constructor(options: FormEngineOptions) {
    this.spec = options.spec
    this.locale = options.locale
    this.context = options.context
    this.readOnly = options.readOnly
    this.data = this.seeded(options.data)
    this.callbacks = {
      onDataChange: options.onDataChange,
      onSubmit: options.onSubmit,
      onValidityChange: options.onValidityChange,
    }
    this.rebuildSnapshot()
    this.emitValidity()
    void this.runExpansion()
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getSnapshot = (): FormEngineSnapshot => this.snapshot

  setSpec(spec: BrickSpec): void {
    if (spec === this.spec) return
    this.spec = spec
    this.validationCache = undefined
    this.notify()
    void this.runExpansion()
  }

  setLocale(locale?: string): void {
    if (locale === this.locale) return
    this.locale = locale
    this.validationCache = undefined
    this.notify()
  }

  setReadOnly(readOnly?: boolean): void {
    if (readOnly === this.readOnly) return
    this.readOnly = readOnly
    this.data = this.settled(this.data, this.data)
    this.validationCache = undefined
    this.notify()
  }

  /**
   * What the host adds to the answers. The country chosen beside the form changes the lists of the
   * form as an answer does; the one that comes with saved answers, set in the same turn, changes nothing.
   */
  setContext(context?: Record<string, unknown>): void {
    if (context === this.context) return
    this.uniqueness.forget()
    const before = this.scope()
    const loads = this.loads
    this.context = context
    this.data = this.settled(this.data, this.data)
    // The limits and the rules read it too.
    this.validationCache = undefined
    this.notify()
    queueMicrotask(() => {
      if (this.loads === loads) this.choices.changed(before, this.scope())
    })
  }

  private loads = 0

  // The rows of a grid keep their own choices: see the data-grid brick.
  private choices = new ChoiceKeeper({
    bricks: () => iterateSchemaBricks(this.effectiveSpec()),
    scope: () => this.scope(),
    write: (patch) => this.write(patch),
  })

  private scope(): Record<string, unknown> {
    return this.context ? { ...this.data, ...this.context } : this.data
  }

  /** Waits for the choices whose list changed to be compared with it. */
  settleChoices(): Promise<void> {
    return this.choices.settle()
  }

  private uniqueness = new UniquenessKeeper({
    checks: () => collectUniqueChecks(this.effectiveSpec(), this.data, this.locale, this.context),
    context: () => this.context,
    onAnswer: () => {
      this.validationCache = undefined
      this.notify()
      this.emitValidity()
    },
  })

  /** Waits for the host to say which unique answers are already taken. */
  settleUnique(): Promise<void> {
    return this.effectiveSpec() ? this.uniqueness.settle() : Promise.resolve()
  }

  setData(data?: Record<string, unknown>): void {
    const before = this.data
    this.loads++
    // A host that hands back what it was just told loads nothing: what was emptied stays empty.
    this.data = sameValue(data, this.publicData()) ? { ...before, ...data } : this.seeded(data)
    this.choices.loaded(before, this.data)
    this.validationCache = undefined
    this.notify()
  }

  /** `shows` is false while the errors of a field wait for it to be left, or for the form to be sent. */
  setValues(partial: Record<string, unknown>, shows = true): void {
    if (shows) for (const key of Object.keys(partial)) this.touched[key] = true
    this.write(partial)
  }

  /** A field was left: texts are tidied, unique answers looked up, and the errors of `keys` show. */
  leave(keys: string[] = []): void {
    for (const key of keys) this.touched[key] = true
    if (this.settled(this.data, this.data, true) !== this.data) this.write({}, true)
    else if (keys.length) this.notify()
    void this.settleUnique()
  }

  private write(partial: Record<string, unknown>, tidy = false): void {
    const before = this.scope()
    this.data = this.settled({ ...this.data, ...partial }, this.data, tidy)
    this.choices.changed(before, this.scope())
    this.validationCache = undefined

    const { valid, errors } = this.runValidation()
    this.notify()
    this.callbacks.onDataChange?.(this.publicData(), valid, errors)
    this.emitValidity(valid, errors)
  }

  /** A step could not be left: its errors show, those of its rows included. */
  touch(keys: string[]): void {
    for (const key of keys) {
      this.touched[key] = true
      this.checked.add(key)
    }
    this.notify()
  }

  /** True when every row of this table shows its errors. */
  isChecked(key?: string): boolean {
    return this.validationEpoch > 0 || (key !== undefined && this.checked.has(key))
  }

  validate(): ValidationResult {
    if (!this.effectiveSpec()) return { valid: true, errors: {} }
    for (const { brick } of iterateBricks(this.effectiveSpec())) {
      const key = brick.configs?.key
      if (key) this.touched[key] = true
    }
    this.validationEpoch++
    this.data = this.settled(this.data, this.data, true)
    this.validationCache = undefined

    const result = this.runValidation()
    this.notify()
    this.callbacks.onDataChange?.(this.publicData(), result.valid, result.errors)
    this.emitValidity(result.valid, result.errors)
    return result
  }

  submit(): ValidationResult {
    const result = this.validate()
    this.callbacks.onSubmit?.(this.publicData(), result.valid, result.errors)
    return result
  }

  effectiveSpec(): BrickSpec {
    return this.expandedSpec ?? this.spec
  }

  publicData(): Record<string, unknown> {
    return Object.fromEntries(
      Object.entries(this.data).filter(([key]) => !key.startsWith('_')),
    )
  }

  currentLocale(): string | undefined {
    return this.locale
  }

  private async runExpansion(): Promise<void> {
    this.expandError = undefined

    if (!this.spec || !hasNestedForms(this.spec)) {
      this.expandedSpec = undefined
      this.notify()
      return
    }

    const source = this.spec
    this.expanding = true
    this.notify()

    try {
      const expanded = await expandSpec(source)
      if (this.spec === source) {
        this.expandedSpec = expanded
        this.data = this.seeded(this.data)
      }
    } catch (error) {
      if (this.spec === source) {
        this.expandedSpec = undefined
        this.expandError = error instanceof Error ? error.message : String(error)
      }
    } finally {
      if (this.spec === source) {
        this.expanding = false
        this.notify()
      }
    }
  }

  private runValidation(): ValidationResult {
    if (!this.effectiveSpec()) return { valid: true, errors: {} }

    if (!this.validationCache) {
      const result = validateFormData(this.effectiveSpec(), this.data, this.locale, this.context)
      const errors = { ...this.uniqueness.errors(), ...result.errors }
      this.validationCache = { ...result, valid: Object.keys(errors).length === 0, errors }
    }
    return this.validationCache
  }

  private visibleErrors(): Record<string, string> {
    const errors: Record<string, string> = {}
    for (const [key, message] of Object.entries(this.runValidation().errors)) {
      // Those of a row wait in its table, which knows the cells filled in.
      if (this.touched[key] || key.includes('[')) errors[key] = message
    }
    return errors
  }

  private rebuildSnapshot(): void {
    this.snapshot = {
      data: this.data,
      errors: this.visibleErrors(),
      spec: this.effectiveSpec(),
      expanding: this.expanding,
      expandError: this.expandError,
      validationEpoch: this.validationEpoch,
    }
  }

  private notify(): void {
    this.rebuildSnapshot()
    for (const listener of this.listeners) listener()
  }
}
