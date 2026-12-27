//! Brick rules — `getAffectedProperties` in `brick/utils.ts`: which rules are active on the data,
//! and what their effects set (`hidden`, `disabled`, `required`, `value`).
//!
//! JsonLogic rules and effects are evaluated as in the browser. JavaScript rules and `code`
//! effects run in the browser's sandbox only: they raise `JavaScriptRule`, unless
//! `JavaScriptMode::Skip` treats them as inactive.

use std::collections::HashSet;
use std::fmt;

use serde_json::{Map, Value};

use crate::js::Js;
use crate::jsonlogic::{self, JsonLogicError};
use crate::spec::{as_spec, configs_of};

/// A rule or an effect written in JavaScript, which the server does not run.
#[derive(Clone, Debug)]
pub struct JavaScriptRule(pub String);

impl fmt::Display for JavaScriptRule {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for JavaScriptRule {}

#[derive(Clone, Debug)]
pub enum RuleError {
    JavaScript(JavaScriptRule),
    JsonLogic(JsonLogicError),
}

impl fmt::Display for RuleError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            RuleError::JavaScript(e) => e.fmt(f),
            RuleError::JsonLogic(e) => e.fmt(f),
        }
    }
}

impl std::error::Error for RuleError {}

impl From<JsonLogicError> for RuleError {
    fn from(error: JsonLogicError) -> Self {
        RuleError::JsonLogic(error)
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum JavaScriptMode {
    Raise,
    Skip,
}

fn is_js_rule(rule: &Map<String, Value>) -> bool {
    rule.get("type").and_then(Value::as_str) == Some("javaScript")
        && rule
            .get("code")
            .and_then(Value::as_str)
            .is_some_and(|c| !c.is_empty())
}

/// True when the rule's condition holds: a JsonLogic result of exactly `true`.
pub fn is_rule_active(
    rule: &Map<String, Value>,
    data: &Js,
    javascript: JavaScriptMode,
) -> Result<bool, RuleError> {
    if rule.get("type").and_then(Value::as_str) == Some("jsonLogic") {
        return match rule.get("logic") {
            Some(logic) => Ok(matches!(
                jsonlogic::apply(&Js::from_json(logic), data)?,
                Js::Bool(true)
            )),
            None => Ok(false),
        };
    }
    if is_js_rule(rule) {
        if javascript == JavaScriptMode::Raise {
            let name = rule.get("name").and_then(Value::as_str).unwrap_or("");
            return Err(RuleError::JavaScript(JavaScriptRule(format!(
                "rule {name:?} is JavaScript"
            ))));
        }
        return Ok(false);
    }
    Ok(false)
}

/// The properties the active rules set, later effects overriding earlier ones.
///
/// `{"hidden": true, "disabled": false}`; a property an effect leaves unset maps to `Undefined`.
/// No rules at all maps to `{"hidden": false}`.
pub fn get_affected_properties(
    rules: Option<&Vec<Value>>,
    data: &Js,
    javascript: JavaScriptMode,
) -> Result<Vec<(String, Js)>, RuleError> {
    let rules = match rules {
        None => return Ok(vec![("hidden".to_string(), Js::Bool(false))]),
        Some(rules) => rules,
    };
    let mut properties: Vec<(String, Js)> = Vec::new();
    for rule in rules {
        let rule = match rule.as_object() {
            Some(rule) => rule,
            None => continue,
        };
        if !is_rule_active(rule, data, javascript)? {
            continue;
        }
        let effects = match rule.get("effects") {
            Some(Value::Array(effects)) => effects,
            _ => continue,
        };
        for effect in effects {
            let effect = match effect.as_object() {
                Some(effect) => effect,
                None => continue,
            };
            let property = match effect.get("property").and_then(Value::as_object) {
                Some(property) => property,
                None => continue,
            };
            let target = property.get("target");
            let kind = property.get("type").and_then(Value::as_str);
            let value = match kind {
                Some("boolean") => effect
                    .get("boolean")
                    .map(Js::from_json)
                    .unwrap_or(Js::Undefined),
                Some("logic") => match effect.get("logic") {
                    Some(logic) => jsonlogic::apply(&Js::from_json(logic), data)?,
                    None => Js::Undefined,
                },
                Some("code") => {
                    let has_code = effect
                        .get("code")
                        .and_then(Value::as_str)
                        .is_some_and(|c| !c.is_empty());
                    if has_code && javascript == JavaScriptMode::Raise {
                        let name = rule.get("name").and_then(Value::as_str).unwrap_or("");
                        return Err(RuleError::JavaScript(JavaScriptRule(format!(
                            "an effect of rule {name:?} is JavaScript"
                        ))));
                    }
                    Js::Undefined
                }
                Some("string") => effect
                    .get("string")
                    .map(Js::from_json)
                    .unwrap_or(Js::Undefined),
                _ => Js::Undefined,
            };
            let target = match target {
                Some(Value::String(t)) => t.clone(),
                Some(other) => crate::js::to_string(&Js::from_json(other)),
                None => "undefined".to_string(),
            };
            match properties.iter_mut().find(|(k, _)| *k == target) {
                Some((_, slot)) => *slot = value,
                None => properties.push((target, value)),
            }
        }
    }
    Ok(properties)
}

/// What the rules make of the fields on some data.
#[derive(Clone, Debug, Default)]
pub struct RuleEffects {
    pub hidden: HashSet<String>,
    /// The fields a rule requires (`true`) or frees (`false`), in the order of the form.
    pub required: Vec<(String, bool)>,
}

impl RuleEffects {
    pub fn required(&self, key: &str) -> Option<bool> {
        self.required
            .iter()
            .find(|(k, _)| k == key)
            .map(|(_, required)| *required)
    }
}

/// The fields the rules hide, require and free: a hidden panel hides everything under it,
/// collections stop the walk (their rows have their own rules).
pub fn rule_effects(
    spec: &Value,
    data: &Js,
    javascript: JavaScriptMode,
) -> Result<RuleEffects, RuleError> {
    let mut effects = RuleEffects::default();
    if let Some(spec) = as_spec(spec) {
        walk_effects(spec, data, javascript, false, &mut effects)?;
    }
    Ok(effects)
}

/// The keys the rules hide on this data.
pub fn hidden_keys(
    spec: &Value,
    data: &Js,
    javascript: JavaScriptMode,
) -> Result<HashSet<String>, RuleError> {
    Ok(rule_effects(spec, data, javascript)?.hidden)
}

fn walk_effects(
    brick: &Map<String, Value>,
    data: &Js,
    javascript: JavaScriptMode,
    parent_hidden: bool,
    effects: &mut RuleEffects,
) -> Result<(), RuleError> {
    let affected = match brick.get("rules") {
        Some(Value::Array(rules)) if !rules.is_empty() => {
            get_affected_properties(Some(rules), data, javascript)?
        }
        _ => Vec::new(),
    };
    let boolean = |name: &str| {
        affected.iter().find_map(|(k, value)| match value {
            Js::Bool(value) if k == name => Some(*value),
            _ => None,
        })
    };
    let is_hidden = parent_hidden || boolean("hidden") == Some(true);
    let key = configs_of(brick).get("key").and_then(Value::as_str);
    if let Some(key) = key.filter(|key| !key.is_empty()) {
        if is_hidden {
            effects.hidden.insert(key.to_string());
        }
        if let Some(required) = boolean("required") {
            effects.required.retain(|(k, _)| k != key);
            effects.required.push((key.to_string(), required));
        }
    }
    if brick.get("type").and_then(Value::as_str) == Some("collection") {
        return Ok(());
    }
    if let Some(Value::Array(children)) = brick.get("children") {
        for child in children.iter().filter_map(Value::as_object) {
            walk_effects(child, data, javascript, is_hidden, effects)?;
        }
    }
    Ok(())
}

/// Names of the brick's rules that set `target` (`hidden`, `required`) through JavaScript.
pub fn javascript_deciding(brick: &Map<String, Value>, target: &str) -> Vec<String> {
    let mut out = Vec::new();
    let rules = match brick.get("rules") {
        Some(Value::Array(rules)) => rules,
        _ => return out,
    };
    for rule in rules {
        let rule = match rule.as_object() {
            Some(rule) => rule,
            None => continue,
        };
        let effects: Vec<&Map<String, Value>> = match rule.get("effects") {
            Some(Value::Array(effects)) => effects.iter().filter_map(Value::as_object).collect(),
            _ => Vec::new(),
        };
        let decides: Vec<&&Map<String, Value>> = effects
            .iter()
            .filter(|e| {
                e.get("property")
                    .and_then(Value::as_object)
                    .and_then(|p| p.get("target"))
                    .and_then(Value::as_str)
                    == Some(target)
            })
            .collect();
        if decides.is_empty() {
            continue;
        }
        let by_code = decides.iter().any(|e| {
            e.get("property")
                .and_then(Value::as_object)
                .and_then(|p| p.get("type"))
                .and_then(Value::as_str)
                == Some("code")
                && e.get("code")
                    .and_then(Value::as_str)
                    .is_some_and(|c| !c.is_empty())
        });
        if is_js_rule(rule) || by_code {
            out.push(
                rule.get("name")
                    .map(|n| match n {
                        Value::String(s) => s.clone(),
                        other => crate::js::to_string(&Js::from_json(other)),
                    })
                    .unwrap_or_else(|| "undefined".to_string()),
            );
        }
    }
    out
}
