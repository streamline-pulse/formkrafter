import { createElement, useState } from 'react'
import { Platform, Pressable, Text, View } from 'react-native'
import DateTimePicker from '@react-native-community/datetimepicker'
import type { DateTimePickerEvent } from '@react-native-community/datetimepicker'
import { dayRules, fkT } from '@streamline-pulse/formkrafter-core'
import { createNativeBrick, registerNativeBricks } from './registry.js'
import type { NativeBrick, NativeBrickProps } from './registry.js'
import { useFkTheme } from './theme.js'
import { DayField } from './bricks/calendar.js'
import { Field } from './bricks/field.js'

const pad = (n: number): string => String(n).padStart(2, '0')
const formatTime = (at: Date): string => `${pad(at.getHours())}:${pad(at.getMinutes())}`

const parseTime = (text: string): Date => {
  const at = new Date()
  const [hours, minutes] = text.split(':').map(Number)
  if (Number.isFinite(hours) && Number.isFinite(minutes)) at.setHours(hours, minutes, 0, 0)
  return at
}

const labelOf = (props: NativeBrickProps) => (props.configs.label ? String(props.configs.label) : undefined)
const isRequired = (props: NativeBrickProps) => props.validations?.some((v) => v.validator === 'required') === true
const placeholderOf = (props: NativeBrickProps) =>
  props.configs.placeholder ? String(props.configs.placeholder) : undefined

interface TimeFieldProps {
  value: string
  label?: string
  placeholder?: string
  open: boolean
  setOpen: (open: boolean) => void
  min?: string
  max?: string
  disabled: boolean
  invalid: boolean
  onChange: (time: string) => void
  /** The picker was closed without a choice. */
  onDismiss?: () => void
}

