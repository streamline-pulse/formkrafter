import { stripBrickUids } from "../ops/uids.js";
import type { BrickSpec } from "../utils/brick-spec.js";
import type { Validation } from "../validators/validation.js";
import type { Rule } from "../rules/rule.js";
import { parseTypedDate, type ClosedDate } from "../utils/moments.js";
import { localMoment, translateCustom, translateLimit, type FieldKind } from "./formio-custom.js";

export type FormioOptionList = Array<
    Record<string, unknown> | string | number | boolean
>;

export interface FormioComponent {
    type?: string;
    key?: string;
    label?: string;
    title?: string;
    placeholder?: string;
    description?: string;
    tooltip?: string;
    defaultValue?: unknown;
    disabled?: boolean;
    hidden?: boolean;
    multiple?: boolean;
    prefix?: string;
    suffix?: string;
    inputMask?: string;
    html?: string;
    content?: string;
    legend?: string;
    input?: boolean;
    tableView?: boolean;
    components?: FormioComponent[];
    columns?: Array<{ components?: FormioComponent[]; width?: number }>;
    values?: FormioOptionList;
    data?: {
        values?: FormioOptionList;
        json?: FormioOptionList;
        url?: string;
    };
    dataSrc?: string;
    valueProperty?: string;
    template?: string;
    searchField?: string;
    storage?: string;
    url?: string;
    filePattern?: string;
    logic?: Array<{
        name?: string;
        trigger?: { type?: string; javascript?: string; simple?: unknown };
        actions?: Array<{
            name?: string;
            type?: string;
            state?: boolean;
            property?: { value?: string; type?: string };
        }>;
    }>;
    validate?: {
        required?: boolean;
        minLength?: number;
        maxLength?: number;
        min?: number;
        max?: number;
        step?: number | string;
        pattern?: string;
        custom?: string;
        customMessage?: string;
        json?: unknown;
        minWords?: number | string;
        maxWords?: number | string;
        minSelectedCount?: number | string;
        maxSelectedCount?: number | string;
        minYear?: number | string;
        maxYear?: number | string;
        unique?: boolean;
        onlyAvailableItems?: boolean;
    };
    /** Messages by validator. */
    errors?: Record<string, unknown>;
    errorLabel?: string;
    validateOn?: string;
    unique?: boolean;
    case?: string;
    truncateMultipleSpaces?: boolean;
    decimalLimit?: number | string;
    delimiter?: boolean | string;
    fileMinSize?: string;
    fileMaxSize?: string;
    minDate?: string | null;
    maxDate?: string | null;
    defaultDate?: string;
    dayFirst?: boolean;
    datePicker?: FormioCalendar;
    widget?: FormioCalendar | string | null;
    calculateValue?: unknown;
    customDefaultValue?: unknown;
    conditional?: {
        show?: boolean | string;
        when?: string | null;
        eq?: unknown;
    };
    customConditional?: string;
    enableTime?: boolean;
    enableDate?: boolean;
    [extra: string]: unknown;
}

export interface FormioCalendar {
    type?: string;
    minDate?: string | null;
    maxDate?: string | null;
    disable?: unknown;
    disabledDates?: unknown;
    disableWeekends?: boolean;
    disableWeekdays?: boolean;
    disableFunction?: unknown;
    [extra: string]: unknown;
}

export interface FormioForm {
    display?: string;
    title?: string;
    name?: string;
    components?: FormioComponent[];
    [extra: string]: unknown;
}

export interface FormioConversionResult {
    spec: BrickSpec;
    warnings: string[];
}

type Converter = {
    nextUid: () => string;
    warn: (message: string) => void;
    uploadUrls: Map<string, number>;
    /** What each field holds, for the code that reads the others. */
    fields: Map<string, FieldKind>;
};

const INPUT_TYPE_MAP: Record<
    string,
    { id: string; dataType: BrickSpec["dataType"]; name: string }
