import { lazy } from 'react'
import { createFileRoute } from '@tanstack/react-router'

import { ExamplePage } from '#/components/ExamplePage'
import { m } from '#/paraglide/messages'

const Demo = lazy(() => import('#/components/examples/ContentDemo'))

export const Route = createFileRoute('/examples/content')({
  component: () => (
    <ExamplePage
      component={Demo}
      kicker={m.navg_render}
      title={m.ex_content_title}
      intro={m.ex_content_intro}
      templateId="content"
    />
  ),
})
