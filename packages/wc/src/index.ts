export type * from './components.d.ts';
export { h } from '@stencil/core';
export type { VNode } from '@stencil/core';
export {
  registerBrick,
  registerBricks,
  getBrick,
  getBrickMolds,
  getBrickMoldsGroupedByCategory,
  newBrickSpec,
} from './registry/registry';
export type { AnyBrick } from './registry/registry';
export { createBrick } from './registry/create-brick';
export type { WcBrickConfigs, WcBrickProps, BrickRenderFn } from './registry/create-brick';
export {
  registerDefaultBricks,
  textInputBrick,
  emailBrick,
  passwordBrick,
  urlBrick,
  phoneBrick,
  textareaBrick,
  numberBrick,
  dateBrick,
  timeBrick,
  datetimeBrick,
  selectBrick,
  multiSelectBrick,
  radioBrick,
  selectBoxesBrick,
  checkboxBrick,
  tagsBrick,
  signatureBrick,
  addressBrick,
  codeBrick,
  fileBrick,
  dataGridBrick,
  hiddenBrick,
  contentBrick,
  recapBrick,
  nestedFormBrick,
  groupBrick,
  rowBrick,
  columnBrick,
  stepperBrick,
  tabsBrick,
} from './registry/default-bricks';
export type {
  BrickDropDetail,
  BrickConfigsChangeDetail,
  BrickStylesChangeDetail,
  BrickValidationsChangeDetail,
  BrickRulesChangeDetail,
  BrickPathDetail,
  SpecChangeDetail,
  DataChangeDetail,
  BrickReviewChangeDetail,
  ReviewChangeDetail,
} from './utils/events';
export {
  setFkTranslations,
  registerFkTranslations,
  setFkLocale,
  fkLocaleFallbacks,
  setFkContentLocales,
  fkContentLocales,
  onFkI18nChange,
  fkT,
  fkTOr,
  frFkTranslations,
  enFkTranslations,
} from './i18n/i18n';
export type { FkTranslations, FkLocale } from './i18n/i18n';
// Where "today" is read by the limits of a date (`Africa/Lome`), when not where the browser is.
export { setFkTimeZone, fkTimeZone } from '@streamline-pulse/formkrafter-core';
// The default validation messages of a language, as the server words them (any host language).
export { registerValidationMessages } from '@streamline-pulse/formkrafter-core';