> = {
    textfield: { id: "text", dataType: "string", name: "Text" },
    textarea: { id: "textarea", dataType: "string", name: "Text area" },
    number: { id: "number", dataType: "number", name: "Number" },
    currency: { id: "number", dataType: "number", name: "Currency" },
    password: { id: "password", dataType: "string", name: "Password" },
    email: { id: "email", dataType: "string", name: "Email" },
    url: { id: "url", dataType: "string", name: "URL" },
    phoneNumber: { id: "phone", dataType: "string", name: "Phone" },
    day: { id: "date", dataType: "string", name: "Date" },
    time: { id: "time", dataType: "string", name: "Time" },
    checkbox: { id: "checkbox", dataType: "boolean", name: "Checkbox" },
    hidden: { id: "hidden", dataType: "string", name: "Hidden" },
    tags: { id: "tags", dataType: "array", name: "Tags" },
    radio: { id: "radio", dataType: "string", name: "Radio" },
    signature: { id: "signature", dataType: "string", name: "Signature" },
    address: { id: "address", dataType: "string", name: "Address" },
};

export function convertFormioForm(form: FormioForm): FormioConversionResult {
    const warnings: string[] = [];
    let counter = 0;
    const ctx: Converter = {
        nextUid: () => `fio-${++counter}`,
        warn: (message) => warnings.push(message),
        uploadUrls: new Map(),
        fields: new Map(),
    };
    collectKinds(form.components ?? [], ctx.fields);

    let children = convertComponents(form.components ?? [], ctx);

    if (form.display === "wizard") {
        children = [
            {
                type: "panel",
                id: "stepper",
                name: "Wizard",
                configs: {
                    uid: ctx.nextUid(),
                    key: "steps",
                    validateSteps: true,
                    allowStepClick: true,
                    showSubmit: true,
                },
                children,
            },
        ];
    }

    const spec: BrickSpec = {
        type: "panel",
        id: "column",
        name: form.title ?? "Form",
        configs: { uid: ctx.nextUid(), key: form.name ?? "form" },
        children,
    };

    for (const [url, count] of ctx.uploadUrls) {
        warnings.push(
            `${count} file component(s) store uploads at "${url}" (kept as the uploadUrl config) — configure services.fileUploadService with UrlFileUploadService to upload there`
        );
    }

    return { spec: stripBrickUids(spec), warnings };
}

const CHOICES = new Set(["select", "radio"]);

const kindOf = (component: FormioComponent): FieldKind => {
    const type = component.type ?? "textfield";
    if (component.multiple === true) return "other";
    if (type === "datetime") return dateBrick(component) === "time" ? "string" : (dateBrick(component) as FieldKind);
    if (type === "day") return "date";
    if (CHOICES.has(type)) return "string";
    const dataType = INPUT_TYPE_MAP[type]?.dataType;
    return dataType === "string" || dataType === "number" || dataType === "boolean" ? dataType : "other";
};

function collectKinds(components: FormioComponent[], fields: Map<string, FieldKind>): void {
    for (const component of components) {
        if (component.key && !fields.has(component.key)) fields.set(component.key, kindOf(component));
        collectKinds(component.components ?? [], fields);
        for (const column of component.columns ?? []) collectKinds(column.components ?? [], fields);
    }
}

const dateBrick = (component: FormioComponent): "date" | "datetime" | "time" => {
    if (component.enableDate === false) return "time";
    return component.enableTime === false ? "date" : "datetime";
};

function convertComponents(
    components: FormioComponent[],
    ctx: Converter
): BrickSpec[] {
    const bricks: BrickSpec[] = [];
    for (const component of components) {
        bricks.push(...convertComponent(component, ctx));
    }
    return bricks;
}

