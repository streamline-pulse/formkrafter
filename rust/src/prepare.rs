//! The answers as the form's settings leave them — `utils/prepare.ts` in the core.

use serde_json::{Map, Value};

use crate::calculate::{calculate, calculation_of, is_manual, same_value, without_empty};
use crate::js::{js_trim, Js};
use crate::moments::Moment;
use crate::rules::{get_affected_properties, JavaScriptMode, RuleError};
use crate::spec::{as_spec, configs_of, row_scope};
use crate::validate::{assert_supported, ValidateError, ValidateOptions};

const MAX_PASSES: usize = 50;

type Entries = Vec<(String, Js)>;

struct Level<'a> {
    now: Moment,
    host: &'a [(String, Js)],
    /// The answers around a row, with the collection it belongs to.
    outer: Option<(&'a Map<String, Value>, &'a Js)>,
}

struct Settling<'a> {
    level: &'a Level<'a>,
    data: Entries,
    changed: bool,
}

impl Settling<'_> {
    fn answers(&self) -> Js {
        let mut present = without_empty(&self.data);
        if let Some((collection, scope)) = self.level.outer {
            return row_scope(collection, scope, &present);
        }
        for (key, value) in self.level.host {
            present.retain(|(k, _)| k != key);
            present.push((key.clone(), value.clone()));
        }
        Js::Obj(present)
    }

    fn held(&self, key: &str) -> &Js {
        self.data
            .iter()
            .find(|(k, _)| k == key)
            .map_or(&Js::Undefined, |(_, value)| value)
    }

    fn write(&mut self, key: &str, value: Js) {
        let at = self.data.iter().position(|(k, _)| k == key);
        match (at, value) {
            (None, Js::Undefined) => return,
            (Some(at), Js::Undefined) => {
                self.data.remove(at);
            }
            (Some(at), value) => self.data[at].1 = value,
            (None, value) => self.data.push((key.to_string(), value)),
        }
        self.changed = true;
    }

    fn walk(
        &mut self,
        brick: &Map<String, Value>,
        parent_hidden: bool,
        parent_clears: bool,
    ) -> Result<(), RuleError> {
        let rules = brick
            .get("rules")
            .and_then(Value::as_array)
            .filter(|rules| !rules.is_empty());
        let hidden = parent_hidden
            || match rules {
                Some(_) => get_affected_properties(rules, &self.answers(), JavaScriptMode::Skip)?
                    .iter()
                    .any(|(name, value)| name == "hidden" && matches!(value, Js::Bool(true))),
                None => false,
            };
        let configs = configs_of(brick);
        let clears = configs
            .get("clearWhenHidden")
            .and_then(Value::as_bool)
            .unwrap_or(parent_clears);
        let kind = brick.get("type").and_then(Value::as_str).unwrap_or("");
        let key = configs
            .get("key")
            .and_then(Value::as_str)
            .filter(|key| !key.is_empty() && kind != "panel");
        if let Some(key) = key {
            if hidden && clears {
                self.write(key, Js::Undefined);
                return Ok(());
            }
            if let (Js::Str(text), "input") = (self.held(key), kind) {
                let tidied = tidy_text(configs, text);
                if tidied.is_empty() && !text.is_empty() {
                    self.write(key, Js::Undefined);
                } else if tidied != *text {
                    self.write(key, Js::Str(tidied));
                }
            }
            if let Some(calculation) = calculation_of(configs) {
                if kind == "input" && !is_manual(calculation) {
                    let data_type = brick.get("dataType").unwrap_or(&Value::Null);
                    let value = calculate(calculation, data_type, &self.answers(), self.level.now);
                    if !same_value(self.held(key), &value) {
                        self.write(key, value);
                    }
                }
            }
            if kind == "collection" {
                self.rows(brick, key, clears)?;
            }
        }
        if kind == "collection" {
            return Ok(());
        }
        for child in children_of(brick) {
            self.walk(child, hidden, clears)?;
        }
        Ok(())
    }

    fn rows(
        &mut self,
        brick: &Map<String, Value>,
        key: &str,
        clears: bool,
    ) -> Result<(), RuleError> {
        let Js::Arr(rows) = self.held(key).clone() else {
            return Ok(());
        };
        let scope = self.answers();
        let level = Level {
            now: self.level.now,
            host: &[],
            outer: Some((brick, &scope)),
        };
        let mut changed = false;
        let mut settled = Vec::with_capacity(rows.len());
        for row in rows {
            let Js::Obj(cells) = row else {
                settled.push(row);
                continue;
            };
            let mut inside = Settling {
                level: &level,
                data: cells,
                changed: false,
            };
            for child in children_of(brick) {
                inside.walk(child, false, clears)?;
            }
            changed |= inside.changed;
            settled.push(Js::Obj(inside.data));
        }
        if changed {
            self.write(key, Js::Arr(settled));
        }
        Ok(())
    }
}

