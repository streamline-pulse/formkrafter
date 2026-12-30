/* eslint-disable */
/* tslint:disable */
/* auto-generated vue proxies */
import { defineContainer, type StencilVueComponent } from '@stencil/vue-output-target/runtime';

import type { JSX } from '@streamline-pulse/formkrafter-wc/dist/components';

import { defineCustomElement as defineFkAddressSearch } from '@streamline-pulse/formkrafter-wc/dist/components/fk-address-search.js';
import { defineCustomElement as defineFkBrickActions } from '@streamline-pulse/formkrafter-wc/dist/components/fk-brick-actions.js';
import { defineCustomElement as defineFkBrickList } from '@streamline-pulse/formkrafter-wc/dist/components/fk-brick-list.js';
import { defineCustomElement as defineFkBrickMoldItem } from '@streamline-pulse/formkrafter-wc/dist/components/fk-brick-mold-item.js';
import { defineCustomElement as defineFkBrickNotFound } from '@streamline-pulse/formkrafter-wc/dist/components/fk-brick-not-found.js';
import { defineCustomElement as defineFkBrickRender } from '@streamline-pulse/formkrafter-wc/dist/components/fk-brick-render.js';
import { defineCustomElement as defineFkCodeEditor } from '@streamline-pulse/formkrafter-wc/dist/components/fk-code-editor.js';
import { defineCustomElement as defineFkDataGrid } from '@streamline-pulse/formkrafter-wc/dist/components/fk-data-grid.js';
import { defineCustomElement as defineFkDateInput } from '@streamline-pulse/formkrafter-wc/dist/components/fk-date-input.js';
import { defineCustomElement as defineFkDocumentReader } from '@streamline-pulse/formkrafter-wc/dist/components/fk-document-reader.js';
import { defineCustomElement as defineFkDropArea } from '@streamline-pulse/formkrafter-wc/dist/components/fk-drop-area.js';
import { defineCustomElement as defineFkEmptyForm } from '@streamline-pulse/formkrafter-wc/dist/components/fk-empty-form.js';
import { defineCustomElement as defineFkFileInput } from '@streamline-pulse/formkrafter-wc/dist/components/fk-file-input.js';
import { defineCustomElement as defineFkFormBuilder } from '@streamline-pulse/formkrafter-wc/dist/components/fk-form-builder.js';
import { defineCustomElement as defineFkFormRender } from '@streamline-pulse/formkrafter-wc/dist/components/fk-form-render.js';
import { defineCustomElement as defineFkFormReview } from '@streamline-pulse/formkrafter-wc/dist/components/fk-form-review.js';
import { defineCustomElement as defineFkGeoMap } from '@streamline-pulse/formkrafter-wc/dist/components/fk-geo-map.js';
import { defineCustomElement as defineFkKeyValue } from '@streamline-pulse/formkrafter-wc/dist/components/fk-key-value.js';
import { defineCustomElement as defineFkNumberInput } from '@streamline-pulse/formkrafter-wc/dist/components/fk-number-input.js';
import { defineCustomElement as defineFkPhoneInput } from '@streamline-pulse/formkrafter-wc/dist/components/fk-phone-input.js';
import { defineCustomElement as defineFkPropertyPanel } from '@streamline-pulse/formkrafter-wc/dist/components/fk-property-panel.js';
import { defineCustomElement as defineFkRulesEditor } from '@streamline-pulse/formkrafter-wc/dist/components/fk-rules-editor.js';
import { defineCustomElement as defineFkSelectInput } from '@streamline-pulse/formkrafter-wc/dist/components/fk-select-input.js';
import { defineCustomElement as defineFkSignatureInput } from '@streamline-pulse/formkrafter-wc/dist/components/fk-signature-input.js';
import { defineCustomElement as defineFkSlotPicker } from '@streamline-pulse/formkrafter-wc/dist/components/fk-slot-picker.js';
import { defineCustomElement as defineFkStepper } from '@streamline-pulse/formkrafter-wc/dist/components/fk-stepper.js';
import { defineCustomElement as defineFkTabs } from '@streamline-pulse/formkrafter-wc/dist/components/fk-tabs.js';
import { defineCustomElement as defineFkTranslationReview } from '@streamline-pulse/formkrafter-wc/dist/components/fk-translation-review.js';
import { defineCustomElement as defineFkUnitInput } from '@streamline-pulse/formkrafter-wc/dist/components/fk-unit-input.js';
import { defineCustomElement as defineFkVariablePicker } from '@streamline-pulse/formkrafter-wc/dist/components/fk-variable-picker.js';



