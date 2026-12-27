import { Text, View } from 'react-native'
import { dayOf, defaultValidationMessage, fkT } from '@streamline-pulse/formkrafter-core'
import { createNativeBrick, heldValue } from '../registry.js'
import type { NativeBrick, NativeBrickProps } from '../registry.js'
import { useFkTheme } from '../theme.js'
import { DayField } from './calendar.js'
import { Field } from './field.js'

const required = (props: NativeBrickProps) => props.validations?.some((v) => v.validator === 'required')

type Picked = { id: string; start: string; end: string }

// No native calendar: the slot picked on the web is shown read-only.
function AppointmentControl(props: NativeBrickProps) {
  const theme = useFkTheme()
  const value = props.data as Picked | undefined
  return (
    <Field label={props.configs.label} error={props.error} required={required(props)}>
      <Text style={{ fontSize: 14, color: value ? theme.colorText : theme.colorMuted }}>
        {value ? `${value.start.slice(0, 10)} · ${value.start.slice(11, 16)}–${value.end.slice(11, 16)}` : fkT('slots.none')}
      </Text>
    </Field>
  )
}

type Range = { from?: string; to?: string }

function DateRangeControl(props: NativeBrickProps) {
  const theme = useFkTheme()
  const value = (props.data ?? {}) as Range
  const update = (patch: Range) => {
    const next = { ...(heldValue(props) as Range | undefined), ...patch }
    props.onDataChange(!next.from && !next.to ? undefined : next)
  }
  const input = (key: 'from' | 'to', label: string) => (
    <View style={{ flex: 1, gap: 4 }}>
      <Text style={{ fontSize: 12, color: theme.colorMuted }}>{label}</Text>
      <DayField
        value={value[key]}
        label={[props.configs.label, label].filter(Boolean).join(', ')}
        // The end never comes before the start: the days it leaves are not to be chosen.
        validations={
          key === 'to' && dayOf(value.from) !== undefined
            ? [
                ...(props.validations ?? []),
                { validator: 'earliest', value: value.from, message: defaultValidationMessage('dateRange', props.locale) },
              ]
            : props.validations
        }
        dataMap={props.dataMap}
        locale={props.locale}
        disabled={props.disabled}
        invalid={!!props.error}
        clearable
        onChange={(day) => update({ [key]: day })}
      />
    </View>
  )
  return (
    <Field label={props.configs.label} error={props.error} required={required(props)}>
      <View style={{ flexDirection: 'row', gap: theme.spacing }}>
        {input('from', fkT('range.from'))}
        {input('to', fkT('range.to'))}
      </View>
    </Field>
  )
}

export const appointmentBrick: NativeBrick = createNativeBrick({ type: 'input', id: 'appointment', render: (props) => <AppointmentControl {...props} /> })
export const dateRangeBrick: NativeBrick = createNativeBrick({ type: 'input', id: 'date-range', render: (props) => <DateRangeControl {...props} /> })
