import { frFkTranslations, setFkTranslations } from '@streamline-pulse/formkrafter-wc'

import FormDemo from './FormDemo'
import { useLocale } from '#/components/LocaleProvider'
import { registrationSpec } from '#/examples/specs'

export default function ContentDemo() {
  const { locale } = useLocale()
  // The words the bricks bring themselves: « Oui », « Choisir un pays »…
  setFkTranslations(locale === 'fr' ? frFkTranslations : {})

  return <FormDemo spec={registrationSpec} />
}
