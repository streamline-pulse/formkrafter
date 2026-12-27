//! The checks that depend on more than the value: the clock, the other answers —
//! `validators/checks.ts` in the core.

use serde_json::{Map, Value};

use crate::calculate::{
    apply_logic, calculate, calculation_of, is_manual, logic_problem, logic_scope, same_value,
};
use crate::js::Js;
use crate::messages::{default_validation_message, labelled};
use crate::moments::{self, Moment, MomentKind};
use crate::value_checks::{self, is_value_check, listed_options};

pub(crate) struct CheckContext<'a> {
    pub scope: &'a Js,
    pub now: Moment,
}

fn is_date_limit(validator: &str) -> bool {
    matches!(validator, "earliest" | "latest")
}

fn text<'a>(check: &'a Map<String, Value>, name: &str) -> &'a str {
    check.get(name).and_then(Value::as_str).unwrap_or("")
}

/// The check a validation asks for, as the schema carries it; `None` for a rule the schema has a
/// keyword for.
pub(crate) fn schema_check(
    validation: &Map<String, Value>,
    message: Option<String>,
    configs: &Map<String, Value>,
    locale: Option<&str>,
) -> Option<Value> {
    let validator = text(validation, "validator");
    let value = match validator {
        "inOptions" => Value::from(listed_options(configs, locale)?),
        _ => validation.get("value")?.clone(),
    };
    if value.is_null() || value == "" {
        return None;
    }
    let known = match validator {
        "pattern" => value.is_string(),
        _ => {
            is_date_limit(validator)
                || is_value_check(validator)
                || matches!(validator, "closedWeekdays" | "closedDates" | "check")
        }
    };
    if !known {
        return None;
    }
    let message = message.unwrap_or_else(|| {
        let placeholder = Value::String("{value}".to_string());
        let shown = match is_date_limit(validator) {
            true => &placeholder,
            false => &value,
        };
        default_validation_message(validator, locale, Some(shown))
    });
    let mut check = Map::new();
    check.insert(
        "validator".to_string(),
        Value::String(validator.to_string()),
    );
    check.insert("value".to_string(), value);
    check.insert(
        "message".to_string(),
        Value::String(labelled(message, configs, locale)),
    );
    if is_date_limit(validator) {
        check.insert(
            "dateFormat".to_string(),
            Value::String(default_validation_message("dateFormat", locale, None)),
        );
    }
    Some(Value::Object(check))
}

/// The check of a field that always holds its calculation.
pub(crate) fn calculated_check(
    configs: &Map<String, Value>,
    data_type: &Value,
    locale: Option<&str>,
) -> Option<Value> {
    let calculation = calculation_of(configs).filter(|calculation| !is_manual(calculation))?;
    let mut value = Map::new();
    value.insert("logic".to_string(), calculation["logic"].clone());
    if let Some(decimals @ Value::Number(_)) = calculation.get("decimals") {
        value.insert("decimals".to_string(), decimals.clone());
    }
    value.insert("dataType".to_string(), data_type.clone());
    let mut check = Map::new();
    check.insert("validator".to_string(), "calculated".into());
    check.insert("value".to_string(), Value::Object(value));
    check.insert(
        "message".to_string(),
        labelled(
            default_validation_message("calculated", locale, None),
            configs,
            locale,
        )
        .into(),
    );
    Some(Value::Object(check))
}

/// What is wrong with a check, whatever the data; `None` when it can run.
pub(crate) fn check_problem(check: &Map<String, Value>) -> Option<String> {
    let validator = text(check, "validator");
    let value = check.get("value").unwrap_or(&Value::Null);
    if is_date_limit(validator) {
        return moments::limit_problem(value);
    }
    if is_value_check(validator) {
        return value_checks::problem(validator, value).map(str::to_string);
    }
    match validator {
        "pattern" => return None,
        "check" => return logic_problem(&Js::from_json(value)),
        "calculated" => return logic_problem(&Js::from_json(&value["logic"])),
        _ => {}
    }
    let Value::Array(entries) = value else {
        return Some("must be a list".to_string());
    };
    if validator == "closedWeekdays" {
        let known = entries.iter().all(|day| {
            day.as_f64()
                .is_some_and(|d| d.fract() == 0.0 && (1.0..=7.0).contains(&d))
        });
        return (!known).then(|| "must list days from 1 (Monday) to 7 (Sunday)".to_string());
    }
    entries
        .iter()
        .find_map(moments::closed_date_problem)
        .map(str::to_string)
}

/// The moments a value holds: itself, or the two ends of a period.
fn moments_of(value: &Js) -> Vec<Moment> {
    let texts = match value {
        Js::Obj(_) => vec![value.get("from"), value.get("to")],
        _ => vec![value],
    };
    texts.into_iter().filter_map(moments::parse_js).collect()
}

fn moment_failure(
    check: &Map<String, Value>,
    moment: Moment,
    context: &CheckContext,
) -> Option<String> {
    let validator = text(check, "validator");
    let value = check.get("value").unwrap_or(&Value::Null);
    let message = text(check, "message");
    if is_date_limit(validator) {
        let limit = moments::resolve_moment(value, context.scope, context.now)?;
        if moments::within_limit(moment, limit, validator == "earliest") {
            return None;
        }
        let shown = moments::align_limit(moment.kind, limit).unwrap_or(limit);
        return Some(message.replacen("{value}", &shown.format(text(check, "dateFormat")), 1));
    }
    if moment.kind == MomentKind::Time {
        return None;
    }
    let entries = value.as_array().map(Vec::as_slice).unwrap_or_default();
    let closed = if validator == "closedWeekdays" {
        let weekday = moments::iso_weekday(moment.day()) as f64;
        entries.iter().any(|day| day.as_f64() == Some(weekday))
    } else {
        moments::is_closed_date(moment.day(), entries)
    };
    closed.then(|| message.to_string())
}

/// The message of the check when the value fails it; `None` when it passes.
pub(crate) fn check_failure(
    check: &Map<String, Value>,
    value: &Js,
    context: &CheckContext,
) -> Option<String> {
    let rule = check.get("value").unwrap_or(&Value::Null);
    let passes = match text(check, "validator") {
        "check" => {
            let scope = logic_scope(context.scope, context.now, Some(("_value", value)));
            Some(matches!(
                apply_logic(&Js::from_json(rule), &scope),
                Js::Bool(true)
            ))
        }
        "calculated" => rule.as_object().map(|calculation| {
            let expected = calculate(calculation, &rule["dataType"], context.scope, context.now);
            same_value(&expected, value)
        }),
        validator if is_value_check(validator) => {
            Some(value_checks::passes(validator, rule, value))
        }
        _ => None,
    };
    if let Some(passes) = passes {
        return (!passes).then(|| text(check, "message").to_string());
    }
    moments_of(value)
        .into_iter()
        .find_map(|moment| moment_failure(check, moment, context))
}
