export { BrickType } from "./utils/brick-type.js";
export { BrickMold } from "./utils/brick-mold.js";
export { DropType, BrickMoldDropType, BrickSpecDropType } from "./utils/drop-type.js";

export { BrickStyles } from "./utils/brick-styles.js";
export { BrickBaseConfigs, CommonBrickProps, WithBrickBaseConfigs } from "./utils/common-brick-props.js";
export {
    BrickLayout,
    BrickSpec,
    RowTrack,
    buildValidationSchema,
    iterateBricks,
    iterateSchemaBricks,
    defaultFormData,
    rowScope,
    effectiveValidations,
    labelled,
    startingValue,
    MOMENT_BRICKS,
} from "./utils/brick-spec.js";

// Dates and times: the limits a field sets, and what "today" is
export {
    ClosedDate,
    FormClock,
    Moment,
    MomentBound,
    MomentKind,
    MomentLimit,
    addMonths,
    civilFromDays,
    dayNumber,
    daysFromCivil,
    daysInMonth,
    fkTimeZone,
    formatIsoMoment,
    formatMoment,
    isoDay,
    isoWeekday,
    localNow,
    parseMoment,
    parseTypedDate,
    resolveMoment,
    setFkTimeZone
} from "./utils/moments.js";
export {
    CalendarMonth,
    calendarMonth,
    calendarYears,
    dayBounds,
    dayName,
    dayOf
} from "./utils/calendar.js";
export { CheckContext, DayRules, dayRules, valueRefusal } from "./validators/checks.js";

// Values that follow the other answers: calculated fields, hidden fields emptied
export { Calculation, calculate, calculationOf, isCalculated, sameValue } from "./utils/calculate.js";
export { PrepareOptions, prepareFormData, tidyText } from "./utils/prepare.js";
export { UniqueCheck, UniqueReuse, UniquenessKeeper, collectUniqueChecks, repeatedAnswers } from "./utils/unique.js";
export { editNumberText, formatNumberText, parseNumberText } from "./utils/number-text.js";
export { applyLogic, logicProblem, logicScope, roundTo } from "./utils/logic.js";
export { FormulaError, parseFormula, printFormula } from "./utils/formula.js";

// Per-brick data plumbing, shared by every renderer
export { getBrickData, wrapBrickData } from "./utils/brick-data.js";

// Select option parsing, shared by every renderer
export { CheckedWhen, checkedWhen, partIsValid } from "./utils/checked-when.js";
export { SelectOption, normalizeOptions } from "./utils/options.js";
export { listedOptions } from "./validators/value-checks.js";
// Lists that follow other answers, shared by every renderer
export {
    ChoiceKeeper,
    ChoiceKeeperForm,
    OptionsFilter,
    OptionsRefParts,
    parseOptionsRef,
    resolveOptionsRef,
    writeOptionsRef
} from "./utils/choices.js";
export { BRICK_CATALOG, AI_EXCLUDED_BRICKS, CatalogBrick, CatalogConfig, CatalogDataType, catalogBrick } from "./ai/brick-catalog.js";
export { fromStrictSpec } from "./ai/from-strict-spec.js";

// Recap summarization, shared by every renderer
export { RecapItem, collectRecapItems } from "./utils/recap.js";

// Field introspection, for backends and assistants that read or fill a form
export { FieldDescriptor, CollectFieldsOptions, collectFields } from "./utils/fields.js";
export { IdentityFormat, IDENTITY_FORMATS, checkIdentity, checkFrNir, checkBjNpi, checkDigits, checkLuhn, checkFrSiren, checkFrSiret, checkBjIfu, checkIban, formatIban } from "./utils/identity.js";
export { MrzResult, parseMrz, mrzLines, mrzCheckDigit } from "./utils/mrz.js";
export { MeasureFamily, MeasureUnit, MeasureValue, MEASURE_FAMILIES, measureFamilyOf, measureUnits, unitOf, convertMeasure, measureValue, formatMeasure } from "./utils/units.js";
export { PLATE_FORMATS, REGISTRY_FORMATS, checkPlate, formatPlate, compactPlate, checkCompanyRegistry, formatCompanyRegistry } from "./utils/registries.js";
export { Slot, SlotRules, generateSlots, readSlots, groupSlotsByDay, slotDate } from "./utils/slots.js";
export { Country, CountryOption, PhoneParts, COUNTRIES, countryByCode, countryName, parseCountryList, listCountries, startingCountry, splitPhone, readPhone, toE164, isE164, formatPhone } from "./utils/countries.js";
export { InlineNode, MarkdownBlock, parseMarkdown, parseInlineMarkdown, inlineText, safeHref, safeImageSrc } from "./utils/markdown.js";
export { ratingStars } from "./utils/rating.js";
export { DocumentField, parseDocumentFields, parseDocumentFills, documentFillPatch } from "./utils/documents.js";

// Field review: annotations a reviewer leaves on a filled form
export { FieldAnnotation, FieldAnnotations, flaggedKeys } from "./review.js";

