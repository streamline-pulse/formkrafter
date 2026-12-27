//! Formulas: what a calculated field holds and what a check between fields reads —
//! `utils/logic.ts` and `utils/calculate.ts` in the core.

use serde_json::{Map, Value};

use crate::js::{js_string, strict_equals, to_number, Js};
use crate::jsonlogic;
use crate::moments::Moment;

const KNOWN: [&str; 38] = [
    "round",
    "daysBetween",
    "monthsBetween",
    "yearsBetween",
    "==",
    "===",
    "!=",
    "!==",
    ">",
    ">=",
    "<",
    "<=",
    "!!",
    "!",
    "%",
    "in",
    "cat",
    "substr",
    "+",
    "*",
    "-",
    "/",
    "min",
    "max",
    "merge",
    "if",
    "?:",
    "and",
    "or",
    "var",
    "missing",
    "missing_some",
    "filter",
    "map",
    "reduce",
    "all",
    "none",
    "some",
];

fn unknown_operation(logic: &Js) -> Option<&str> {
    match logic {
        Js::Arr(items) => items.iter().find_map(unknown_operation),
        Js::Obj(entries) if entries.len() == 1 => {
            let (name, args) = &entries[0];
            if KNOWN.contains(&name.as_str()) {
                unknown_operation(args)
            } else {
                Some(name)
            }
        }
        _ => None,
    }
}

/// What is wrong with a formula, whatever the answers; `None` when it can be evaluated.
pub fn logic_problem(logic: &Js) -> Option<String> {
    if !jsonlogic::is_logic(logic) {
        return Some("must be a JsonLogic expression".to_string());
    }
    unknown_operation(logic).map(|name| format!("unknown operation \"{name}\""))
}

/// The answers, with what a formula reads beside them.
pub(crate) fn logic_scope(scope: &Js, now: Moment, more: Option<(&str, &Js)>) -> Js {
    let text = now.to_iso();
    let mut added = vec![
        ("_today".to_string(), Js::Str(text[..10].to_string())),
        ("_now".to_string(), Js::Str(text)),
    ];
    added.extend(more.map(|(name, value)| (name.to_string(), value.clone())));
    let mut entries: Vec<(String, Js)> = match scope {
        Js::Obj(entries) => entries
            .iter()
            .filter(|(key, _)| !added.iter().any(|(name, _)| name == key))
            .cloned()
            .collect(),
        _ => Vec::new(),
    };
    entries.extend(added);
    Js::Obj(entries)
}

/// The result, or `Undefined` when the expression cannot be evaluated on these answers.
pub(crate) fn apply_logic(logic: &Js, scope: &Js) -> Js {
    jsonlogic::apply(logic, scope).unwrap_or(Js::Undefined)
}

pub(crate) fn is_empty(value: &Js) -> bool {
    matches!(value, Js::Undefined | Js::Null) || matches!(value, Js::Str(text) if text.is_empty())
}

pub(crate) fn without_empty(entries: &[(String, Js)]) -> Vec<(String, Js)> {
    entries
        .iter()
        .filter(|(_, value)| !is_empty(value))
        .cloned()
        .collect()
}

fn without_empty_cells(value: &Js) -> Js {
    let Js::Arr(rows) = value else {
        return value.clone();
    };
    let settled = rows.iter().map(|row| match row {
        Js::Obj(entries) => Js::Obj(
            without_empty(entries)
                .into_iter()
                .map(|(key, cell)| (key, without_empty_cells(&cell)))
                .collect(),
        ),
        other => other.clone(),
    });
    Js::Arr(settled.collect())
}

fn node(operation: &str, args: Js) -> Js {
    Js::Obj(vec![(operation.to_string(), args)])
}

fn arguments(raw: &Js) -> Vec<Js> {
    match raw {
        Js::Arr(items) => items.clone(),
        other => vec![other.clone()],
    }
}

fn plain_variable(logic: &Js) -> Option<Js> {
    match logic {
        Js::Obj(entries) if entries.len() == 1 && entries[0].0 == "var" => {
            let args = arguments(&entries[0].1);
            (args.len() == 1).then(|| args[0].clone())
        }
        _ => None,
    }
}