function convertComponent(
    component: FormioComponent,
    ctx: Converter
): BrickSpec[] {
    const type = component.type ?? "textfield";

    if (type === "button") {
        ctx.warn(
            `button "${component.key ?? component.label ?? "?"}" skipped — FormKrafter renders its own submit action`
        );
        return [];
    }

    if (type === "content" || type === "htmlelement") {
        return [
            withCommon(component, ctx, {
                type: "output",
                dataType: "void",
                id: "content",
                name: "Content",
                configs: {
                    uid: ctx.nextUid(),
                    key: component.key ?? ctx.nextUid(),
                    content: String(component.html ?? component.content ?? ""),
                    format: "html",
                },
            }),
        ];
    }

    if (type === "panel" || type === "fieldset" || type === "well") {
        return [
            withCommon(component, ctx, {
                type: "panel",
                id: "group",
                name: component.title ?? component.legend ?? "Group",
                configs: {
                    uid: ctx.nextUid(),
                    key: component.key ?? ctx.nextUid(),
                    label: component.title ?? component.legend ?? component.label,
                },
                children: convertComponents(component.components ?? [], ctx),
            }),
        ];
    }

    if (type === "container") {
        ctx.warn(
            `container "${component.key ?? "?"}" flattened — FormKrafter stores data flat outside collections`
        );
        return [
            {
                type: "panel",
                id: "group",
                name: "Group",
                configs: {
                    uid: ctx.nextUid(),
                    key: component.key ?? ctx.nextUid(),
                    label: component.label,
                },
                children: convertComponents(component.components ?? [], ctx),
            },
        ];
    }

    if (type === "columns") {
        return [
            {
                type: "panel",
                id: "row",
                name: "Row",
                configs: { uid: ctx.nextUid(), key: component.key ?? ctx.nextUid() },
                children: (component.columns ?? []).map((column) => ({
                    type: "panel" as const,
                    id: "column",
                    name: "Column",
                    configs: { uid: ctx.nextUid(), key: ctx.nextUid() },
                    children: convertComponents(column.components ?? [], ctx),
                })),
            },
        ];
    }

    if (type === "tabs") {
        return [
            {
                type: "panel",
                id: "tabs",
                name: "Tabs",
                configs: {
                    uid: ctx.nextUid(),
                    key: component.key ?? ctx.nextUid(),
                    validateTabs: false,
                },
                children: (component.components ?? []).map((tab) => ({
                    type: "panel" as const,
                    id: "group",
                    name: tab.label ?? "Tab",
                    configs: {
                        uid: ctx.nextUid(),
                        key: tab.key ?? ctx.nextUid(),
                        label: tab.label,
                    },
                    children: convertComponents(tab.components ?? [], ctx),
                })),
            },
        ];
    }

    if (type === "datagrid" || type === "editgrid") {
        if (type === "editgrid") {
            ctx.warn(
                `editgrid "${component.key ?? "?"}" converted to a data-grid — row templates are not preserved`
            );
        }
        return [
            withCommon(component, ctx, {
                type: "collection",
                dataType: "array",
                id: "data-grid",
                name: "Data grid",
                configs: {
                    uid: ctx.nextUid(),
                    key: component.key ?? ctx.nextUid(),
                    label: component.label,
                },
                children: convertComponents(component.components ?? [], ctx),
            }),
        ];
    }

    if (type === "datetime") {
        const id = dateBrick(component);
        return [
            withCommon(component, ctx, {
                type: "input",
                dataType: "string",
                id,
                name: { date: "Date", datetime: "Date & time", time: "Time" }[id],
                configs: baseConfigs(component, ctx),
            }),
        ];
    }

    if (type === "select") {
        return [convertSelect(component, ctx)];
    }

    if (type === "selectboxes") {
        return [
            withCommon(component, ctx, {
                type: "input",
                dataType: "array",
                id: "select-boxes",
                name: "Select boxes",
                configs: {
                    ...baseConfigs(component, ctx),
                    optionsSource: "static",
                    options: emitOptions(staticOptions(component.values), component, ctx),
                },
            }),
        ];
    }

    if (type === "radio") {
        return [
            withCommon(component, ctx, {
                type: "input",
                dataType: "string",
                id: "radio",
                name: "Radio",
                configs: {
                    ...baseConfigs(component, ctx),
                    optionsSource: "static",
                    options: emitOptions(staticOptions(component.values), component, ctx),
                },
            }),
        ];
    }

    if (type === "form") {
        const ref = String(
            component.form ?? component.path ?? component.src ?? ""
        );
        ctx.warn(
            `nested form "${component.key ?? "?"}" references "${ref}" — configure services.specSourceService so it can be resolved`
        );
        return [
            withCommon(component, ctx, {
                type: "panel",
                id: "nested-form",
                name: "Nested form",
                configs: {
                    uid: ctx.nextUid(),
                    key: component.key ?? ctx.nextUid(),
                    label: component.label,
                    specRef: ref,
                },
            }),
        ];
    }

    if (type === "file") {
        const configs = baseConfigs(component, ctx);
        if (component.filePattern && component.filePattern !== "*") {
            configs.accept = component.filePattern;
        }
        configs.multiple = component.multiple === true;
        if (component.storage === "url" && component.url) {
            configs.uploadUrl = component.url;
            ctx.uploadUrls.set(
                component.url,
                (ctx.uploadUrls.get(component.url) ?? 0) + 1
            );
        }
        return [
            withCommon(component, ctx, {
                type: "input",
                dataType: component.multiple ? "array" : "object",
                id: "file",
                name: "File",
                configs,
            }),
        ];
    }

    const mapped = INPUT_TYPE_MAP[type];
    if (mapped) {
        if (type === "day") {
            ctx.warn(
                `day "${component.key ?? "?"}" approximated with a date input`
            );
        }
        if (type === "currency") {
            ctx.warn(
                `currency "${component.key ?? "?"}" converted to a number with a prefix`
            );
        }
        const configs = baseConfigs(component, ctx);
        if (type === "currency" && !configs.prefix) {
            configs.prefix = String(component.currency ?? "$");
        }
        return [
            withCommon(component, ctx, {
                type: "input",
                dataType: mapped.dataType,
                id: mapped.id,
                name: mapped.name,
                configs,
            }),
        ];
    }

    ctx.warn(
        `unsupported component type "${type}" (key "${component.key ?? "?"}") skipped`
    );
    return [];
}

