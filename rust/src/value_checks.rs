//! The checks that read the value alone and that JSON Schema has no keyword for —
//! `validators/value-checks.ts` in the core.

use serde_json::{Map, Value};

use crate::js::{is_js_whitespace, js_string, js_trim, Js};
use crate::spec::resolve_localized_text;

const MEGABYTE: f64 = 1024.0 * 1024.0;

pub(crate) fn is_value_check(validator: &str) -> bool {
    matches!(
        validator,
        "step" | "decimals" | "minWords" | "maxWords" | "inOptions" | "maxFileSize" | "fileTypes"
    )
}

/// What is wrong with the rule of a check, whatever the data.
pub(crate) fn problem(validator: &str, rule: &Value) -> Option<&'static str> {
    let number = rule.as_f64();
    let is_count = number.is_some_and(|n| n.fract() == 0.0 && n >= 0.0);
    let above_zero = number.is_some_and(|n| n > 0.0);
    let (is_right, problem) = match validator {
        "step" => (above_zero, "must be a number above 0"),
        "decimals" => (
            is_count && number <= Some(10.0),
            "must be a whole number from 0 to 10",
        ),
        "minWords" | "maxWords" => (is_count, "must be a whole number, 0 or more"),
        "inOptions" => (rule.is_array(), "must be a list"),
        "maxFileSize" => (above_zero, "must be a number of megabytes above 0"),
        _ => (
            !types_of(rule).is_empty(),
            "must list file types, such as .pdf, image/*",
        ),
    };
    (!is_right).then_some(problem)
}

pub(crate) fn passes(validator: &str, rule: &Value, value: &Js) -> bool {
    let limit = rule.as_f64().unwrap_or(0.0);
    match validator {
        "step" => number_of(value).is_none_or(|n| is_whole(n / limit)),
        "decimals" => number_of(value).is_none_or(|n| is_whole(n * 10f64.powi(limit as i32))),
        "minWords" => word_count(value).is_none_or(|count| count >= limit),
        "maxWords" => word_count(value).is_none_or(|count| count <= limit),
        "inOptions" => every(value, |item| {
            matches!(item, Js::Str(_) | Js::Int(_) | Js::Float(_) | Js::Bool(_))
                && rule
                    .as_array()
                    .is_some_and(|options| options.contains(&Value::String(js_string(item))))
        }),
        "maxFileSize" => every(value, |file| {
            size_of(file).is_some_and(|size| size <= limit * MEGABYTE)
        }),
        _ => {
            let types = types_of(rule);
            every(value, |file| {
                matches!(file, Js::Obj(_)) && is_accepted(file, &types)
            })
        }
    }
}

fn every(value: &Js, passes: impl Fn(&Js) -> bool) -> bool {
    match value {
        Js::Arr(items) => items.iter().all(passes),
        _ => passes(value),
    }
}

fn number_of(value: &Js) -> Option<f64> {
    match value {
        Js::Int(n) => Some(*n as f64),
        Js::Float(n) if n.is_finite() => Some(*n),
        _ => None,
    }
}

/// True when a value falls on a whole number of steps, give or take what floating point loses.
fn is_whole(steps: f64) -> bool {
    let size = steps.abs();
    size >= 1e15 || (size - (size + 0.5).floor()).abs() <= 1e-9 * size.max(1.0)
}

fn word_count(value: &Js) -> Option<f64> {
    let Js::Str(text) = value else {
        return None;
    };
    let words = text.split(is_js_whitespace).filter(|word| !word.is_empty());
    Some(words.count() as f64)
}

/// The bytes of a file: what it says, or what it carries when that is more; `None` when it says
/// nothing.
fn size_of(file: &Js) -> Option<f64> {
    let said = number_of(file.get("size"));
    let Js::Str(url) = file.get("url") else {
        return said;
    };
    let content = match url.starts_with("data:").then(|| url.find(";base64,")) {
        Some(Some(at)) => &url[at + ";base64,".len()..],
        _ => return said,
    };
    let carried = content.trim_end_matches('=').encode_utf16().count() * 3 / 4;
    Some(said.unwrap_or(0.0).max(carried as f64))
}

fn types_of(accept: &Value) -> Vec<String> {
    accept
        .as_str()
        .unwrap_or("")
        .split(',')
        .map(|kind| js_trim(kind).to_lowercase())
        .filter(|kind| !kind.is_empty())
        .collect()
}

/// The same reading as the `accept` of a file input: `.pdf`, `image/*`, `image/png`.
fn is_accepted(file: &Js, accepted: &[String]) -> bool {
    let lower = |name: &str| match file.get(name) {
        Js::Str(text) => text.to_lowercase(),
        _ => String::new(),
    };
    let (name, kind) = (lower("name"), lower("type"));
    let mime = js_trim(kind.split(';').next().unwrap_or(""));
    accepted.iter().any(|candidate| {
        if candidate.starts_with('.') {
            name.ends_with(candidate)
        } else if let Some(family) = candidate.strip_suffix('*').filter(|f| f.ends_with('/')) {
            mime.starts_with(family)
        } else {
            candidate == "*" || candidate == mime
        }
    })
}

fn read_path<'a>(record: &'a Js, path: &str) -> &'a Js {
    path.split('.')
        .fold(record, |current, segment| current.get(segment))
}

/// The values a choice can take, when the form itself lists them.
pub(crate) fn listed_options(
    configs: &Map<String, Value>,
    locale: Option<&str>,
) -> Option<Vec<String>> {
    let options = configs.get("options")?;
    match configs.get("optionsSource") {
        None | Some(Value::Null) => {}
        Some(source) if source == "" || source == "static" => {}
        _ => return None,
    }
    let path = |name: &str, otherwise: &'static str| match configs.get(name).and_then(Value::as_str)
    {
        Some(path) if !path.is_empty() => path.to_string(),
        _ => otherwise.to_string(),
    };
    let values: Vec<String> = match Js::from_json(resolve_localized_text(options, locale)) {
        Js::Arr(items) => {
            let (label_path, value_path) = (path("labelKey", "label"), path("valueKey", "value"));
            items
                .iter()
                .filter_map(|item| option_value(item, &label_path, &value_path))
                .collect()
        }
        Js::Null => Vec::new(),
        text => js_string(&text)
            .split('\n')
            .map(js_trim)
            .filter(|line| !line.is_empty())
            .map(str::to_string)
            .collect(),
    };
    (!values.is_empty()).then_some(values)
}

/// The value of an option, `None` when it has no label to show.
fn option_value(item: &Js, label_path: &str, value_path: &str) -> Option<String> {
    let written = |value: &Js| match value {
        Js::Undefined | Js::Null => None,
        _ => Some(js_string(value)),
    };
    let (label, value) = match item {
        Js::Obj(_) => {
            let named = written(read_path(item, label_path));
            let held = written(read_path(item, value_path));
            (named.clone().or(held.clone()), held.or(named))
        }
        _ => (Some(js_string(item)), Some(js_string(item))),
    };
    label.filter(|text| !text.is_empty())?;
    value
}
