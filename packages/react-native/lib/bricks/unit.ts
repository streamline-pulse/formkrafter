import { useEffect, useRef, useState } from 'react'
import { heldValue } from '../registry.js'
import type { NativeBrickProps } from '../registry.js'

/**
 * The unit of a number: the currency of an amount, the unit of a measure. The value exists once
 * the number is typed; a unit chosen before that, or left when the number is cleared, is kept
 * here, so the unit on screen is always the one that will be stored.
 */
export function useUnit(
  props: NativeBrickProps,
  unitOf: (value: unknown) => string | undefined,
  fallback: string,
) {
  const [chosen, setChosen] = useState<string>()
  // Read at once by a number typed before the next render.
  const latest = useRef<string>(undefined)
  const cleared = useRef(false)
  const had = useRef(false)

  const choose = (unit?: string) => {
    latest.current = unit
    setChosen(unit)
  }
  const current = () => unitOf(heldValue(props)) ?? latest.current ?? fallback

  // A value the host took away takes its unit with it; one the person cleared leaves it.
  const has = props.data !== undefined && props.data !== null
  useEffect(() => {
    if (had.current && !has && !cleared.current) {
      latest.current = undefined
      setChosen(undefined)
    }
    had.current = has
    if (has) cleared.current = false
  }, [has])

  return {
    unit: unitOf(props.data) ?? chosen ?? fallback,
    current,
    choose,
    /** To call when the person clears the number. */
    keep: () => {
      cleared.current = true
      choose(current())
    },
  }
}