function convertSelect(component: FormioComponent, ctx: Converter): BrickSpec {
    const multiple = component.multiple === true;
    const configs = baseConfigs(component, ctx);

    if (component.dataSrc === "url" && component.data?.url) {
        configs.optionsSource = "remote";
        configs.optionsUrl = component.data.url;
        if (component.valueProperty) configs.valueKey = component.valueProperty;
        const templateKey = labelKeyFromTemplate(component.template);
        if (templateKey) configs.labelKey = templateKey;
        if (component.searchField) configs.searchParam = component.searchField;
    } else if (component.dataSrc === "json" && Array.isArray(component.data?.json)) {
        configs.optionsSource = "static";
        configs.options = emitOptions(jsonOptions(component, ctx), component, ctx);
    } else {
        if (component.dataSrc && !["values", "json", ""].includes(component.dataSrc)) {
            ctx.warn(
                `select "${component.key ?? "?"}" uses dataSrc "${component.dataSrc}" — converted to static options`
            );
        }
        configs.optionsSource = "static";
        configs.options = emitOptions(staticOptions(component.data?.values ?? component.values), component, ctx);
    }

    return withCommon(component, ctx, {
        type: "input",
        dataType: multiple ? "array" : "string",
        id: multiple ? "multi-select" : "select",
        name: multiple ? "Multi select" : "Select",
        configs,
    });
}

function isPlainOptionObject(
    item: unknown
): item is Record<string, unknown> {
    return item != null && typeof item === "object" && !Array.isArray(item);
}

function scalarOption(item: unknown): { label: string; value: string } {
    const text = String(item ?? "");
    return { label: text, value: text };
}

