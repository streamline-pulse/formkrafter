import { getNativeBrick, registerNativeBrick } from '../registry.js'
import { textBricks } from './text.js'
import { checkboxBrick } from './checkbox.js'
import { multiSelectBrick, selectBrick } from './select.js'
import { radioBrick } from './radio.js'
import { selectBoxesBrick } from './select-boxes.js'
import { tagsBrick } from './tags.js'
import { addressBrick } from './address.js'
import { stepperBrick } from './stepper.js'
import { tabsBrick } from './tabs.js'
import { contentBrick, hiddenBrick, recapBrick } from './output.js'
import { dataGridBrick } from './data-grid.js'
import { layoutBricks } from './layout.js'
import { geoAddressBrick, geoAreaBrick, geoLayerBrick, geoPointBrick } from './geo.js'
import { mrzBrick, nationalIdBrick } from './identity.js'
import { ibanBrick, moneyBrick, taxIdBrick } from './finance.js'
import { appointmentBrick, dateRangeBrick } from './time.js'
import { documentBrick } from './documents.js'
import { measureBrick } from './measures.js'
import { companyRegistryBrick, vehiclePlateBrick } from './registries.js'
import { alertBrick, dividerBrick, headingBrick, imageBrick } from './content.js'
import { consentBrick, ratingBrick, yesNoBrick } from './choices.js'
import { countryBrick, phoneBrick } from './countries.js'

const DEFAULTS_KEY = Symbol.for('formkrafter.native.defaultBricksRegistered')
const globalFlags = globalThis as unknown as Record<symbol, boolean | undefined>

export function registerDefaultNativeBricks(): void {
  if (globalFlags[DEFAULTS_KEY]) return
  globalFlags[DEFAULTS_KEY] = true

  const defaults = [
    // Le telephone avec indicatif passe avant la variante texte, qui garde le meme id.
    phoneBrick,
    ...textBricks,
    checkboxBrick,
    selectBrick,
    multiSelectBrick,
    radioBrick,
    selectBoxesBrick,
    tagsBrick,
    addressBrick,
    stepperBrick,
    tabsBrick,
    headingBrick,
    contentBrick,
    alertBrick,
    imageBrick,
    dividerBrick,
    ratingBrick,
    yesNoBrick,
    consentBrick,
    countryBrick,
    hiddenBrick,
    recapBrick,
    dataGridBrick,
    geoPointBrick,
    geoAreaBrick,
    geoAddressBrick,
    geoLayerBrick,
    nationalIdBrick,
    mrzBrick,
    taxIdBrick,
    ibanBrick,
    moneyBrick,
    appointmentBrick,
    dateRangeBrick,
    documentBrick,
    measureBrick,
    vehiclePlateBrick,
    companyRegistryBrick,
    ...layoutBricks,
  ]
  for (const brick of defaults) {
    if (!getNativeBrick(brick.type, brick.id)) registerNativeBrick(brick)
  }
}
