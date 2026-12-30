import { useState } from 'react'
import { Image, Text, View } from 'react-native'
import { fkT, safeImageSrc } from '@streamline-pulse/formkrafter-core'
import { createNativeBrick } from '../registry.js'
import type { NativeBrick, NativeBrickProps } from '../registry.js'
import { successColor, useFkTheme, warningColor } from '../theme.js'
import type { FkTheme } from '../theme.js'
import { Markdown } from './markdown.js'

const HEADING_SIZES: Record<number, number> = { 1: 24, 2: 20, 3: 17, 4: 15 }

function HeadingControl(props: NativeBrickProps) {
  const theme = useFkTheme()
  const level = Math.min(4, Math.max(1, Math.round(Number(props.configs.level)) || 2))
  const subtitle = props.configs.description
  return (
    <View style={{ gap: theme.spacing / 4, marginTop: theme.spacing }}>
      <Text
        accessibilityRole="header"
        style={{ fontSize: HEADING_SIZES[level], fontWeight: '700', color: theme.colorText }}
      >
        {String(props.configs.label ?? '')}
      </Text>
      {subtitle ? <Text style={{ fontSize: 14, color: theme.colorMuted }}>{String(subtitle)}</Text> : null}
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
  const [ratio, setRatio] = useState(16 / 9)
  const uri = safeImageSrc(props.configs.src)
  const caption = props.configs.description
  const decorative = props.configs.decorative === true
  // A path of the site has no address outside a browser.
  if (!uri || !/^(https?|data):/i.test(uri)) return null
  return (
    <View style={{ gap: theme.spacing / 2 }}>
      <Image
        source={{ uri }}
        accessible={!decorative}
        accessibilityRole="image"
        accessibilityLabel={decorative ? undefined : String(props.configs.alt ?? '')}
        resizeMode="contain"
        onLoad={({ nativeEvent }) => {
          const { width, height } = nativeEvent.source ?? {}
          if (width > 0 && height > 0) setRatio(width / height)
        }}
        style={{ width: imageWidth(props.configs.width) ?? '100%', aspectRatio: ratio, borderRadius: theme.radius }}
      />
      {caption ? <Text style={{ fontSize: 12, color: theme.colorMuted }}>{String(caption)}</Text> : null}
    </View>
  )
}

const ALERTS: Record<string, { icon: string; color: (theme: FkTheme) => string }> = {
  info: { icon: 'i', color: (theme) => theme.colorPrimary },
  warning: { icon: '!', color: warningColor },
  success: { icon: '✓', color: successColor },
  danger: { icon: '✕', color: (theme) => theme.colorDanger },
}

function AlertControl(props: NativeBrickProps) {
  const theme = useFkTheme()
  const raw = String(props.configs.variant)
  const kind = Object.keys(ALERTS).includes(raw) ? raw : 'info'
  const color = ALERTS[kind].color(theme)
  const kindName = fkT(`alert.${kind}`)
  const title = props.configs.label ? String(props.configs.label) : undefined
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: theme.spacing,
        padding: theme.spacing * 1.5,
        borderRadius: theme.radius,
        backgroundColor: `${color}1f`,
      }}
    >
      <View
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        style={{
          width: 20,
          height: 20,
          borderRadius: 10,
          backgroundColor: color,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ color: theme.colorSurface, fontSize: 12, fontWeight: '700' }}>{ALERTS[kind].icon}</Text>
      </View>
      <View style={{ flex: 1, gap: theme.spacing / 2 }}>
        <Text
          accessibilityLabel={title ? `${kindName} ${title}` : undefined}
          style={{ fontSize: 15, fontWeight: '700', color: theme.colorText }}
        >
          {title ?? kindName}
        </Text>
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