function jsonOptions(
    component: FormioComponent,
    ctx: Converter
): Array<{ label: string; value: string }> {
    const items = component.data?.json ?? [];
    const labelKey = labelKeyFromTemplate(component.template) ?? "label";
    let valueKey = component.valueProperty;
    if (!valueKey) {
        const firstObject = items.find(isPlainOptionObject);
        if (firstObject) {
            valueKey = "value" in firstObject ? "value" : labelKey;
            if (valueKey === labelKey) {
                ctx.warn(
                    `select "${component.key ?? "?"}" has no valueProperty — option labels are used as values`
                );
            }
        } else {
            valueKey = labelKey;
        }
    }
    return items.map((item) => {
        if (!isPlainOptionObject(item)) return scalarOption(item);
        return {
            label: String(item[labelKey] ?? item[valueKey!] ?? ""),
            value: String(item[valueKey!] ?? item[labelKey] ?? ""),
        };
    });
}

function labelKeyFromTemplate(template?: string): string | undefined {
    if (!template) return undefined;
    const match = /item\.([a-zA-Z0-9_.]+)/.exec(template);
    return match?.[1];
}

function staticOptions(
    values?: FormioOptionList
): Array<{ label: string; value: string }> {
    return (values ?? []).map((option) => {
        if (!isPlainOptionObject(option)) return scalarOption(option);
        return {
            label: String(option.label ?? option.value ?? ""),
            value: String(option.value ?? option.label ?? ""),
        };
    });
}

const LARGE_OPTIONS_THRESHOLD = 100;

function emitOptions(
    list: Array<{ label: string; value: string }>,
    component: FormioComponent,
    ctx: Converter
): string | Array<{ label: string; value: string }> {
    if (list.length > LARGE_OPTIONS_THRESHOLD) {
        ctx.warn(
            `"${component.key ?? "?"}" embeds ${list.length} static options — consider optionsSource "remote" or a shared catalog (optionsSource "catalog" + optionsRef) to keep the spec small`
        );
    }

    const compactable =
        list.length > 0 &&
        list.every(
            (option) =>
                option.label === option.value &&
                option.value !== "" &&
                option.value === option.value.trim() &&
                !option.value.includes("\n")
        );

    return compactable ? list.map((option) => option.value).join("\n") : list;
}

function baseConfigs(
    component: FormioComponent,
    ctx: Converter
): Record<string, unknown> & { uid: string; key: string } {
    const configs: Record<string, unknown> & { uid: string; key: string } = {
        uid: ctx.nextUid(),
        key: component.key ?? ctx.nextUid(),
    };
    if (component.label) configs.label = component.label;
    if (component.placeholder) configs.placeholder = component.placeholder;
    if (component.description) configs.description = component.description;
    const defaultValue = startingValue(component, ctx);
    if (defaultValue !== undefined) configs.defaultValue = defaultValue;
    if (component.validate?.step != null && component.validate.step !== "") {
        configs.step = component.validate.step;
    }
    if (component.disabled) configs.disabled = true;
    if (component.prefix) configs.prefix = component.prefix;
    if (component.suffix) configs.suffix = component.suffix;
    if (typeof component.inputMask === "string" && component.inputMask) {
        configs.mask = component.inputMask;
    }
    if (component.errorLabel) configs.errorLabel = component.errorLabel;
    if (component.validateOn === "blur" || component.validateOn === "submit") configs.validateOn = component.validateOn;
    if (component.delimiter && kindOf(component) === "number") configs.thousands = true;
    const textCase = { uppercase: "upper", lowercase: "lower" }[component.case ?? ""];
    if (textCase) configs.textCase = textCase;
    return configs;
}

const dateKind = (component: FormioComponent): "date" | "datetime" | undefined => {
    const kind = component.type === "datetime" || component.type === "day" ? kindOf(component) : undefined;
    return kind === "date" || kind === "datetime" ? kind : undefined;
};

/** The default value as the brick holds it: a date is an ISO text, or follows today. */
function startingValue(component: FormioComponent, ctx: Converter): unknown {
    const written = component.defaultValue === "" ? undefined : component.defaultValue;
    const kind = dateKind(component);
    if (!kind) return written ?? undefined;

    if (typeof written === "string") {
        const local = component.type === "day"
            ? parseTypedDate(written, component.dayFirst ? "DD/MM/YYYY" : "MM/DD/YYYY")
            : localMoment(written);
        if (local) return kind === "date" ? local.slice(0, 10) : local;
        if (/^[0/]+$/.test(written)) return undefined;
    }
    const start = written ?? (component.defaultDate || undefined);
    if (start === undefined || start === null) return undefined;
    const limit = translateLimit(start, kind, ctx.fields);
    if (limit !== undefined && (typeof limit === "string" || limit.base !== "field")) return limit;
    ctx.warn(`default date of "${component.key ?? "?"}" skipped — ${JSON.stringify(start)} is not a date, nor today or now with a gap`);
    return undefined;
}

