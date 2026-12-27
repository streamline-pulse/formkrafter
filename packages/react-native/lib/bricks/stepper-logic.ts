import { iterateSchemaBricks, partIsValid } from '@streamline-pulse/formkrafter-core'
import type { BrickSpec } from '@streamline-pulse/formkrafter-core'

export function stepKeys(step: BrickSpec): string[] {
  const keys: string[] = []
  for (const brick of iterateSchemaBricks(step)) {
    if (brick.configs?.key) keys.push(brick.configs.key)
  }
  return keys
}

const wrap = (step: BrickSpec, index: number): BrickSpec =>
  ({
    type: 'panel',
    id: 'step',
    name: 'Step',
    configs: { key: `step_${index}` },
    children: [step],
  }) as BrickSpec

export function stepValid(
  step: BrickSpec,
  index: number,
  form: { dataMap?: Record<string, unknown>; errors?: Record<string, string>; locale?: string },
): boolean {
  return partIsValid(wrap(step, index), stepKeys(step), form)
}
