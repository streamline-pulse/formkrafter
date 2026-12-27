import { Pressable, Text, TextInput, View } from 'react-native'
import { fkT, measureFamilyOf, measureUnits, measureValue } from '@streamline-pulse/formkrafter-core'
import type { MeasureValue } from '@streamline-pulse/formkrafter-core'
import { createNativeBrick, heldValue } from '../registry.js'
import type { NativeBrick, NativeBrickProps } from '../registry.js'
import { useFkTheme } from '../theme.js'
import { Field } from './field.js'
import { useUnit } from './unit.js'

const required = (props: NativeBrickProps) => props.validations?.some((v) => v.validator === 'required')

// Measure: number + unit picked from the family; the value keeps the base-unit equivalent.
function MeasureControl(props: NativeBrickProps) {
  const theme = useFkTheme()
  const family = measureFamilyOf(props.configs.family)
  const units = measureUnits(family, props.configs.units)
  const value = props.data as MeasureValue | undefined
  const fallback = typeof props.configs.unit === 'string' && units.some((u) => u.id === props.configs.unit) ? String(props.configs.unit) : units[0].id
  const unitOf = (data: unknown) => {
    const measure = data as MeasureValue | undefined
    if (!measure) return undefined
    return units.some((u) => u.id === measure.unit) ? measure.unit : fallback
  }
  const unit = useUnit(props, unitOf, fallback)
  const type = (raw: string) => {
    if (raw.trim() === '') {
      unit.keep()
      return props.onDataChange(undefined)
    }
    const number = Number(raw.replace(',', '.'))
    if (Number.isNaN(number)) return
    props.onDataChange(measureValue(family, number, unit.current()))
  }
  const choose = (next: string) => {
    const held = heldValue(props) as MeasureValue | undefined
    unit.choose(next)
    if (held) props.onDataChange(measureValue(family, held.value, next))
  }
  return (
    <Field label={props.configs.label} error={props.error} required={required(props)}>
      <View style={{ flexDirection: 'row', gap: theme.spacing, alignItems: 'center' }}>
        <TextInput
          value={value?.value === undefined ? '' : String(value.value)}
          editable={!props.disabled}
          keyboardType="decimal-pad"
          placeholder={props.configs.placeholder ? String(props.configs.placeholder) : fkT('measure.value')}
          placeholderTextColor={theme.colorMuted}
          onChangeText={type}
          onBlur={props.onLeave}
          style={{
            flex: 1,
            borderWidth: 1,
            borderColor: props.error ? theme.colorDanger : theme.colorBorder,
            borderRadius: theme.radius,
            paddingHorizontal: theme.spacing,
            paddingVertical: theme.spacing * 0.75,
            color: theme.colorText,
          }}
        />
        <View style={{ flexDirection: 'row', gap: 4 }}>
          {units.map((item) => (
            <Pressable
              key={item.id}
              disabled={props.disabled}
              onPress={() => choose(item.id)}
              style={{
                borderWidth: 1,
                borderColor: item.id === unit.unit ? theme.colorPrimary : theme.colorBorder,
                backgroundColor: item.id === unit.unit ? theme.colorPrimary : 'transparent',
                borderRadius: theme.radius,
                paddingHorizontal: theme.spacing * 0.75,
                paddingVertical: theme.spacing * 0.5,
              }}
            >
              <Text style={{ fontSize: 13, color: item.id === unit.unit ? '#fff' : theme.colorText }}>{item.symbol}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    </Field>
  )
}

export const measureBrick: NativeBrick = createNativeBrick({ type: 'input', id: 'measure', leaves: true, render: (props) => <MeasureControl {...props} /> })
