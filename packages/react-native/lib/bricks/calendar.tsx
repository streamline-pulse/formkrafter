import { useState } from 'react'
import { Modal, Pressable, ScrollView, Text, View } from 'react-native'
import {
  addMonths,
  calendarMonth,
  calendarYears,
  civilFromDays,
  dayBounds,
  dayName,
  dayNumber,
  dayOf,
  dayRules,
  daysFromCivil,
  daysInMonth,
  defaultValidationMessage,
  fkT,
  formatMoment,
  isoDay,
  localNow,
  parseMoment,
} from '@streamline-pulse/formkrafter-core'
import type { MomentKind, Validation } from '@streamline-pulse/formkrafter-core'
import { useFkTheme } from '../theme.js'

/** One week of day numbers, from Monday 5 January 1970. */
const MONDAY_TO_SUNDAY = [4, 5, 6, 7, 8, 9, 10]

export interface DayFieldProps {
  value?: string
  label?: string
  placeholder?: string
  /** The checks of the field: its limits and its closed days. */
  validations?: Validation[]
  /** The answers its limits follow. */
  dataMap: Record<string, unknown>
  kind?: MomentKind
  locale?: string
  disabled?: boolean
  invalid?: boolean
  clearable?: boolean
  onChange: (value: string | undefined) => void
}

