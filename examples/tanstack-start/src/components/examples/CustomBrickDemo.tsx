import { createBrick, h, registerBrick } from '@streamline-pulse/formkrafter-wc'

import FormDemo from './FormDemo'
import { moodSpec } from '#/examples/specs'

const FACES = ['😡', '🙁', '😐', '🙂', '😍']

registerBrick(
  createBrick({
    type: 'input',
    dataType: 'number',
    id: 'mood',
    name: 'Mood',
    category: 'Inputs',
    defaultConfigs: { label: 'Mood' },
    render: (props) =>
      h(
        'div',
        { class: { 'fk-field': true } },
        h('span', { class: { 'fk-field__label': true } }, String(props.configs?.label ?? 'Mood')),
        h(
          'div',
          { style: { display: 'flex', gap: '4px' } },
          ...FACES.map((face, index) =>
            h(
              'button',
              {
                type: 'button',
                'aria-label': `${index + 1} out of 5`,
                'aria-pressed': String(props.data === index + 1),
                disabled: props.editable || props.disabled,
                onClick: () => props.onDataChange?.(index + 1),
                style: {
                  border: 'none',
                  background: 'transparent',
                  cursor: 'pointer',
                  fontSize: '1.4rem',
                  opacity: props.data === index + 1 ? '1' : '0.45',
                },
              },
              face
            )
          )
        ),
        props.error ? h('span', { class: { 'fk-field__error': true } }, props.error) : h('span', {}, '')
      ),
  })
)

export default function CustomBrickDemo() {
  return <FormDemo spec={moodSpec} />
}