export const FkAddressSearch: StencilVueComponent<JSX.FkAddressSearch> = /*@__PURE__*/ defineContainer<JSX.FkAddressSearch>('fk-address-search', defineFkAddressSearch, [
  'value',
  'searchUrl',
  'countryCodes',
  'language',
  'placeholder',
  'disabled',
  'readOnly',
  'minChars',
  'addressChange'
], [
  'addressChange'
]);


export const FkBrickActions: StencilVueComponent<JSX.FkBrickActions> = /*@__PURE__*/ defineContainer<JSX.FkBrickActions>('fk-brick-actions', defineFkBrickActions, [
  'path',
  'label',
  'selected',
  'brickRemove',
  'brickDuplicate',
  'brickDrop',
  'brickSelect',
  'brickStep'
], [
  'brickRemove',
  'brickDuplicate',
  'brickDrop',
  'brickSelect',
  'brickStep'
]);


export const FkBrickList: StencilVueComponent<JSX.FkBrickList> = /*@__PURE__*/ defineContainer<JSX.FkBrickList>('fk-brick-list', defineFkBrickList, [
  'locale'
]);


export const FkBrickMoldItem: StencilVueComponent<JSX.FkBrickMoldItem> = /*@__PURE__*/ defineContainer<JSX.FkBrickMoldItem>('fk-brick-mold-item', defineFkBrickMoldItem, [
  'brickMold',
  'brickAdd'
], [
  'brickAdd'
]);


export const FkBrickNotFound: StencilVueComponent<JSX.FkBrickNotFound> = /*@__PURE__*/ defineContainer<JSX.FkBrickNotFound>('fk-brick-not-found', defineFkBrickNotFound);


export const FkBrickRender: StencilVueComponent<JSX.FkBrickRender> = /*@__PURE__*/ defineContainer<JSX.FkBrickRender>('fk-brick-render', defineFkBrickRender, [
  'brickSpec',
  'rootSpec',
  'data',
  'readData',
  'dataMap',
  'path',
  'editable',
  'readOnly',
  'disabled',
  'selectedPath',
  'errors',
  'annotations',
  'notes',
  'editableKeys',
  'reviewable',
  'locale',
  'utils',
  'brickDataChange',
  'brickConfigsChange',
  'brickStylesChange',
  'brickValidationsChange',
  'brickRulesChange',
  'brickRemove',
  'brickDuplicate',
  'brickReviewChange'
], [
  'brickDataChange',
  'brickConfigsChange',
  'brickStylesChange',
  'brickValidationsChange',
  'brickRulesChange',
  'brickRemove',
  'brickDuplicate',
  'brickReviewChange'
]);


export const FkCodeEditor: StencilVueComponent<JSX.FkCodeEditor> = /*@__PURE__*/ defineContainer<JSX.FkCodeEditor>('fk-code-editor', defineFkCodeEditor, [
  'value',
  'placeholder',
  'completions',
  'codeChange'
], [
  'codeChange'
]);


export const FkDataGrid: StencilVueComponent<JSX.FkDataGrid> = /*@__PURE__*/ defineContainer<JSX.FkDataGrid>('fk-data-grid', defineFkDataGrid, [
  'spec',
  'value',
  'currentValue',
  'disabled',
  'readOnly',
  'locale',
  'utils',
  'annotations',
  'notes',
  'errors',
  'reviewable',
  'editableKeys',
  'dataMap',
  'gridValueChange',
  'brickReviewChange'
], [
  'gridValueChange',
  'brickReviewChange'
]);


export const FkDateInput: StencilVueComponent<JSX.FkDateInput> = /*@__PURE__*/ defineContainer<JSX.FkDateInput>('fk-date-input', defineFkDateInput, [
  'kind',
  'value',
  'validations',
  'dataMap',
  'disabled',
  'readOnly',
  'invalid',
  'required',
  'locale',
  'placeholder',
  'accessibleLabel',
  'dateValueChange'
], [
  'dateValueChange'
]);