/** A date chosen in a calendar that greys out what the checks of the field refuse, and says why. */
export function DayField(props: DayFieldProps) {
  const theme = useFkTheme()
  const [open, setOpen] = useState(false)
  const [cursor, setCursor] = useState(0)
  const [choosingYear, setChoosingYear] = useState(false)
  const [reason, setReason] = useState<string>()

  const chosen = dayOf(props.value)
  const moment = parseMoment(props.value)
  const shown = moment?.kind === 'date' ? formatMoment(moment, defaultValidationMessage('dateFormat', props.locale)) : props.value

  const close = () => setOpen(false)
  const rules = open
    ? dayRules(props.validations, props.kind ?? 'date', { scope: props.dataMap }, props.locale)
    : undefined
  const show = () => {
    const { min, max } = dayBounds(
      dayRules(props.validations, props.kind ?? 'date', { scope: props.dataMap }, props.locale),
    )
    setCursor(chosen ?? Math.max(min, Math.min(dayNumber(localNow()), max)))
    setChoosingYear(false)
    setReason(undefined)
    setOpen(true)
  }
  const pick = (day: number) => {
    const refusal = rules?.refusal(isoDay(day))
    if (refusal) return setReason(refusal)
    close()
    props.onChange(isoDay(day))
  }
  const go = (day: number) => {
    setCursor(day)
    setReason(undefined)
  }

  const step = (icon: string, label: string, months: number, disabled: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => go(addMonths(cursor, months))}
      style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.3 : 1 }}
    >
      <Text style={{ fontSize: 22, color: theme.colorText }}>{icon}</Text>
    </Pressable>
  )
  const action = (label: string, onPress: () => void, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: theme.spacing, opacity: disabled ? 0.4 : 1 }}
    >
      <Text style={{ color: theme.colorPrimary, fontWeight: '600', fontSize: 15 }}>{label}</Text>
    </Pressable>
  )

  const body = () => {
    if (!rules) return null
    const { year, month, first, last, weeks } = calendarMonth(cursor)
    const today = dayNumber(localNow())
    const { min, max } = dayBounds(rules)

    return (
      <>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {step('‹', fkT('date.previousMonth'), -1, first - 1 < min)}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${dayName(first, { month: 'long', year: 'numeric' }, props.locale)}, ${fkT('date.year')}`}
            accessibilityState={{ expanded: choosingYear }}
            onPress={() => setChoosingYear(!choosingYear)}
            style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={{ fontSize: 16, fontWeight: '600', color: theme.colorText }}>
              {dayName(first, { month: 'long', year: 'numeric' }, props.locale)} ▾
            </Text>
          </Pressable>
          {step('›', fkT('date.nextMonth'), 1, last + 1 > max)}
        </View>

        {choosingYear ? (
          <ScrollView style={{ maxHeight: 280 }} contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {calendarYears(rules, year, today)
              .reverse()
              .map((candidate) => (
                <Pressable
                  key={candidate}
                  accessibilityRole="button"
                  accessibilityState={{ selected: candidate === year }}
                  onPress={() => {
                    const { day } = civilFromDays(cursor)
                    go(daysFromCivil(candidate, month, Math.min(day, daysInMonth(candidate, month))))
                    setChoosingYear(false)
                  }}
                  style={{
                    width: '25%',
                    minHeight: 44,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: theme.radius,
                    backgroundColor: candidate === year ? theme.colorPrimary : 'transparent',
                  }}
                >
                  <Text style={{ fontSize: 16, color: candidate === year ? theme.colorSurface : theme.colorText }}>
                    {candidate}
                  </Text>
                </Pressable>
              ))}
          </ScrollView>
        ) : (
          <View>
            <View style={{ flexDirection: 'row' }}>
              {MONDAY_TO_SUNDAY.map((day) => (
                <Text
                  key={day}
                  accessibilityLabel={dayName(day, { weekday: 'long' }, props.locale)}
                  style={{ flex: 1, textAlign: 'center', fontSize: 12, color: theme.colorMuted }}
                >
                  {dayName(day, { weekday: 'short' }, props.locale).slice(0, 2)}
                </Text>
              ))}
            </View>
            {weeks.map((week, row) => (
              <View key={row} style={{ flexDirection: 'row' }}>
                {week.map((day, column) => {
                  if (day === null) return <View key={column} style={{ flex: 1 }} />
                  const refused = rules.refusal(isoDay(day)) !== undefined
                  const selected = day === chosen
                  return (
                    <Pressable
                      key={column}
                      testID={isoDay(day)}
                      accessibilityRole="button"
                      accessibilityLabel={dayName(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }, props.locale)}
                      accessibilityState={{ disabled: refused, selected }}
                      onPress={() => pick(day)}
                      style={{
                        flex: 1,
                        height: 44,
                        margin: 1,
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderRadius: theme.radius,
                        backgroundColor: selected ? theme.colorPrimary : refused ? `${theme.colorMuted}18` : 'transparent',
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 16,
                          color: selected ? theme.colorSurface : refused ? theme.colorMuted : day === today ? theme.colorPrimary : theme.colorText,
                          fontWeight: selected || day === today ? '700' : '400',
                          opacity: refused ? 0.7 : 1,
                          textDecorationLine: refused ? 'line-through' : 'none',
                        }}
                      >
                        {civilFromDays(day).day}
                      </Text>
                    </Pressable>
                  )
                })}
              </View>
            ))}
          </View>
        )}

        <Text accessibilityRole="alert" style={{ minHeight: 20, fontSize: 13, color: theme.colorDanger }}>
          {reason ?? ''}
        </Text>
        <View style={{ flexDirection: 'row' }}>
          {action(fkT('date.today'), () => pick(today), rules.refusal(isoDay(today)) !== undefined)}
          {chosen !== undefined && props.clearable
            ? action(fkT('date.clear'), () => {
                close()
                props.onChange(undefined)
              })
            : null}
          <View style={{ flex: 1 }} />
          {action(fkT('date.close'), close)}
        </View>
      </>
    )
  }

  return (
    <>
      <Pressable
        disabled={props.disabled}
        accessibilityRole="button"
        accessibilityLabel={props.label}
        accessibilityValue={shown ? { text: shown } : undefined}
        onPress={show}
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
        <Text style={{ color: shown ? theme.colorText : theme.colorMuted, fontSize: 15 }}>
          {shown || props.placeholder || ' '}
        </Text>
      </Pressable>
      <Modal visible={open} animationType="slide" transparent onRequestClose={close}>
        <Pressable
          accessibilityLabel={fkT('date.close')}
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' }}
          onPress={close}
        >
          <Pressable
            accessible={false}
            style={{
              width: '100%',
              maxWidth: 480,
              alignSelf: 'center',
              backgroundColor: theme.colorSurface,
              borderTopLeftRadius: theme.radius * 2,
              borderTopRightRadius: theme.radius * 2,
              padding: theme.spacing * 2,
              gap: theme.spacing / 2,
            }}
          >
            {body()}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  )
}
