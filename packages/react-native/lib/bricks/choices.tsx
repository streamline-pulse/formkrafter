import { Pressable, Switch, Text, View } from 'react-native'
import { fkT, inlineText, parseInlineMarkdown, ratingStars } from '@streamline-pulse/formkrafter-core'
import { createNativeBrick } from '../registry.js'
import type { NativeBrick, NativeBrickProps } from '../registry.js'
import { useFkTheme, warningColor } from '../theme.js'
import { Field } from './field.js'
import { Markdown, inlineMarkdown } from './markdown.js'

const isRequired = (props: NativeBrickProps) => props.validations?.some((v) => v.validator === 'required')

function RatingControl(props: NativeBrickProps) {
  const theme = useFkTheme()
  const stars = ratingStars(props.configs)
  const value = typeof props.data === 'number' ? props.data : 0
  return (
    <Field label={props.configs.label} error={props.error} required={isRequired(props)}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: theme.spacing / 2 }}>
        <View
          accessibilityRole="radiogroup"
          style={{ flexDirection: 'row', flexWrap: 'wrap', opacity: props.disabled ? 0.6 : 1 }}
        >
          {Array.from({ length: stars }, (_, index) => index + 1).map((star) => (
            <Pressable
              key={star}
              accessibilityRole="radio"
              accessibilityLabel={fkT('rating.value', { value: star, max: stars })}
              accessibilityState={{ checked: star === value, disabled: props.disabled }}
              disabled={props.disabled}
              onPress={() => props.onDataChange(star)}
              style={{ minWidth: 40, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text style={{ fontSize: 30, color: star <= value ? warningColor(theme) : theme.colorMuted }}>
                {star <= value ? '★' : '☆'}
              </Text>
            </Pressable>
          ))}
        </View>
        {value && !props.disabled && !isRequired(props) ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={fkT('rating.clear')}
            onPress={() => props.onDataChange(undefined)}
            style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={{ fontSize: 16, color: theme.colorMuted }}>✕</Text>
          </Pressable>
        ) : null}
      </View>
    </Field>
  )
}

function YesNoControl(props: NativeBrickProps) {
  const theme = useFkTheme()
  const choices = [
    { value: true, label: props.configs.yesLabel || fkT('yesNo.yes') },
    { value: false, label: props.configs.noLabel || fkT('yesNo.no') },
  ]
  return (
    <Field label={props.configs.label} error={props.error} required={isRequired(props)}>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing }}>
        {choices.map(({ value, label }) => {
          const checked = props.data === value
          return (
            <Pressable
              key={String(value)}
              accessibilityRole="radio"
              accessibilityState={{ checked, disabled: props.disabled }}
              disabled={props.disabled}
              onPress={() => props.onDataChange(value)}
              style={{
                minHeight: 44,
                justifyContent: 'center',
                paddingHorizontal: theme.spacing * 2.5,
                borderWidth: 1,
                borderRadius: theme.radius,
                borderColor: checked ? theme.colorPrimary : theme.colorBorder,
                backgroundColor: checked ? `${theme.colorPrimary}1a` : theme.colorSurface,
                opacity: props.disabled ? 0.6 : 1,
              }}
            >
              <Text
                style={{
                  fontSize: 15,
                  color: checked ? theme.colorPrimary : theme.colorText,
                  fontWeight: checked ? '600' : '400',
                }}
              >
                {String(label)}
              </Text>
            </Pressable>
          )
        })}
      </View>
    </Field>
  )
}

function ConsentControl(props: NativeBrickProps) {
  const theme = useFkTheme()
  const label = parseInlineMarkdown(String(props.configs.label ?? ''))
  const required = isRequired(props)
  return (
    <Field error={props.error}>
      {props.configs.content ? (
        <View
          style={{
            padding: theme.spacing * 1.5,
            borderWidth: 1,
            borderColor: theme.colorBorder,
            borderRadius: theme.radius,
          }}
        >
          <Markdown text={props.configs.content} fontSize={14} />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing }}>
        <Switch
          value={props.data === true}
          disabled={props.disabled}
          onValueChange={props.onDataChange}
          accessibilityLabel={`${inlineText(label)}${required ? ` ${fkT('field.required')}` : ''}`}
          trackColor={{ true: theme.colorPrimary }}
        />
        <Text style={{ fontSize: 15, color: theme.colorText, flexShrink: 1 }}>
          {inlineMarkdown(label, theme)}
          {required ? <Text style={{ color: theme.colorDanger }}> *</Text> : null}
        </Text>
      </View>
    </Field>
  )
}

export const ratingBrick: NativeBrick = createNativeBrick({
  type: 'input',
  id: 'rating',
  render: (props) => <RatingControl {...props} />,
})

export const yesNoBrick: NativeBrick = createNativeBrick({
  type: 'input',
  id: 'yes-no',
  render: (props) => <YesNoControl {...props} />,
})

export const consentBrick: NativeBrick = createNativeBrick({
  type: 'input',
  id: 'consent',
  render: (props) => <ConsentControl {...props} />,
})
