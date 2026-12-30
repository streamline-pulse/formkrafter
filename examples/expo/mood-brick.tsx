import { Pressable, Text, View } from 'react-native'
import {
  Field,
  createNativeBrick,
  registerNativeBrick,
  useFkTheme,
} from '@streamline-pulse/formkrafter-react-native'
import type { NativeBrickProps } from '@streamline-pulse/formkrafter-react-native'

const FACES = ['😡', '🙁', '😐', '🙂', '😍']

function Faces(props: NativeBrickProps) {
  const theme = useFkTheme()

  return (
    <Field label={props.configs.label} error={props.error}>
      <View style={{ flexDirection: 'row', gap: theme.spacing }}>
        {FACES.map((face, index) => (
          <Pressable
            key={face}
            accessibilityRole="button"
            accessibilityLabel={`${index + 1} / 5`}
            accessibilityState={{ selected: props.data === index + 1 }}
            disabled={props.disabled}
            onPress={() => props.onDataChange(index + 1)}
          >
            <Text style={{ fontSize: 30, opacity: props.data === index + 1 ? 1 : 0.45 }}>
              {face}
            </Text>
          </Pressable>
        ))}
      </View>
    </Field>
  )
}

// Registered before the first render — the defaults never clobber it.
export function registerMoodBrick(): void {
  registerNativeBrick(
    createNativeBrick({
      type: 'input',
      id: 'mood',
      render: (props) => <Faces {...props} />,
    }),
  )
}
