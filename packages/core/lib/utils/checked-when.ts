import { awaitsJsRuntime } from "../brick/utils.js";
import type { BrickSpec } from "./brick-spec.js";
import { prepareFormData } from "./prepare.js";
import { validateFormData } from "../validators/validator.js";

/** When a field shows its error: while it is filled in, once it is left, or when the form is sent. */
export type CheckedWhen = "change" | "blur" | "submit";

const MOMENTS: unknown[] = ["change", "blur", "submit"];

/** `configs.validateOn` of the field, or else of the form. */
export const checkedWhen = (brick?: BrickSpec, form?: BrickSpec): CheckedWhen =>
    ([brick, form].map((spec) => spec?.configs?.validateOn).find((moment) => MOMENTS.includes(moment)) as CheckedWhen) ?? "change";

/** True when a step or a tab, as it would be sent, holds no error: neither its fields, nor the rows of its tables, nor those the form shows. */
export const partIsValid = (
    part: BrickSpec,
    keys: string[],
    form: { dataMap?: Record<string, unknown>; errors?: Record<string, string>; locale?: string }
): boolean =>
    !awaitsJsRuntime(part) &&
    validateFormData(part, prepareFormData(part, form.dataMap ?? {}), form.locale).valid &&
    !Object.keys(form.errors ?? {}).some((error) => keys.includes(error.split("[")[0]));
