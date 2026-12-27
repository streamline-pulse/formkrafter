import { Text } from 'react-native'
import type { ReactNode } from 'react'
import {
  checkedWhen,
  effectiveValidations,
  getAffectedProperties,
  getBrickData,
  isCalculated,
  resolveLocalizedRecord,
  wrapBrickData,
} from '@streamline-pulse/formkrafter-core'
import type { BrickSpec, FieldAnnotation } from '@streamline-pulse/formkrafter-core'
import { getNativeBrick } from '../registry.js'
import type { FormEngine } from '../engine/form-engine.js'
import { FieldReviewContext } from './review-context.js'

export interface RenderBrickOptions {
  spec: BrickSpec
  scope: Record<string, unknown>
  /** Reads the data its owner (the form, or a grid row) holds now, ahead of `scope` until the next render. */
  readScope?: () => Record<string, unknown> | undefined
  context?: Record<string, unknown>
  errors: Record<string, string>
  locale?: string
  engine: FormEngine
  disabled?: boolean
  children?: ReactNode
  /** `shows` is false while the errors of the field wait for it to be left, or for the form to be sent. */
  onValue: (patch: Record<string, unknown>, shows: boolean) => void
  onLeave?: (key: string, shows: boolean) => void
  /** Every error of the rows shows. */
  checked?: boolean
  missingColor: string
  annotation?: FieldAnnotation
  note?: FieldAnnotation
  review?: { value: FieldAnnotation; onChange: (next: FieldAnnotation) => void }
}

export function renderBrick(options: RenderBrickOptions): ReactNode {
  const { spec, scope, context, errors, locale, engine } = options
  const dataMap = context ? { ...scope, ...context } : scope

  const brick = getNativeBrick(spec.type, spec.id)
  if (!brick) {
    return (
      <Text style={{ color: options.missingColor }}>
        {`Brick ${spec.type}:${spec.id} has no native renderer`}
      </Text>
    )
  }

  const affected = getAffectedProperties(spec.rules, dataMap)
  if (affected.hidden === true) return null

  const key = spec.configs?.key

  const when = checkedWhen(spec, engine.effectiveSpec())
  const { annotation, note, review } = options
  const rendered = brick.render({
    spec,
    configs: resolveLocalizedRecord(spec.configs, locale) ?? {},
    locale,
    data: getBrickData(spec, scope),
    currentData: () => getBrickData(spec, options.readScope ? options.readScope() : scope),
    dataMap,
    validations: effectiveValidations(spec, affected.required),
    error: key ? errors[key] : undefined,
    errors,
    checked: options.checked,
    disabled: options.disabled === true || affected.disabled === true || isCalculated(spec),
    engine,
    children: options.children,
    onDataChange: (value) => {
      const wrapped = wrapBrickData(spec, value)
      if (wrapped !== undefined) options.onValue(wrapped, when === 'change' || (when === 'blur' && !brick.leaves))
    },
    onLeave: () => {
      if (key) options.onLeave?.(key, when === 'blur')
    },
    annotation,
    note,
    review,
  })

  // Always provided, even empty: a field never inherits its parent's review.
  return (
    <FieldReviewContext.Provider value={{ annotation, note, review }}>
      {rendered}
    </FieldReviewContext.Provider>
  )
}