/// Null counts as 0 in a subtraction: where a number is expected, an unanswered question becomes
/// "NaN", which spreads, so that the result stays empty until it can be known.
fn needing_answers(logic: &Js, numeric: bool) -> Js {
    let (operation, raw) = match logic {
        Js::Arr(items) => {
            return Js::Arr(items.iter().map(|i| needing_answers(i, numeric)).collect())
        }
        Js::Obj(entries) if entries.len() == 1 => (entries[0].0.as_str(), &entries[0].1),
        other => return other.clone(),
    };
    let args = arguments(raw);
    match operation {
        "var" if numeric && args.len() == 1 => node(
            "var",
            Js::Arr(vec![args[0].clone(), Js::Str("NaN".to_string())]),
        ),
        "var" => logic.clone(),
        "if" | "?:" => {
            let last = args.len().saturating_sub(1);
            let branch = |i: usize| numeric && (i % 2 == 1 || i == last);
            let args = args.iter().enumerate();
            node(
                operation,
                Js::Arr(args.map(|(i, a)| needing_answers(a, branch(i))).collect()),
            )
        }
        _ => {
            let arithmetic = matches!(
                operation,
                "+" | "-" | "*" | "/" | "%" | "min" | "max" | "round"
            );
            let inside = args.iter().map(|a| needing_answers(a, arithmetic));
            let needed = node(operation, Js::Arr(inside.collect()));
            let names: Vec<Js> = args.iter().filter_map(plain_variable).collect();
            if operation != "cat" || names.is_empty() {
                return needed;
            }
            // A text made of answers waits for them all.
            node(
                "if",
                Js::Arr(vec![node("missing", Js::Arr(names)), Js::Null, needed]),
            )
        }
    }
}

fn number(value: &Js) -> Option<f64> {
    match value {
        Js::Int(n) => Some(*n as f64),
        Js::Float(n) => Some(*n),
        _ => None,
    }
}

fn typed(result: Js, data_type: &Value, decimals: Option<f64>) -> Js {
    if is_empty(&result) {
        return Js::Undefined;
    }
    let data_type = data_type.as_str();
    let wants_number = matches!(data_type, Some("number" | "integer"));
    let mut value = match &result {
        Js::Str(_) if wants_number => Js::Float(to_number(&result)),
        _ => result,
    };
    if let Some(n) = number(&value) {
        if !n.is_finite() {
            return Js::Undefined;
        }
        value = crate::js::tidy(decimals.map_or(n, |places| jsonlogic::round_to(n, places)));
    }
    let fits = match data_type {
        Some("number" | "integer") => number(&value).is_some(),
        Some("string") => {
            return match value {
                Js::Arr(_) | Js::Obj(_) => Js::Undefined,
                other => Js::Str(js_string(&other)),
            }
        }
        Some("boolean") => matches!(value, Js::Bool(_)),
        Some("array") => matches!(value, Js::Arr(_)),
        Some("object") => matches!(value, Js::Obj(_)),
        _ => true,
    };
    if fits {
        value
    } else {
        Js::Undefined
    }
}

pub(crate) fn calculation_of(configs: &Map<String, Value>) -> Option<&Map<String, Value>> {
    let calculation = configs.get("calculate")?.as_object()?;
    calculation
        .get("logic")
        .is_some_and(|logic| !logic.is_null())
        .then_some(calculation)
}

/// True when the person can write another value than the calculated one.
pub(crate) fn is_manual(calculation: &Map<String, Value>) -> bool {
    calculation.get("manual") == Some(&Value::Bool(true))
}

/// What the calculation gives on these answers; `Undefined` while an answer it needs is missing.
pub(crate) fn calculate(
    calculation: &Map<String, Value>,
    data_type: &Value,
    scope: &Js,
    now: Moment,
) -> Js {
    let logic = Js::from_json(calculation.get("logic").unwrap_or(&Value::Null));
    if logic_problem(&logic).is_some() {
        return Js::Undefined;
    }
    let answers = match scope {
        Js::Obj(entries) => Js::Obj(
            entries
                .iter()
                .map(|(key, value)| (key.clone(), without_empty_cells(value)))
                .collect(),
        ),
        other => other.clone(),
    };
    let result = apply_logic(
        &needing_answers(&logic, false),
        &logic_scope(&answers, now, None),
    );
    let decimals = calculation.get("decimals").and_then(Value::as_f64);
    typed(result, data_type, decimals)
}

/// Two values of a field that say the same thing.
pub(crate) fn same_value(a: &Js, b: &Js) -> bool {
    if let (Some(x), Some(y)) = (number(a), number(b)) {
        return (x - y).abs() <= 1e-9 * x.abs().max(y.abs()).max(1.0);
    }
    if is_empty(a) || is_empty(b) {
        return is_empty(a) && is_empty(b);
    }
    match (a, b) {
        (Js::Arr(x), Js::Arr(y)) => {
            x.len() == y.len() && x.iter().zip(y).all(|(x, y)| same_value(x, y))
        }
        (Js::Obj(x), Js::Obj(y)) => x
            .iter()
            .chain(y)
            .all(|(key, _)| same_value(a.get(key), b.get(key))),
        _ => strict_equals(a, b),
    }
}