function TimeField(props: TimeFieldProps) {
  const theme = useFkTheme()
  const [spinning, setSpinning] = useState<Date>()

  if (Platform.OS === 'web') {
    return createElement('input', {
      type: 'time',
      value: props.value,
      min: props.min,
      max: props.max,
      disabled: props.disabled,
      'aria-label': props.label,
      onChange: (event: { target: { value: string } }) => props.onChange(event.target.value),
      style: {
        boxSizing: 'border-box',
        width: '100%',
        border: `1px solid ${props.invalid ? theme.colorDanger : theme.colorBorder}`,
        borderRadius: theme.radius,
        background: theme.colorSurface,
        color: theme.colorText,
        padding: `${theme.spacing * 1.25}px ${theme.spacing * 1.5}px`,
        font: 'inherit',
        fontSize: 15,
        opacity: props.disabled ? 0.6 : 1,
      },
    })
  }

  const shown = spinning ?? parseTime(props.value)
  const close = () => {
    setSpinning(undefined)
    props.setOpen(false)
  }
  const onPick = (event: DateTimePickerEvent, picked?: Date) => {
    // The iOS wheel turns until OK; the Android dialog answers once.
    if (Platform.OS === 'ios') return picked && setSpinning(picked)
    close()
    if (event.type === 'dismissed' || !picked) props.onDismiss?.()
    else props.onChange(formatTime(picked))
  }

  return (
    <>
      <Pressable
        disabled={props.disabled}
        accessibilityRole="button"
        accessibilityLabel={props.label}
        accessibilityValue={props.value ? { text: props.value } : undefined}
        onPress={() => props.setOpen(true)}
        style={{
          borderWidth: 1,
          borderColor: props.invalid ? theme.colorDanger : theme.colorBorder,
          borderRadius: theme.radius,
          backgroundColor: theme.colorSurface,
          paddingHorizontal: theme.spacing * 1.5,
          paddingVertical: theme.spacing * 1.25,
          opacity: props.disabled ? 0.6 : 1,
        }}
      >
        <Text style={{ color: props.value ? theme.colorText : theme.colorMuted, fontSize: 15 }}>
          {props.value || props.placeholder || ' '}
        </Text>
      </Pressable>
      {props.open ? (
        <View>
          <DateTimePicker
            value={shown}
            mode="time"
            display={Platform.OS === 'ios' ? 'spinner' : 'default'}
            onChange={onPick}
          />
          {Platform.OS === 'ios' ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                close()
                props.onChange(formatTime(shown))
              }}
              style={{ alignSelf: 'flex-end', padding: theme.spacing }}
            >
              <Text style={{ color: theme.colorPrimary, fontWeight: '600' }}>OK</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </>
  )
}

function DateControl(props: NativeBrickProps) {
  return (
    <Field label={props.configs.label} error={props.error} required={isRequired(props)}>
      <DayField
        value={typeof props.data === 'string' ? props.data : undefined}
        label={labelOf(props)}
        placeholder={placeholderOf(props)}
        validations={props.validations}
        dataMap={props.dataMap}
        locale={props.locale}
        disabled={props.disabled}
        invalid={!!props.error}
        clearable={!isRequired(props)}
        onChange={props.onDataChange}
      />
    </Field>
  )
}

function TimeControl(props: NativeBrickProps) {
  const [open, setOpen] = useState(false)
  const { min, max } = dayRules(props.validations, 'time', { scope: props.dataMap }, props.locale)
  return (
    <Field label={props.configs.label} error={props.error} required={isRequired(props)}>
      <TimeField
        value={typeof props.data === 'string' ? props.data : ''}
        label={labelOf(props)}
        placeholder={placeholderOf(props)}
        open={open}
        setOpen={setOpen}
        min={min}
        max={max}
        disabled={props.disabled}
        invalid={!!props.error}
        onChange={(time) => props.onDataChange(time || undefined)}
      />
    </Field>
  )
}

function DateTimeControl(props: NativeBrickProps) {
  const theme = useFkTheme()
  const [open, setOpen] = useState(false)
  // The day chosen while its hour is being asked for.
  const [pending, setPending] = useState<string>()
  const value = typeof props.data === 'string' ? props.data : ''
  const at = value.indexOf('T')
  const day = pending ?? (at < 0 ? value : value.slice(0, at))
  const time = at < 0 ? '' : value.slice(at + 1)

  const commit = (nextDay: string, nextTime: string) => {
    setPending(undefined)
    // A day without its hour reaches the form: its check says what is missing.
    props.onDataChange(nextDay && nextTime ? `${nextDay}T${nextTime}` : nextDay || nextTime || undefined)
  }

  return (
    <Field label={props.configs.label} error={props.error} required={isRequired(props)}>
      <View style={{ flexDirection: 'row', gap: theme.spacing }}>
        <View style={{ flex: 3 }}>
          <DayField
            value={day}
            kind="datetime"
            label={labelOf(props)}
            placeholder={placeholderOf(props)}
            validations={props.validations}
            dataMap={props.dataMap}
            locale={props.locale}
            disabled={props.disabled}
            invalid={!!props.error}
            clearable={!isRequired(props)}
            onChange={(next) => {
              if (!next || time || Platform.OS === 'web') return commit(next ?? '', next ? time : '')
              setPending(next)
              setOpen(true)
            }}
          />
        </View>
        <View style={{ flex: 2 }}>
          <TimeField
            value={time}
            label={[labelOf(props), fkT('date.time')].filter(Boolean).join(', ')}
            open={open}
            setOpen={setOpen}
            disabled={props.disabled}
            invalid={!!props.error}
            onChange={(next) => commit(day, next)}
            onDismiss={() => pending && commit(pending, time)}
          />
        </View>
      </View>
    </Field>
  )
}

export const dateBricks: NativeBrick[] = [
  createNativeBrick({ type: 'input', id: 'date', render: (props) => <DateControl {...props} /> }),
  createNativeBrick({ type: 'input', id: 'time', render: (props) => <TimeControl {...props} /> }),
  createNativeBrick({ type: 'input', id: 'datetime', render: (props) => <DateTimeControl {...props} /> }),
]

export function registerNativeDateBricks(): void {
  registerNativeBricks(dateBricks)
}