fn children_of(brick: &Map<String, Value>) -> impl Iterator<Item = &Map<String, Value>> {
    brick
        .get("children")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_object)
}

fn sets_value(rule: &Value) -> bool {
    rule.get("effects")
        .and_then(Value::as_array)
        .is_some_and(|effects| effects.iter().any(|e| e["property"]["target"] == "value"))
}

fn is_trimmed(configs: &Map<String, Value>) -> bool {
    configs.get("trim") == Some(&Value::Bool(true))
}

fn text_case(configs: &Map<String, Value>) -> Option<&str> {
    let case = configs.get("textCase").and_then(Value::as_str);
    case.filter(|case| matches!(*case, "upper" | "lower"))
}

/// The text as `configs.trim` and `configs.textCase` (`upper`, `lower`) want it.
fn tidy_text(configs: &Map<String, Value>, text: &str) -> String {
    let text = if is_trimmed(configs) {
        js_trim(text)
    } else {
        text
    };
    match text_case(configs) {
        Some("upper") => text.to_uppercase(),
        Some(_) => text.to_lowercase(),
        None => text.to_string(),
    }
}

fn moving_parts(brick: &Map<String, Value>) -> usize {
    let configs = configs_of(brick);
    let rules = brick.get("rules").and_then(Value::as_array);
    usize::from(configs.get("clearWhenHidden") == Some(&Value::Bool(true)))
        + usize::from(calculation_of(configs).is_some())
        + usize::from(is_trimmed(configs) || text_case(configs).is_some())
        + rules.map_or(0, |rules| {
            rules.iter().filter(|rule| sets_value(rule)).count()
        })
        + children_of(brick).map(moving_parts).sum::<usize>()
}

/// The answers with the hidden fields emptied (`configs.clearWhenHidden`), the texts tidied
/// (`configs.trim`, `configs.textCase`) and the calculated fields computed (`configs.calculate`),
/// rows of collections included.
///
/// Run it on what a form sends, before `validate_form_data_with` and with the same options: a
/// calculated value that was tampered with is replaced instead of refused. A field whose
/// calculation the person can overwrite (`manual`) keeps what was sent.
pub fn prepare_form_data(
    spec: &Value,
    data: &Js,
    options: &ValidateOptions,
) -> Result<Js, ValidateError> {
    assert_supported(spec)?;
    let mut held = match data {
        Js::Obj(entries) => entries.clone(),
        _ => Vec::new(),
    };
    let Some(spec) = as_spec(spec) else {
        return Ok(Js::Obj(held));
    };
    let parts = moving_parts(spec);
    if parts == 0 {
        return Ok(Js::Obj(held));
    }
    let level = Level {
        now: options.now.unwrap_or_else(Moment::utc_now),
        host: options.rule_scope.unwrap_or_default(),
        outer: None,
    };
    for _ in 0..=parts.min(MAX_PASSES) {
        let mut pass = Settling {
            level: &level,
            data: held,
            changed: false,
        };
        pass.walk(spec, false, false)?;
        held = pass.data;
        if !pass.changed {
            break;
        }
    }
    Ok(Js::Obj(held))
}
