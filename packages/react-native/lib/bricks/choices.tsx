import { Pressable, Switch, Text, View } from 'react-native'
import { fkT, parseInlineMarkdown } from '@streamline-pulse/formkrafter-core'
import { createNativeBrick } from '../registry.js'
import type { NativeBrick, NativeBrickProps } from '../registry.js'
import { useFkTheme } from '../theme.js'
import { Field } from './field.js'
import { Markdown, inlineMarkdown } from './markdown.js'

const required = (props: NativeBrickProps) => props.validations?.some((v) => v.validator === 'required')

function RatingControl(props: NativeBrickProps) {
  const theme = useFkTheme()
  const stars = Math.min(10, Math.max(2, Math.round(Number(props.configs.stars)) || 5))
  const value = typeof props.data === 'number' ? props.data : 0
  return (
    <Field label={props.configs.label} error={props.error} required={required(props)}>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: theme.spacing / 2 }}>
        {Array.from({ length: stars }, (_, index) => index + 1).map((star) => (
          <Pressable
            key={star}
            accessibilityRole="radio"
            accessibilityLabel={fkT('rating.value', { value: star, max: stars })}
            accessibilityState={{ checked: star === value, disabled: props.disabled }}
            disabled={props.disabled}
            hitSlop={4}
            onPress={() => props.onDataChange(star)}
          >
            <Text style={{ fontSize: 30, color: star <= value ? (theme.colorWarning ?? '#b45309') : theme.colorBorder }}>★</Text>
          </Pressable>
        ))}
      </View>
    </Field>
  )
}

function YesNoControl(props: NativeBrickProps) {
  const theme = useFkTheme()
  const choices = [
    { value: true, label: (props.configs.yesLabel as string) || fkT('yesNo.yes') },
    { value: false, label: (props.configs.noLabel as string) || fkT('yesNo.no') },
  ]
  return (
    <Field label={props.configs.label} error={props.error} required={required(props)}>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: theme.spacing }}>
        {choices.map((choice) => {
          const checked = props.data === choice.value
          return (
            <Pressable
              key={String(choice.value)}
              accessibilityRole="radio"
              accessibilityState={{ checked, disabled: props.disabled }}
              disabled={props.disabled}
              onPress={() => props.onDataChange(choice.value)}
              style={{
                paddingVertical: theme.spacing,
                paddingHorizontal: theme.spacing * 2.5,
                borderWidth: 1,
                borderRadius: theme.radius,
                borderColor: checked ? theme.colorPrimary : theme.colorBorder,
                backgroundColor: checked ? `${theme.colorPrimary}1a` : theme.colorSurface,
                opacity: props.disabled ? 0.6 : 1,
              }}
            >
              <Text style={{ fontSize: 15, color: checked ? theme.colorPrimary : theme.colorText, fontWeight: checked ? '600' : '400' }}>
                {choice.label}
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
  const label = String(props.configs.label ?? '')
  return (
    <Field error={props.error} required={required(props)}>
      {props.configs.content ? (
        <View style={{ padding: theme.spacing * 1.5, borderWidth: 1, borderColor: theme.colorBorder, borderRadius: theme.radius }}>
          <Markdown text={props.configs.content} fontSize={14} />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing }}>
        <Switch
          value={props.data === true}
          disabled={props.disabled}
          onValueChange={props.onDataChange}
          accessibilityLabel={label}
          trackColor={{ true: theme.colorPrimary }}
        />
        <Text style={{ fontSize: 15, color: theme.colorText, flexShrink: 1 }}>
          {inlineMarkdown(parseInlineMarkdown(label), theme)}
          {required(props) ? <Text style={{ color: theme.colorDanger }}> *</Text> : null}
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