function withCommon(
    component: FormioComponent,
    ctx: Converter,
    brick: BrickSpec
): BrickSpec {
    const validations = convertValidations(component, ctx);
    if (validations.length) brick.validations = validations;

    const conditionalRules = convertConditional(component, ctx);
    const rules = [...conditionalRules];

    if (component.hidden && conditionalRules.length === 0) {
        rules.push({
            name: "always hidden",
            type: "jsonLogic",
            logic: true,
            effects: [
                { property: { target: "hidden", type: "boolean" }, boolean: true },
            ],
        });
    }

    rules.push(...convertLogic(component, ctx));

    if (rules.length) brick.rules = rules;

    return brick;
}

function convertLogic(component: FormioComponent, ctx: Converter): Rule[] {
    const rules: Rule[] = [];

    for (const logic of component.logic ?? []) {
        const trigger = logic.trigger;
        if (trigger?.type !== "javascript" || !trigger.javascript) {
            ctx.warn(
                `logic "${logic.name ?? "?"}" on "${component.key ?? "?"}" skipped — only javascript triggers are converted`
            );
            continue;
        }

        const effects = [];
        for (const action of logic.actions ?? []) {
            if (action.type === "property" && action.property?.value) {
                effects.push({
                    property: {
                        target: action.property.value,
                        type: "boolean" as const,
                    },
                    boolean: action.state === true,
                });
            } else {
                ctx.warn(
                    `logic action "${action.name ?? action.type ?? "?"}" on "${component.key ?? "?"}" skipped — only property actions are converted`
                );
            }
        }
        if (!effects.length) continue;

        rules.push({
            name: logic.name ?? `formio logic (${component.key ?? "?"})`,
            type: "javaScript",
            code: [
                "const data = dataMap;",
                "const row = dataMap;",
                "let result = false;",
                trigger.javascript,
                "return result === true;",
            ].join("\n"),
            effects,
        });
    }

    return rules;
}

const bound = (raw: unknown): number | undefined => {
    if (raw == null || raw === "" || raw === false) return undefined;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : undefined;
};

const MEGABYTES: Record<string, number> = { B: 1 / 1024 / 1024, KB: 1 / 1024, MB: 1, GB: 1024 };

/** `1GB` in megabytes. */
const megabytes = (size: string): number | undefined => {
    const match = /^\s*(\d+(?:\.\d+)?)\s*(B|KB|MB|GB)\s*$/i.exec(size);
    return match ? Number(match[1]) * MEGABYTES[match[2].toUpperCase()] : undefined;
};

/** `*.pdf, .jpg` as a file input takes it; undefined when a pattern says something else. */
const fileTypes = (pattern: string): string | undefined => {
    const types = pattern.split(",").map((type) => type.trim().replace(/^\*(?=\.)/, "")).filter(Boolean);
    return types.length && types.every((type) => /^(\.[\w.-]+|\*|[\w-]+\/([\w.+-]+|\*))$/.test(type)) ? types.join(", ") : undefined;
};

/** `2026-05-01, 2026-08-01 - 2026-08-15`, as a text or a list. */
const closedDates = (written: unknown): Array<ClosedDate | undefined> => {
    const entries = Array.isArray(written) ? written : typeof written === "string" ? written.split(",") : [];
    return entries.map(String).filter((entry) => entry.trim()).map((entry) => {
        const days = entry.split(/\s+-\s+|\s+to\s+/).map((day) => localMoment(day)?.slice(0, 10));
        const [from, to] = days;
        if (!from || days.length > 2 || (days.length === 2 && (!to || to < from))) return undefined;
        return to ? { from, to } : from;
    });
};

