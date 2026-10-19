import { Linking, Platform, Text, View } from 'react-native'
import type { ReactNode } from 'react'
import { parseMarkdown } from '@streamline-pulse/formkrafter-core'
import type { InlineNode } from '@streamline-pulse/formkrafter-core'
import { useFkTheme } from '../theme.js'
import type { FkTheme } from '../theme.js'

// Arbre Markdown de core vers des <Text> imbriques : aucun HTML, aucun eval.
export function inlineMarkdown(nodes: InlineNode[], theme: FkTheme): ReactNode[] {
  return nodes.map((node, index) => {
    switch (node.kind) {
      case 'text':
        return node.text
      case 'code':
        return (
          <Text
            key={index}
            style={{
              fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
              backgroundColor: `${theme.colorText}14`,
            }}
          >
            {node.text}
          </Text>
        )
      case 'strong':
        return (
          <Text key={index} style={{ fontWeight: '700' }}>
            {inlineMarkdown(node.children, theme)}
          </Text>
        )
      case 'em':
        return (
          <Text key={index} style={{ fontStyle: 'italic' }}>
            {inlineMarkdown(node.children, theme)}
          </Text>
        )
      case 'link':
        return (
          <Text
            key={index}
            accessibilityRole="link"
            onPress={() => {
              Linking.openURL(node.href).catch(() => undefined)
            }}
            style={{ color: theme.colorPrimary, textDecorationLine: 'underline' }}
          >
            {inlineMarkdown(node.children, theme)}
          </Text>
        )
    }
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
