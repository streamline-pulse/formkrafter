import {
  ChoiceKeeper,
  defaultFormData,
  expandSpec,
  getAffectedProperties,
  hasNestedForms,
  iterateBricks,
  iterateSchemaBricks,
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
}

export class FormEngine {
  callbacks: FormEngineCallbacks

  private spec: BrickSpec
  private locale?: string
  private context?: Record<string, unknown>
  private data: Record<string, unknown>
  private touched: Record<string, boolean> = {}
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
    return { ...defaultFormData(this.expandedSpec ?? this.spec), ...data }
  }
  private snapshot!: FormEngineSnapshot

  constructor(options: FormEngineOptions) {
    this.spec = options.spec
    this.locale = options.locale
    this.context = options.context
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

  /**
   * What the host adds to the answers. The country chosen beside the form changes the lists of the
   * form as an answer does; the one that comes with saved answers, set in the same turn, changes nothing.
   */
  setContext(context?: Record<string, unknown>): void {
    if (context === this.context) return
    const before = this.scope()
    const loads = this.loads
    this.context = context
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

  setData(data?: Record<string, unknown>): void {
    const before = this.data
    this.loads++
    this.data = this.seeded(data)
    this.choices.loaded(before, this.data)
    this.validationCache = undefined
    this.notify()
  }

  setValues(partial: Record<string, unknown>): void {
    for (const key of Object.keys(partial)) this.touched[key] = true
    this.write(partial)
  }

  private write(partial: Record<string, unknown>): void {
    const before = this.scope()
    this.data = this.applyValueEffects({ ...this.data, ...partial })
    this.choices.changed(before, this.scope())
    this.validationCache = undefined

    const { valid, errors } = this.runValidation()
    this.notify()
    this.callbacks.onDataChange?.(this.publicData(), valid, errors)
    this.emitValidity(valid, errors)
  }

  touch(keys: string[]): void {
    for (const key of keys) this.touched[key] = true
    this.notify()
  }

  validate(): ValidationResult {
    if (!this.effectiveSpec()) return { valid: true, errors: {} }
    for (const { brick } of iterateBricks(this.effectiveSpec())) {
      const key = brick.configs?.key
      if (key) this.touched[key] = true
    }
    this.validationEpoch++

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

  private applyValueEffects(
    data: Record<string, unknown>,
  ): Record<string, unknown> {
    let result = data
    if (!this.effectiveSpec()) return result

    for (const { brick } of iterateBricks(this.effectiveSpec())) {
      const key = brick.configs?.key
      if (!key || !brick.rules?.length) continue

      const affected = getAffectedProperties(brick.rules, { ...result, ...this.context })
      if (affected.value !== undefined && result[key] !== affected.value) {
        result = { ...result, [key]: affected.value }
      }
    }

    return result
  }

  private runValidation(): ValidationResult {
    if (!this.effectiveSpec()) return { valid: true, errors: {} }

    this.validationCache ??= validateFormData(
      this.effectiveSpec(),
      this.data,
      this.locale,
      this.context,
    )
    return this.validationCache
  }

  private visibleErrors(): Record<string, string> {
    const errors: Record<string, string> = {}
    for (const [key, message] of Object.entries(this.runValidation().errors)) {
      if (this.touched[key]) errors[key] = message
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
