import { defineConfig } from 'astro/config'
import starlight from '@astrojs/starlight'
import starlightLinksValidator from 'starlight-links-validator'

export default defineConfig({
  site: 'https://formkrafter.com',
  base: '/',
  integrations: [
    starlight({
      title: 'FormKrafter',
      description:
        'A form editor to use with the mouse, a display for web and mobile, and the same checks on your server.',
      favicon: '/favicon.svg',
      logo: { light: './src/assets/mark-light.svg', dark: './src/assets/mark-dark.svg', alt: '' },
      head: [{ tag: 'link', attrs: { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' } }],
      defaultLocale: 'root',
      locales: {
        root: { label: 'English', lang: 'en' },
        fr: { label: 'Français', lang: 'fr' },
      },
      social: [
        {
          icon: 'github',
          label: 'GitHub',
          href: 'https://github.com/streamline-pulse/formkrafter',
        },
      ],
      editLink: {
        baseUrl: 'https://github.com/streamline-pulse/formkrafter/edit/main/docs/',
      },
      customCss: ['./src/styles/docs.css'],
      components: {
        Footer: './src/components/docs/Footer.astro',
      },
      plugins: [
        // Fails the build on any broken internal link or heading anchor —
        // Starlight itself stays silent about them.
        starlightLinksValidator({ errorOnRelativeLinks: false }),
      ],
      sidebar: [
        {
          label: 'Start here',
          translations: { fr: 'Commencer' },
          items: [
            { slug: 'overview' },
            { slug: 'getting-started' },
            { slug: 'demo' },
          ],
        },
        {
          label: 'Guides',
          translations: { fr: 'Guides' },
          items: [
            { slug: 'guides/form-specs' },
            { slug: 'guides/bricks' },
            { slug: 'guides/validation' },
            { slug: 'guides/rules' },
            { slug: 'guides/services' },
            { slug: 'guides/nested-forms' },
            { slug: 'guides/llm' },
            { slug: 'guides/theming' },
            { slug: 'guides/i18n' },
            { slug: 'guides/react-native' },
          ],
        },
        {
          label: 'Migration',
          translations: { fr: 'Migration' },
          items: [{ slug: 'guides/formio-migration' }],
        },
        {
          label: 'Reference',
          translations: { fr: 'Référence' },
          items: [
            { slug: 'reference/components' },
            { slug: 'reference/packages' },
          ],
        },
      ],
    }),
  ],
})
