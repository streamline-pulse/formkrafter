import { jsonLogic } from "../utils/logic.js";
import { services } from "../services/index.js";
import { JsRuntimeNotReadyError, loadJsRuntime } from "../services/js-runtime.js";
import type { Rule } from "../rules/rule.js";
import { iterateBricks, type BrickSpec } from "../utils/brick-spec.js";

export type CommonUtils = object;

export type InputUtils = CommonUtils;

export type PanelUtils = CommonUtils;

export type CollectionUtils = CommonUtils;

export type ActionUtils = {
  validateForm: () => {
    isValid: boolean;
  };
} & CommonUtils;

export type Utils = InputUtils & PanelUtils & CollectionUtils & ActionUtils;

export const evalBrickCode = (code: string, data?: Record<string, unknown>) => {
  try {
    return services.jsRunnerService.eval(code, { dataMap: data ?? {} });
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error));
  }
};

const hasCode = ({ rules, validations, configs }: BrickSpec): boolean =>
  (rules ?? []).some(
    (rule) =>
      (rule.type === "javaScript" && !!rule.code) ||
      (rule.effects ?? []).some((effect) => effect.property?.type === "code" && !!effect.code)
  ) ||
  (validations ?? []).some(({ validator, customValidator }) => validator === "custom" && !!customValidator) ||
  (configs?.optionsSource === "js" && !!configs.optionsCode);

const usesJs = new WeakMap<BrickSpec, boolean>();

/** Whether showing or checking this form runs JavaScript: a rule, an effect, a custom check, a computed list. */
export const specUsesJavaScript = (spec: BrickSpec): boolean => {
  let uses = usesJs.get(spec);
  if (uses === undefined) {
    uses = false;
    for (const { brick } of iterateBricks(spec)) uses ||= hasCode(brick);
    usesJs.set(spec, uses);
  }
  return uses;
};

/** Whether this form has JavaScript that cannot run yet: {@link prepareJsRuntime} makes it ready. */
export const awaitsJsRuntime = (spec: BrickSpec): boolean =>
  services.jsRunnerService.isReady?.() === false && specUsesJavaScript(spec);

/** Loads what the JavaScript of this form needs, if anything; renderers wait for it before they show the form. */
export const prepareJsRuntime = async (spec: BrickSpec): Promise<void> => {
  if (awaitsJsRuntime(spec)) await loadJsRuntime();
};

/** Throws when the JavaScript of this form cannot run yet: skipped, its rules would give a wrong answer, not a late one. */
export const requireJsRuntime = (spec: BrickSpec, caller: string): void => {
  if (awaitsJsRuntime(spec)) throw new JsRuntimeNotReadyError(caller);
};

const evalRule = (rule: Rule, dataMap?: Record<string, unknown>): boolean => {
  if (rule.type === "jsonLogic") {
    if (rule.logic == null) return false;

    return jsonLogic.apply(rule.logic, dataMap) === true;
  }

  if (rule.type === "javaScript") {
    if (!rule.code) return false;

    return evalBrickCode(rule.code, dataMap) === true;
  }

  return false;
};

type Properties = {
  value?: string;
  required?: boolean;
  hidden?: boolean;
  disabled?: boolean;
};

const getActiveRules = (rules?: Rule[], dataMap?: Record<string, unknown>) =>
  rules?.filter((rule) => evalRule(rule, dataMap));

const getActiveEffect = (rules?: Rule[], dataMap?: Record<string, unknown>) =>
  getActiveRules(rules, dataMap)
    ?.map((rule) => rule.effects)
    .flat()
    .filter((effect) => effect != undefined);

export const getAffectedProperties = (
  rules?: Rule[],
  dataMap?: Record<string, unknown>
): Properties => {
  return getActiveEffect(rules, dataMap)
    ?.map((effect) => {
      let value;
      if (effect.property) {
        if (effect.property.type === "boolean") value = effect.boolean;
        else if (effect.property.type === "logic" && effect.logic != null)
          value = jsonLogic.apply(effect.logic, dataMap);
        else if (effect.property.type === "code" && effect.code)
          value = evalBrickCode(effect.code, dataMap);
        else if (effect.property.type === "string") value = effect.string;

        return {
          [effect.property.target]: value,
        };
      }
      return {};
    })
    .flat()
    .reduce((acc, item) => ({ ...acc, ...item }), {}) ?? { hidden: false };
};
