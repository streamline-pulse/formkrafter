//! The checks that depend on more than the value: the clock, the other answers —
//! `validators/checks.ts` in the core.

use serde_json::{Map, Value};

use crate::js::Js;
use crate::messages::default_validation_message;
use crate::moments::{self, Moment, MomentKind};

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
    locale: Option<&str>,
) -> Option<Value> {
    let validator = text(validation, "validator");
    let value = validation.get("value")?;
    if value.is_null() || value == "" {
        return None;
    }
    if !is_date_limit(validator) && !matches!(validator, "closedWeekdays" | "closedDates") {
        return None;
    }
    let placeholder = Value::String("{value}".to_string());
    let message = message
        .unwrap_or_else(|| default_validation_message(validator, locale, Some(&placeholder)));
    let mut check = Map::new();
    check.insert(
        "validator".to_string(),
        Value::String(validator.to_string()),
    );
    check.insert("value".to_string(), value.clone());
    check.insert("message".to_string(), Value::String(message));
    if is_date_limit(validator) {
        check.insert(
            "dateFormat".to_string(),
            Value::String(default_validation_message("dateFormat", locale, None)),
        );
    }
    Some(Value::Object(check))
}

/// What is wrong with a check, whatever the data; `None` when it can run.
pub(crate) fn check_problem(check: &Map<String, Value>) -> Option<String> {
    let validator = text(check, "validator");
    let value = check.get("value").unwrap_or(&Value::Null);
    if is_date_limit(validator) {
        return moments::limit_problem(value);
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
    moments_of(value)
        .into_iter()
        .find_map(|moment| moment_failure(check, moment, context))
}