function dateValidations(component: FormioComponent, ctx: Converter): Validation[] {
    const kind = dateKind(component);
    if (!kind) return [];
    const widget = typeof component.widget === "object" ? component.widget : undefined;
    const setting = (name: keyof FormioCalendar) => component.datePicker?.[name] || widget?.[name] || undefined;
    const skip = (name: string, written: unknown) =>
        ctx.warn(`${name} of "${component.key ?? "?"}" skipped — ${JSON.stringify(written)} has no declarative equivalent; set it with "earliest", "latest", "closedWeekdays" or "closedDates"`);
    const validations: Validation[] = [];

    for (const [name, validator] of [["minDate", "earliest"], ["maxDate", "latest"]] as const) {
        const written = setting(name) || component[name];
        if (!written) continue;
        const value = translateLimit(written, kind, ctx.fields);
        if (value === undefined) skip(name, written);
        else validations.push({ validator, value });
    }
    const year = (component.fields as { year?: FormioComponent["validate"] } | undefined)?.year;
    for (const [name, validator, day] of [["minYear", "earliest", "01-01"], ["maxYear", "latest", "12-31"]] as const) {
        const value = component.type === "day" ? bound(component.validate?.[name] || year?.[name]) : undefined;
        if (value) validations.push({ validator, value: `${String(value).padStart(4, "0")}-${day}` });
    }

    const closed = [...(setting("disableWeekdays") ? [1, 2, 3, 4, 5] : []), ...(setting("disableWeekends") ? [6, 7] : [])];
    if (closed.length) validations.push({ validator: "closedWeekdays", value: closed });
    const written = setting("disable") ?? setting("disabledDates");
    const dates = closedDates(written);
    if (dates.includes(undefined) || (written && !dates.length)) skip("disabled dates", written);
    const known = dates.filter((date) => date !== undefined);
    if (known.length) validations.push({ validator: "closedDates", value: known });
    const code = setting("disableFunction");
    if (code) skip("disableFunction", code);
    return validations;
}

/** What the form asks for and the spec does not, so that nobody discovers it in production. */
function reportLeftOut(component: FormioComponent, ctx: Converter): void {
    const left: Array<[setting: string, isSet: unknown, advice: string]> = [
        ["calculateValue", component.calculateValue, "write it as a calculation (configs.calculate)"],
        ["customDefaultValue", component.customDefaultValue, "give the value through the data of the form"],
        ["validate.json", component.validate?.json, 'write it as a "check" validation'],
        ["fileMinSize", component.fileMinSize && !/^0(\D|$)/.test(component.fileMinSize), "only the largest size is checked"],
        ["truncateMultipleSpaces", component.truncateMultipleSpaces, "configs.trim removes the spaces around a text only"],
    ];
    for (const [setting, isSet, advice] of left) {
        if (isSet) ctx.warn(`${setting} on "${component.key ?? "?"}" skipped — ${advice}`);
    }
}

