import type { ReactNode } from 'react'
import type { BrickSpec, FieldAnnotation, Validation } from '@streamline-pulse/formkrafter-core'
import type { FormEngine } from './engine/form-engine.js'

export interface NativeBrickProps {
  spec: BrickSpec
  configs: Record<string, unknown>
  data: unknown
  /**
   * The value of the brick now. `data` is the value it was rendered with: a second change can come
   * before the next render, or an answer long after it. A brick that builds its new value from the
   * previous one starts from this one, or it undoes the changes made since.
   */
  currentData?: () => unknown
  dataMap: Record<string, unknown>
  validations?: Validation[]
  error?: string
  /** The errors shown in the form, by key; those of a row are keyed `items[0].code`. */
  errors?: Record<string, string>
  /** True when the form was sent, or the step left: every error of the rows shows. */
  checked?: boolean
  disabled: boolean
  locale?: string
  engine: FormEngine
  children?: ReactNode
  onDataChange: (value: unknown) => void
  /** To call when the focus leaves the field, by a brick marked `leaves`. */
  onLeave?: () => void
  /** A reviewer's note on this field, shown under the control. */
  annotation?: FieldAnnotation
  /** An earlier review's verdict, shown as a reminder. */
  note?: FieldAnnotation
  /** Present in review mode: the controls to flag the field and comment it. */
  review?: { value: FieldAnnotation; onChange: (next: FieldAnnotation) => void }
}

export interface NativeBrick {
  type: string
  id: string
  /** True when the brick calls `onLeave`; the others are left as soon as an answer is chosen. */
  leaves?: boolean
  render: (props: NativeBrickProps) => ReactNode
}

/** What a brick that builds its new value from the previous one starts from (see `currentData`). */
export const heldValue = (props: NativeBrickProps): unknown =>
  props.currentData ? props.currentData() : props.data

/** The same, for a brick whose value is a list. */
export const heldList = <T = string>(props: NativeBrickProps): T[] => {
  const value = heldValue(props)
  return Array.isArray(value) ? (value as T[]) : []
}

export const createNativeBrick = (brick: NativeBrick): NativeBrick => brick

const REGISTRY_KEY = Symbol.for('formkrafter.native.registry')
const globalStore = globalThis as unknown as Record<
  symbol,
  Map<string, NativeBrick> | undefined
>
const registry = (globalStore[REGISTRY_KEY] ??= new Map())

const keyOf = (type: string, id: string): string => `${type}:${id}`

export function registerNativeBrick(brick: NativeBrick): void {
  registry.set(keyOf(brick.type, brick.id), brick)
}

export function registerNativeBricks(bricks: NativeBrick[]): void {
  for (const brick of bricks) registerNativeBrick(brick)
}

export function getNativeBrick(type: string, id: string): NativeBrick | undefined {
  return registry.get(keyOf(type, id))
}
