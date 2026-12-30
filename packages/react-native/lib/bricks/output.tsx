import { Text, View } from 'react-native'
import { collectRecapItems } from '@streamline-pulse/formkrafter-core'
import { createNativeBrick } from '../registry.js'
import type { NativeBrick, NativeBrickProps } from '../registry.js'
import { useFkTheme } from '../theme.js'
import { Markdown } from './markdown.js'

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

function textOf(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr|blockquote)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#\d+|[a-z]+);/gi, (whole, code: string) =>
      code.startsWith('#')
        ? String.fromCharCode(Number(code.slice(1)))
        : (ENTITIES[code.toLowerCase()] ?? whole),
    )
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function ContentControl(props: NativeBrickProps) {
  const theme = useFkTheme()
  if (props.configs.format === 'markdown') return <Markdown text={props.configs.content} />
  const content = String(props.configs.content ?? '')
  return (
    <View>
      {(props.configs.format === 'html' ? textOf(content) : content)
        .split('\n')
        .map((line, index) => (
          <Text
            key={index}
            style={{ fontSize: 15, lineHeight: 22, color: theme.colorText }}
          >
            {line}
          </Text>
        ))}
    </View>
  )
}

function RecapControl(props: NativeBrickProps) {
  const theme = useFkTheme()
  const items = collectRecapItems(
    props.engine.effectiveSpec(),
    props.dataMap,
    props.locale,
    props.configs.showEmpty === true,
    props.configs.groupBySections === true,
  )

  if (!items.length) {
    return <Text style={{ color: theme.colorMuted }}>—</Text>
  }

  return (
    <View
      style={{
        borderWidth: 1,
        borderColor: theme.colorBorder,
        borderRadius: theme.radius,
        padding: theme.spacing * 1.5,
        gap: theme.spacing,
      }}
    >
      {items.map((item, index) => {
        if (item.kind === 'section') {
          return (
            <Text
              key={`s-${index}`}
              style={{
                fontSize: 12,
                fontWeight: '700',
                color: theme.colorMuted,
                marginTop: index === 0 ? 0 : theme.spacing / 2,
              }}
            >
              {item.label.toUpperCase()}
            </Text>
          )
        }

        if (item.kind === 'collection') {
          return (
            <View key={`c-${index}`} style={{ gap: theme.spacing / 2 }}>
              <Text style={{ fontSize: 13, fontWeight: '600', color: theme.colorMuted }}>
                {item.label} ({item.rows.length})
              </Text>
              {item.rows.map((row, rowIndex) => (
                <View
                  key={rowIndex}
                  style={{
                    borderWidth: 1,
                    borderColor: theme.colorBorder,
                    borderRadius: theme.radius,
                    padding: theme.spacing,
                    gap: 2,
                  }}
                >
                  {row.map((cell, cellIndex) => (
                    <View key={cellIndex} style={{ flexDirection: 'row', gap: theme.spacing }}>
                      <Text style={{ fontSize: 13, color: theme.colorMuted, flexShrink: 0 }}>
                        {item.columns[cellIndex]}
                      </Text>
                      <Text
                        style={{ fontSize: 13, color: theme.colorText, flexShrink: 1 }}
                      >
                        {cell}
                      </Text>
                    </View>
                  ))}
                </View>
              ))}
            </View>
          )
        }

        return (
          <View
            key={`f-${index}`}
            style={{ flexDirection: 'row', justifyContent: 'space-between', gap: theme.spacing }}
          >
            <Text style={{ fontSize: 14, color: theme.colorMuted, flexShrink: 0 }}>
              {item.label}
            </Text>
            <Text
              style={{
                fontSize: 14,
                color: theme.colorText,
                flexShrink: 1,
                textAlign: 'right',
              }}
            >
              {item.value}
            </Text>
          </View>
        )
      })}
    </View>
  )
}

export const contentBrick: NativeBrick = createNativeBrick({
  type: 'output',
  id: 'content',
  render: (props) => <ContentControl {...props} />,
})

export const recapBrick: NativeBrick = createNativeBrick({
  type: 'output',
  id: 'recap',
  render: (props) => <RecapControl {...props} />,
})

export const hiddenBrick: NativeBrick = createNativeBrick({
  type: 'input',
  id: 'hidden',
  render: () => null,
})