function convertValidations(
    component: FormioComponent,
    ctx: Converter
): Validation[] {
    const source = component.validate ?? {};
    const validations: Validation[] = [];
    const isGrid = component.type === "datagrid" || component.type === "editgrid";

    const push = (validation: Validation) => {
        const { validator, value } = validation;
        const written = source.customMessage || component.errors?.[validator] || validation.message;
        if (typeof written !== "string" || !written) return void validations.push(validation);
        // The limits of a date write their own, in the order of the language.
        const shown = validator === "earliest" || validator === "latest" ? "{value}" : String(value ?? "");
        const message = written
            .replace(/\{\{\s*field\s*\}\}/g, "{label}")
            .replace(/\{\{\s*(min|max|length|minLength|maxLength|minDate|maxDate)\s*\}\}/g, () => shown);
        validations.push({ ...validation, message });
    };
    const pushBound = (validator: Validation["validator"], raw: unknown) => {
        const value = bound(raw);
        if (value !== undefined) push({ validator, value });
    };

    if (source.required) push({ validator: "required" });
    pushBound(isGrid ? "minItems" : "minLength", source.minLength);
    pushBound(isGrid ? "maxItems" : "maxLength", source.maxLength);
    pushBound("min", source.min);
    pushBound("max", source.max);
    pushBound("decimals", component.decimalLimit);
    pushBound("minWords", source.minWords);
    pushBound("maxWords", source.maxWords);
    pushBound("minItems", source.minSelectedCount);
    pushBound("maxItems", source.maxSelectedCount);
    // Form.io reads a pattern from the first character to the last.
    if (source.pattern)
        push({ validator: "pattern", value: /^\^[^|]*\$$/.test(source.pattern) ? source.pattern : `^(?:${source.pattern})$` });
    if (component.type === "email") push({ validator: "email" });
    if (component.type === "url") push({ validator: "url" });

    dateValidations(component, ctx).forEach(push);
    if (component.type === "file") {
        const types = component.filePattern && component.filePattern !== "*" ? fileTypes(component.filePattern) : undefined;
        if (types) push({ validator: "fileTypes", value: types });
        else if (component.filePattern && component.filePattern !== "*")
            ctx.warn(`filePattern of "${component.key ?? "?"}" kept for the file picker only — "${component.filePattern}" is not a list of types the server can check`);
        const largest = component.fileMaxSize ? megabytes(component.fileMaxSize) : undefined;
        if (largest) push({ validator: "maxFileSize", value: largest });
    }
    if (source.onlyAvailableItems) {
        if (component.type === "select" && component.dataSrc === "url")
            ctx.warn(`onlyAvailableItems on "${component.key ?? "?"}" skipped — its options come from a URL, check the value where you receive it`);
        else push({ validator: "inOptions" });
    }
    if (component.unique || source.unique) {
        ctx.warn(`"${component.key ?? "?"}" must be unique — configure services.uniquenessService, and look up collectUniqueChecks on the server`);
        push({ validator: "unique" });
    }

    if (source.custom) convertCustom(component, source.custom, ctx, push);
    reportLeftOut(component, ctx);

    return validations;
}

function convertCustom(
    component: FormioComponent,
    code: string,
    ctx: Converter,
    push: (validation: Validation) => void
): void {
    const translated = translateCustom(code, kindOf(component), ctx.fields);
    if (!translated) {
        ctx.warn(
            `validate.custom on "${component.key ?? "?"}" kept as JavaScript — it runs in the browser and in Node, but the Rust and Python validators refuse the form until it is rewritten as a "check"`
        );
        push({
            validator: "custom",
            customValidator: [
                "const input = value;",
                "const data = dataMap;",
                "const row = dataMap;",
                "let valid = true;",
                code,
                "return valid;",
            ].join("\n"),
        });
        return;
    }
    const isRequired = component.validate?.required === true;
    for (const validation of translated.validations) {
        if (validation.validator === "required" && isRequired) continue;
        push(validation.message || !component.errors?.custom ? validation : { ...validation, message: String(component.errors.custom) });
    }
    if (translated.skipsEmpty && !isRequired)
        ctx.warn(
            `validate.custom on "${component.key ?? "?"}" is checked once the field is filled — require the field, or require it by a rule, if it must not stay empty`
        );
}

function convertConditional(
    component: FormioComponent,
    ctx: Converter
): Rule[] {
    if (component.customConditional) {
        ctx.warn(
            `customConditional on "${component.key ?? "?"}" skipped — rewrite it as a FormKrafter rule`
        );
    }

    const conditional = component.conditional;
    if (!conditional || !conditional.when) return [];

    const show = conditional.show === true || conditional.show === "true";
    const comparison = {
        [show ? "!=" : "=="]: [{ var: conditional.when }, conditional.eq],
    };

    return [
        {
            name: `formio conditional (${conditional.when})`,
            type: "jsonLogic",
            logic: comparison as Rule["logic"],
            effects: [
                { property: { target: "hidden", type: "boolean" }, boolean: true },
            ],
        },
    ];
}