// Spec diagnostics
export { SpecIssue, SpecIssueCode, lintSpec } from "./utils/lint-spec.js";

// Brick identity, owned by the builder rather than the stored spec
export {
    ensureBrickUids,
    stripBrickUids,
    stripUidsFromPatches
} from "./ops/uids.js";

// Remote-options plumbing, shared by every renderer
export {
    interpolateTemplate,
    parseHeaderLines,
    appendSearchParam
} from "./utils/remote.js";

export { PanelBrickProps, InputBrickProps, CollectionBrickProps } from "./brick/types.js";
export { Brick, BrickProps } from "./brick/brick.js";

export {
    CommonUtils,
    PanelUtils,
    InputUtils,
    CollectionUtils,
    ActionUtils,
    Utils,
    getAffectedProperties,
    evalBrickCode,
    specUsesJavaScript,
    awaitsJsRuntime,
    prepareJsRuntime
} from "./brick/utils.js";

export { Rule } from "./rules/rule.js";
export { Effect } from "./rules/effect.js";
export {
    Validator,
    ValidationResult,
    SCHEMA_ERROR_KEY,
    validateBrickSpecData,
    validateBrickSpecDataDetailed,
    validateFormData,
    validationSchemaFailure
} from "./validators/validator.js";
export { linearRegExp } from "./validators/linear-regexp.js";
export {
    defaultValidationMessage,
    registerValidationMessages
} from "./validators/default-messages.js";
export { Validation } from "./validators/validation.js";
export { JSONSchemaType } from "./validators/json-schema-type.js";

export { services } from "./services/index.js";
export {
    TranslationService,
    TranslationRequest,
    TranslationProposal
} from "./services/translation-service.js";
export {
    JsRunnerService,
    JsValidationResult,
    SandboxJsRunnerService
} from "./services/js-runner-service.js";
export { JsRuntimeNotReadyError, isJsRuntimeReady, loadJsRuntime } from "./services/js-runtime.js";
export { UnsafeEvalJsRunnerService } from "./services/unsafe-js-runner-service.js";
export { runSandboxed } from "./services/sandbox-interpreter.js";
export { DataSourceService, FetchDataSourceService } from "./services/data-source-service.js";
export {
    FileLike,
    UploadedFile,
    FileUploadService,
    FileUploadOptions,
    Base64FileUploadService,
    UrlFileUploadService,
    UrlFileUploadDefaults
} from "./services/file-upload-service.js";

// Localized content
export {
    LocalizedText,
    isLocalizedObject,
    resolveLocalizedText,
    resolveLocalizedRecord
} from "./utils/localized-text.js";

// Chrome translations, shared by every renderer (web components, native)
export {
    FkTranslations,
    setFkTranslations,
    fkT,
    fkTOr,
    frFkTranslations,
    enFkTranslations,
    registerFkTranslations,
    setFkLocale,
    fkLocale,
    fkLocaleFallbacks,
    setFkContentLocales,
    fkContentLocales,
    onFkI18nChange,
    FkLocale
} from "./i18n.js";

// Spec operations
export { pointerFromPath, getBrickAt } from "./ops/pointer.js";
export {
    SpecUpdate,
    addBrick,
    removeBrick,
    moveBrick,
    duplicateBrick,
    updateBrickConfigs,
    updateBrickStyles,
    updateBrickValidations,
    updateBrickRules
} from "./ops/ops.js";
export { SpecHistory } from "./ops/history.js";
export type { Operation } from "fast-json-patch";

export { convertFormioForm } from "./compat/formio.js";
export type {
    FormioForm,
    FormioComponent,
    FormioConversionResult
} from "./compat/formio.js";
export { expandSpec, hasNestedForms } from "./utils/expand-spec.js";
export type { ExpandSpecOptions } from "./utils/expand-spec.js";
export { FetchSpecSourceService } from "./services/spec-source-service.js";
export type {
    SpecSourceService,
    FetchSpecSourceDefaults
} from "./services/spec-source-service.js";
export { FetchOptionSourceService } from "./services/option-source-service.js";
export { FilePickOptions, FilePickerService } from "./services/file-picker-service.js";
export { UniquenessQuestion, UniquenessService } from "./services/uniqueness-service.js";
export {
  DocumentReading,
  DocumentReadOptions,
  DocumentReaderService,
  FetchDocumentReaderDefaults,
  FetchDocumentReaderService,
  readDocumentReading,
} from "./services/document-reader-service.js";
export type {
    OptionSourceService,
    OptionCatalogEntry,
    FetchOptionSourceDefaults
} from "./services/option-source-service.js";

// Texts of a spec to translate
export {
    TRANSLATABLE_CONFIGS,
    TranslatableKind,
    TranslatableText,
    collectTranslatableTexts,
    countMissingTranslations,
    applyTranslations,
    translateSpec
} from "./utils/translatable-texts.js";