export const FkDocumentReader: StencilVueComponent<JSX.FkDocumentReader> = /*@__PURE__*/ defineContainer<JSX.FkDocumentReader>('fk-document-reader', defineFkDocumentReader, [
  'value',
  'currentValue',
  'accept',
  'capture',
  'readUrl',
  'uploadUrl',
  'keepFile',
  'fields',
  'language',
  'context',
  'disabled',
  'readOnly',
  'documentChange'
], [
  'documentChange'
]);


export const FkDropArea: StencilVueComponent<JSX.FkDropArea> = /*@__PURE__*/ defineContainer<JSX.FkDropArea>('fk-drop-area', defineFkDropArea, [
  'path',
  'empty',
  'brickDrop'
], [
  'brickDrop'
]);


export const FkEmptyForm: StencilVueComponent<JSX.FkEmptyForm> = /*@__PURE__*/ defineContainer<JSX.FkEmptyForm>('fk-empty-form', defineFkEmptyForm);


export const FkFileInput: StencilVueComponent<JSX.FkFileInput> = /*@__PURE__*/ defineContainer<JSX.FkFileInput>('fk-file-input', defineFkFileInput, [
  'value',
  'currentValue',
  'disabled',
  'validations',
  'configs',
  'locale',
  'uploadUrl',
  'multiple',
  'fileValueChange'
], [
  'fileValueChange'
]);


export const FkFormBuilder: StencilVueComponent<JSX.FkFormBuilder> = /*@__PURE__*/ defineContainer<JSX.FkFormBuilder>('fk-form-builder', defineFkFormBuilder, [
  'spec',
  'data',
  'context',
  'contextFields',
  'locales',
  'locale',
  'height',
  'specChange'
], [
  'specChange'
]);


export const FkFormRender: StencilVueComponent<JSX.FkFormRender> = /*@__PURE__*/ defineContainer<JSX.FkFormRender>('fk-form-render', defineFkFormRender, [
  'spec',
  'data',
  'context',
  'editable',
  'readOnly',
  'disabled',
  'showSubmit',
  'submitLabel',
  'selectedPath',
  'locale',
  'annotations',
  'notes',
  'editableKeys',
  'reviewable',
  'formDataChange',
  'formSubmit',
  'validityChange'
], [
  'formDataChange',
  'formSubmit',
  'validityChange'
]);


export const FkFormReview: StencilVueComponent<JSX.FkFormReview> = /*@__PURE__*/ defineContainer<JSX.FkFormReview>('fk-form-review', defineFkFormReview, [
  'spec',
  'data',
  'context',
  'locale',
  'reviews',
  'notes',
  'reviewChange'
], [
  'reviewChange'
]);


export const FkGeoMap: StencilVueComponent<JSX.FkGeoMap> = /*@__PURE__*/ defineContainer<JSX.FkGeoMap>('fk-geo-map', defineFkGeoMap, [
  'value',
  'mode',
  'center',
  'zoom',
  'tileUrl',
  'attribution',
  'height',
  'disabled',
  'readOnly',
  'manual',
  'layerUrl',
  'layerCodeProperty',
  'layerNameProperty',
  'selected',
  'currentSelected',
  'multiple',
  'geoChange',
  'layerChange'
], [
  'geoChange',
  'layerChange'
]);


export const FkKeyValue: StencilVueComponent<JSX.FkKeyValue> = /*@__PURE__*/ defineContainer<JSX.FkKeyValue>('fk-key-value', defineFkKeyValue, [
  'value',
  'keyLabel',
  'valueLabel',
  'variables',
  'disabled',
  'readOnly',
  'keyValueChange'
], [
  'keyValueChange'
]);


export const FkNumberInput: StencilVueComponent<JSX.FkNumberInput> = /*@__PURE__*/ defineContainer<JSX.FkNumberInput>('fk-number-input', defineFkNumberInput, [
  'value',
  'locale',
  'placeholder',
  'disabled',
  'readOnly',
  'invalid',
  'required',
  'numberValueChange'
], [
  'numberValueChange'
]);


