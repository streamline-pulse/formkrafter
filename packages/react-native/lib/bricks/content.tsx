import { Image, Text, View } from 'react-native'
import { fkT, safeImageSrc } from '@streamline-pulse/formkrafter-core'
import { createNativeBrick } from '../registry.js'
import type { NativeBrick, NativeBrickProps } from '../registry.js'
import { useFkTheme } from '../theme.js'
import { Markdown } from './markdown.js'

const HEADING_SIZES: Record<number, number> = { 1: 24, 2: 20, 3: 17, 4: 14 }

function HeadingControl(props: NativeBrickProps) {
  const theme = useFkTheme()
  const level = Math.min(4, Math.max(1, Math.round(Number(props.configs.level)) || 2))
  const subtitle = props.configs.description
  return (
    <View style={{ gap: theme.spacing / 4, marginTop: theme.spacing }}>
      <Text
        accessibilityRole="header"
        style={{
          fontSize: HEADING_SIZES[level],
          fontWeight: '700',
          color: theme.colorText,
          textTransform: level === 4 ? 'uppercase' : 'none',
        }}
      >
        {String(props.configs.label ?? '')}
      </Text>
      {typeof subtitle === 'string' && subtitle ? (
        <Text style={{ fontSize: 14, color: theme.colorMuted }}>{subtitle}</Text>
      ) : null}
    </View>
  )
}

const imageWidth = (raw: unknown): number | `${number}%` | undefined => {
  const value = String(raw ?? '').trim()
  if (/^\d+(\.\d+)?(px)?$/.test(value)) return Number.parseFloat(value)
  return /^\d+(\.\d+)?%$/.test(value) ? (value as `${number}%`) : undefined
}

function ImageControl(props: NativeBrickProps) {
  const theme = useFkTheme()
  const src = safeImageSrc(props.configs.src)
  const caption = props.configs.description
  const decorative = props.configs.decorative === true
  if (!src) return null
  return (
    <View style={{ gap: theme.spacing / 2 }}>
      <Image
        source={{ uri: src }}
        accessible={!decorative}
        accessibilityLabel={decorative ? undefined : String(props.configs.alt ?? '')}
        resizeMode="contain"
        style={{ width: imageWidth(props.configs.width) ?? '100%', aspectRatio: 16 / 9, borderRadius: theme.radius }}
      />
      {typeof caption === 'string' && caption ? (
        <Text style={{ fontSize: 12, color: theme.colorMuted }}>{caption}</Text>
      ) : null}
    </View>
  )
}

const ALERT_ICONS: Record<string, string> = { info: 'i', warning: '!', success: '✓', danger: '!' }

function AlertControl(props: NativeBrickProps) {
  const theme = useFkTheme()
  const raw = String(props.configs.variant ?? 'info')
  const variant = raw in ALERT_ICONS ? raw : 'info'
  const color =
    variant === 'warning'
      ? (theme.colorWarning ?? '#b45309')
      : variant === 'success'
        ? (theme.colorSuccess ?? '#15803d')
        : variant === 'danger'
          ? theme.colorDanger
          : theme.colorPrimary
  const title = props.configs.label
  return (
    <View
      accessibilityLabel={fkT(`alert.${variant}`)}
      style={{
        flexDirection: 'row',
        gap: theme.spacing,
        padding: theme.spacing * 1.5,
        borderWidth: 1,
        borderLeftWidth: 4,
        borderColor: color,
        borderRadius: theme.radius,
        backgroundColor: `${color}14`,
      }}
    >
      <View
        style={{
          width: 20,
          height: 20,
          borderRadius: 10,
          backgroundColor: color,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ color: theme.colorSurface, fontSize: 12, fontWeight: '700' }}>{ALERT_ICONS[variant]}</Text>
      </View>
      <View style={{ flex: 1, gap: theme.spacing / 2 }}>
        {typeof title === 'string' && title ? (
          <Text style={{ fontSize: 15, fontWeight: '700', color: theme.colorText }}>{title}</Text>
        ) : null}
        <Markdown text={props.configs.content} fontSize={14} />
      </View>
    </View>
  )
}

function DividerControl() {
  const theme = useFkTheme()
  return <View style={{ height: 1, backgroundColor: theme.colorBorder, marginVertical: theme.spacing }} />
}

export const headingBrick: NativeBrick = createNativeBrick({
  type: 'output',
  id: 'heading',
  render: (props) => <HeadingControl {...props} />,
})

export const imageBrick: NativeBrick = createNativeBrick({
  type: 'output',
  id: 'image',
  render: (props) => <ImageControl {...props} />,
})

export const alertBrick: NativeBrick = createNativeBrick({
  type: 'output',
  id: 'alert',
  render: (props) => <AlertControl {...props} />,
})

export const dividerBrick: NativeBrick = createNativeBrick({
  type: 'output',
  id: 'divider',
  render: () => <DividerControl />,
})
