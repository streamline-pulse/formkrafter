import { Linking, Platform, Text, View } from 'react-native'
import type { ReactNode } from 'react'
import { parseMarkdown } from '@streamline-pulse/formkrafter-core'
import type { InlineNode } from '@streamline-pulse/formkrafter-core'
import { useFkTheme } from '../theme.js'
import type { FkTheme } from '../theme.js'

export function inlineMarkdown(nodes: InlineNode[], theme: FkTheme): ReactNode[] {
  return nodes.map((node, index) => {
    if (node.kind === 'text') return node.text
    if (node.kind === 'code') {
      const fontFamily = Platform.OS === 'ios' ? 'Menlo' : 'monospace'
      return (
        <Text key={index} style={{ fontFamily, backgroundColor: `${theme.colorText}14` }}>
          {node.text}
        </Text>
      )
    }
    const children = inlineMarkdown(node.children, theme)
    if (node.kind === 'strong') return <Text key={index} style={{ fontWeight: '700' }}>{children}</Text>
    if (node.kind === 'em') return <Text key={index} style={{ fontStyle: 'italic' }}>{children}</Text>
    // A path of the site leads nowhere outside a browser: its words stay.
    if (!/^(https?|mailto|tel):/i.test(node.href)) return <Text key={index}>{children}</Text>
    return (
      <Text
        key={index}
        accessibilityRole="link"
        onPress={() => void Linking.openURL(node.href).catch(() => undefined)}
        style={{ color: theme.colorPrimary, textDecorationLine: 'underline' }}
      >
        {children}
      </Text>
    )
  })
}

export function Markdown(props: { text: unknown; fontSize?: number }) {
  const theme = useFkTheme()
  const fontSize = props.fontSize ?? 15
  const base = { fontSize, lineHeight: fontSize * 1.45, color: theme.colorText }

  return (
    <View style={{ gap: theme.spacing / 2 }}>
      {parseMarkdown(props.text).map((block, index) =>
        block.kind === 'paragraph' ? (
          <Text key={index} style={base}>
            {inlineMarkdown(block.children, theme)}
          </Text>
        ) : (
          <View key={index} accessibilityRole="list" style={{ gap: theme.spacing / 4 }}>
            {block.items.map((item, position) => (
              <View key={position} style={{ flexDirection: 'row', gap: theme.spacing }}>
                <Text style={base}>{block.ordered ? `${position + 1}.` : '•'}</Text>
                <Text style={{ ...base, flexShrink: 1 }}>{inlineMarkdown(item, theme)}</Text>
              </View>
            ))}
          </View>
        ),
      )}
    </View>
  )
}
