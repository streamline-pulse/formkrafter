//! The answers no other submission may hold — `utils/unique.ts` in the core.

use serde_json::{Map, Value};

use crate::calculate::without_empty;
use crate::js::{js_string, Js};
use crate::messages::{default_validation_message, labelled};
use crate::rules::{get_affected_properties, JavaScriptMode, RuleError};
use crate::spec::{as_spec, configs_of, resolve_localized_text, row_scope};

/// Who may give a `unique` answer again. The host applies it: it alone knows who answers, and what
/// is over.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum UniqueReuse {
    /// Whoever gave it, once what they gave it for is over.
    #[default]
    Own,
    Never,
}

impl UniqueReuse {
    /// As a form writes it, in the value of the validation.
    pub fn as_str(self) -> &'static str {
        match self {
            UniqueReuse::Own => "own",
            UniqueReuse::Never => "never",
        }
    }
}

/// An answer to look up among the submissions the host holds.
#[derive(Clone, Debug, PartialEq)]
pub struct UniqueCheck {
    /// Where the answer is, as errors are keyed: `code`, or `items[0].code`.
    pub key: String,
    /// The field it answers: `code`, or `items.code`.
    pub field: String,
    pub value: Js,
    pub message: String,
    pub reuse: UniqueReuse,
}

fn unique_of(brick: &Map<String, Value>) -> Option<&Value> {
    let validations = brick.get("validations").and_then(Value::as_array)?;
    validations.iter().find(|v| v["validator"] == "unique")
}

fn children_of(brick: &Map<String, Value>) -> impl Iterator<Item = &Map<String, Value>> {
    let children = brick.get("children").and_then(Value::as_array);
    children.into_iter().flatten().filter_map(Value::as_object)
}

fn has_unique(brick: &Map<String, Value>) -> bool {
    unique_of(brick).is_some() || children_of(brick).any(has_unique)
}

struct Place<'a> {
    present: &'a [(String, Js)],
    scope: &'a Js,
    /// `items[0].` in the keys, `items.` in the fields.
    at: String,
    field: String,
}

fn walk(
    brick: &Map<String, Value>,
    place: &Place,
    locale: Option<&str>,
    checks: &mut Vec<UniqueCheck>,
) -> Result<(), RuleError> {
    let rules = brick.get("rules").and_then(Value::as_array);
    if let Some(rules) = rules.filter(|rules| !rules.is_empty()) {
        let affected = get_affected_properties(Some(rules), place.scope, JavaScriptMode::Skip)?;
        if affected
            .iter()
            .any(|(name, value)| name == "hidden" && matches!(value, Js::Bool(true)))
        {
            return Ok(());
        }
    }
    let configs = configs_of(brick);
    let kind = brick.get("type").and_then(Value::as_str).unwrap_or("");
    let key = configs
        .get("key")
        .and_then(Value::as_str)
        .filter(|key| !key.is_empty() && kind != "panel");
    let held = key.and_then(|key| place.present.iter().find(|(k, _)| k == key));

    if let (Some((key, value)), Some(validation), "input") = (held, unique_of(brick), kind) {
        let message = match resolve_localized_text(&validation["message"], locale) {
            Value::String(message) => message.clone(),
            _ => default_validation_message("unique", locale, None),
        };
        checks.push(UniqueCheck {
            key: format!("{}{key}", place.at),
            field: format!("{}{key}", place.field),
            value: value.clone(),
            message: labelled(message, configs, locale),
            reuse: match validation["value"].as_str() {
                Some("never") => UniqueReuse::Never,
                _ => UniqueReuse::Own,
            },
        });
    }
    if kind != "collection" {
        for child in children_of(brick) {
            walk(child, place, locale, checks)?;
        }
        return Ok(());
    }
    let Some((key, Js::Arr(rows))) = held else {
        return Ok(());
    };
    for (index, row) in rows.iter().enumerate() {
        let cells = match row {
            Js::Obj(entries) => without_empty(entries),
            _ => Vec::new(),
        };
        let inside = Place {
            present: &cells,
            scope: &row_scope(brick, place.scope, &cells),
            at: format!("{}{key}[{index}].", place.at),
            field: format!("{}{key}.", place.field),
        };
        for child in children_of(brick) {
            walk(child, &inside, locale, checks)?;
        }
    }
    Ok(())
}

/// The answers to look up before a submission is accepted: the fields that carry `unique`, neither
/// empty nor hidden, rows of collections included. The host compares each value with the
/// submissions it holds.
pub fn collect_unique_checks(
    spec: &Value,
    data: &Js,
    locale: Option<&str>,
    rule_scope: Option<&[(String, Js)]>,
) -> Result<Vec<UniqueCheck>, RuleError> {
    let mut checks = Vec::new();
    let Some(spec) = as_spec(spec).filter(|spec| has_unique(spec)) else {
        return Ok(checks);
    };
    let present = match data {
        Js::Obj(entries) => without_empty(entries),
        _ => Vec::new(),
    };
    let mut scope = present.clone();
    for (key, value) in rule_scope.unwrap_or_default() {
        scope.retain(|(k, _)| k != key);
        scope.push((key.clone(), value.clone()));
    }
    let place = Place {
        present: &present,
        scope: &Js::Obj(scope),
        at: String::new(),
        field: String::new(),
    };
    walk(spec, &place, locale, &mut checks)?;
    Ok(checks)
}

/// The answers given twice in the same submission, on two rows of a table: the later ones, with
/// their message.
pub(crate) fn repeated_answers(checks: Vec<UniqueCheck>) -> Vec<(String, String)> {
    let mut seen: Vec<(String, u8, String)> = Vec::new();
    let mut errors = Vec::new();
    for check in checks {
        let kind = match check.value {
            Js::Bool(_) => 0,
            Js::Int(_) | Js::Float(_) => 1,
            Js::Str(_) => 2,
            _ => continue,
        };
        let answer = (check.field, kind, js_string(&check.value));
        if seen.contains(&answer) {
            errors.push((check.key, check.message));
        } else {
            seen.push(answer);
        }
    }
    errors
}