export const FkPhoneInput: StencilVueComponent<JSX.FkPhoneInput> = /*@__PURE__*/ defineContainer<JSX.FkPhoneInput>('fk-phone-input', defineFkPhoneInput, [
  'value',
  'startingCountry',
  'countries',
  'preferredCountries',
  'locale',
  'mask',
  'placeholder',
  'accessibleLabel',
  'disabled',
  'readOnly',
  'invalid',
  'required',
  'phoneChange'
], [
  'phoneChange'
]);


export const FkPropertyPanel: StencilVueComponent<JSX.FkPropertyPanel> = /*@__PURE__*/ defineContainer<JSX.FkPropertyPanel>('fk-property-panel', defineFkPropertyPanel, [
  'brick',
  'path',
  'fields',
  'answers',
  'locales',
  'locale',
  'editLocale',
  'sourceLocale',
  'editDir',
  'brickConfigsChange',
  'brickValidationsChange',
  'brickStylesChange'
], [
  'brickConfigsChange',
  'brickValidationsChange',
  'brickStylesChange'
]);


export const FkRulesEditor: StencilVueComponent<JSX.FkRulesEditor> = /*@__PURE__*/ defineContainer<JSX.FkRulesEditor>('fk-rules-editor', defineFkRulesEditor, [
  'brick',
  'path',
  'fields',
  'brickRulesChange'
], [
  'brickRulesChange'
]);


export const FkSelectInput: StencilVueComponent<JSX.FkSelectInput> = /*@__PURE__*/ defineContainer<JSX.FkSelectInput>('fk-select-input', defineFkSelectInput, [
  'configs',
  'value',
  'currentValue',
  'disabled',
  'multiple',
  'invalid',
  'required',
  'dataMap',
  'accessibleLabel',
  'selectValueChange'
], [
  'selectValueChange'
]);


export const FkSignatureInput: StencilVueComponent<JSX.FkSignatureInput> = /*@__PURE__*/ defineContainer<JSX.FkSignatureInput>('fk-signature-input', defineFkSignatureInput, [
  'value',
  'disabled',
  'signatureChange'
], [
  'signatureChange'
]);


export const FkSlotPicker: StencilVueComponent<JSX.FkSlotPicker> = /*@__PURE__*/ defineContainer<JSX.FkSlotPicker>('fk-slot-picker', defineFkSlotPicker, [
  'value',
  'slotsUrl',
  'rules',
  'locale',
  'disabled',
  'readOnly',
  'slotPick'
], [
  'slotPick'
]);


export const FkStepper: StencilVueComponent<JSX.FkStepper> = /*@__PURE__*/ defineContainer<JSX.FkStepper>('fk-stepper', defineFkStepper, [
  'stepLabels',
  'editable',
  'readOnly',
  'spec',
  'dataMap',
  'locale',
  'errors',
  'stepTouch',
  'stepperSubmit'
], [
  'stepTouch',
  'stepperSubmit'
]);


export const FkTabs: StencilVueComponent<JSX.FkTabs> = /*@__PURE__*/ defineContainer<JSX.FkTabs>('fk-tabs', defineFkTabs, [
  'tabLabels',
  'editable',
  'spec',
  'dataMap',
  'locale',
  'errors',
  'stepTouch'
], [
  'stepTouch'
]);


export const FkTranslationReview: StencilVueComponent<JSX.FkTranslationReview> = /*@__PURE__*/ defineContainer<JSX.FkTranslationReview>('fk-translation-review', defineFkTranslationReview, [
  'spec',
  'sourceLocale',
  'targetLocale',
  'sourceName',
  'targetName',
  'targetDir',
  'locale',
  'translationApply',
  'translationCancel'
], [
  'translationApply',
  'translationCancel'
]);


export const FkUnitInput: StencilVueComponent<JSX.FkUnitInput> = /*@__PURE__*/ defineContainer<JSX.FkUnitInput>('fk-unit-input', defineFkUnitInput, [
  'kind',
  'value',
  'currentValue',
  'units',
  'defaultUnit',
  'amountLabel',
  'unitLabel',
  'placeholder',
  'disabled',
  'readOnly',
  'invalid',
  'required',
  'unitAmountChange'
], [
  'unitAmountChange'
]);


export const FkVariablePicker: StencilVueComponent<JSX.FkVariablePicker> = /*@__PURE__*/ defineContainer<JSX.FkVariablePicker>('fk-variable-picker', defineFkVariablePicker, [
  'variables',
  'variablePick'
], [
  'variablePick'
]);


