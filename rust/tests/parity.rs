//! The port against the core: every case of parity/cases.json compiled and validated by both,
//! every rule of parity/jsonlogic.json evaluated by both, and the identifier helpers of
//! parity/utils.json.
//!
//! parity/expected.json is written by the core (`bun scripts/parity.ts`); CI regenerates
//! it and fails when it is stale, so a core change the port does not follow shows up here.

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use formkrafter::identity::{
    check_company_registry, check_identity, check_plate, format_company_registry, format_iban,
    format_plate, parse_mrz,
};
use formkrafter::js::Js;
use formkrafter::moments::resolve_moment;
use formkrafter::{build_validation_schema, CORE_VERSION};
use formkrafter::{
    collect_unique_checks, default_form_data_at, jsonlogic, lint_spec, prepare_form_data,
    validate_form_data, validate_form_data_with, Moment, MomentKind, ValidateError,
    ValidateOptions,
};
use serde_json::{json, Value};

fn parity_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../parity")
}

fn load(name: &str) -> Value {
    let path = parity_dir().join(name);
    serde_json::from_str(&std::fs::read_to_string(&path).expect("fixture file"))
        .expect("fixture json")
}

fn cases() -> &'static Value {
    static VALUE: OnceLock<Value> = OnceLock::new();
    VALUE.get_or_init(|| load("cases.json"))
}

fn expected() -> &'static Value {
    static VALUE: OnceLock<Value> = OnceLock::new();
    VALUE.get_or_init(|| load("expected.json"))
}

fn logic() -> &'static Value {
    static VALUE: OnceLock<Value> = OnceLock::new();
    VALUE.get_or_init(|| load("jsonlogic.json"))
}

fn utils() -> &'static Value {
    static VALUE: OnceLock<Value> = OnceLock::new();
    VALUE.get_or_init(|| load("utils.json"))
}

fn case_data(name: &str) -> &'static Value {
    cases()
        .as_array()
        .expect("cases array")
        .iter()
        .find(|c| c["name"] == name)
        .expect("case exists")
}

const COMPILE_FAILURE: &str = "the validation schema failed to compile, so the data was refused: ";

#[test]
fn fixtures_come_from_the_core_this_version_follows() {
    assert_eq!(expected()["core"], CORE_VERSION);
}

#[test]
fn same_schema() {
    for case in expected()["cases"].as_array().expect("cases") {
        let name = case["name"].as_str().expect("name");
        let spec = &case_data(name)["spec"];
        for locale_entry in case["locales"].as_array().expect("locales") {
            let locale = locale_entry["locale"].as_str();
            let schema = build_validation_schema(spec.as_object().expect("spec object"), locale)
                .map(|s| Js::from_json(&s).as_json());
            assert_eq!(
                schema.as_ref().unwrap_or(&Value::Null),
                &locale_entry["schema"],
                "schema [{name}] locale {locale:?}"
            );
        }
    }
}

#[test]
fn same_lint() {
    for case in expected()["cases"].as_array().expect("cases") {
        let name = case["name"].as_str().expect("name");
        let issues: Vec<Value> = lint_spec(&case_data(name)["spec"])
            .iter()
            .map(|i| i.to_dict())
            .collect();
        assert_eq!(Value::Array(issues), case["lint"], "lint [{name}]");
    }
}

/// Runs the case with the clock and the host answers it asks for.
fn with_options<T>(name: &str, locale: Option<&str>, run: impl Fn(&ValidateOptions) -> T) -> T {
    let case = case_data(name);
    let scope: Option<Vec<(String, Js)>> = case["scope"].as_object().map(|scope| {
        scope
            .iter()
            .map(|(key, value)| (key.clone(), Js::from_json(value)))
            .collect()
    });
    let options = ValidateOptions {
        locale,
        rule_scope: scope.as_deref(),
        now: case["now"].as_str().and_then(Moment::parse),
    };
    run(&options)
}

fn run(
    name: &str,
    sample: &Js,
    locale: Option<&str>,
) -> Result<formkrafter::ValidationResult, ValidateError> {
    with_options(name, locale, |options| {
        validate_form_data_with(&case_data(name)["spec"], sample, options)
    })
}

#[test]
fn same_preparation() {
    let mut seen = 0;
    for case in expected()["cases"].as_array().expect("cases") {
        let Some(prepared) = case["prepared"].as_array() else {
            continue;
        };
        let name = case["name"].as_str().expect("name");
        let samples = case_data(name)["data"].as_array().expect("data");
        for (sample, expected) in samples.iter().zip(prepared) {
            let answers = with_options(name, None, |options| {
                prepare_form_data(&case_data(name)["spec"], &Js::from_json(sample), options)
            })
            .expect("preparation runs");
            assert_eq!(
                answers.as_json(),
                *expected,
                "prepared [{name}] on {sample}"
            );
            seen += 1;
        }
    }
    assert!(seen > 0);
}

#[test]
fn same_answers_to_look_up() {
    let mut seen = 0;
    for case in expected()["cases"].as_array().expect("cases") {
        let Some(unique) = case["unique"].as_array() else {
            continue;
        };
        let name = case["name"].as_str().expect("name");
        let locale = case["locales"][0]["locale"].as_str();
        let samples = case_data(name)["data"].as_array().expect("data");
        for (sample, expected) in samples.iter().zip(unique) {
            let checks = with_options(name, locale, |options| {
                let spec = &case_data(name)["spec"];
                collect_unique_checks(spec, &Js::from_json(sample), locale, options.rule_scope)
            })
            .expect("the rules run");
            let found: Vec<Value> = checks
                .into_iter()
                .map(|check| {
                    json!({"key": check.key, "field": check.field, "value": check.value.as_json(), "message": check.message, "reuse": check.reuse.as_str()})
                })
                .collect();
            assert_eq!(
                Value::Array(found),
                *expected,
                "unique [{name}] on {sample}"
            );
            seen += 1;
        }
    }
    assert!(seen > 0);
}

#[test]
fn a_date_starts_at_today_or_some_days_away() {
    let at = |id: &str, value: Value| json!({"type": "input", "dataType": "string", "id": id, "configs": {"key": id, "defaultValue": value}});
    let spec = json!({"type": "panel", "id": "column", "children": [
        at("date", json!({"base": "today", "days": 1})),
        at("datetime", json!({"base": "now"})),
        at("time", json!({"base": "now", "hours": 1})),
        at("date-range", json!({"from": {"base": "today"}, "to": "2027-02-01"})),
    ]});
    let now = Moment::parse("2026-12-31T17:05").expect("a moment");
    assert_eq!(
        Value::Object(default_form_data_at(spec.as_object().expect("spec"), now)),
        json!({"date": "2027-01-01", "datetime": "2026-12-31T17:05", "time": "18:05", "date-range": {"from": "2026-12-31", "to": "2027-02-01"}})
    );
}

#[test]
fn a_javascript_rule_that_requires_is_refused() {
    let spec = json!({"type": "input", "dataType": "string", "id": "text", "configs": {"key": "a"}, "rules": [
        {"name": "r", "type": "javaScript", "code": "return true;", "effects": [{"property": {"target": "required", "type": "boolean"}, "boolean": true}]}
    ]});
    let refused = validate_form_data(&spec, &Js::Obj(vec![]), None, None);
    assert!(matches!(refused, Err(ValidateError::SpecNotSupported(_))));
}

#[test]
fn same_verdict() {
    for case in expected()["cases"].as_array().expect("cases") {
        let name = case["name"].as_str().expect("name");
        let data = case_data(name)["data"].as_array().expect("data");
        for locale in case["locales"].as_array().expect("locales") {
            let locale_name = locale["locale"].as_str();
            let results = locale["results"].as_array().expect("results");
            for (sample, verdict) in data.iter().zip(results) {
                let sample_js = Js::from_json(sample);
                if let Some(error) = verdict.get("error").and_then(Value::as_str) {
                    let outcome = run(name, &sample_js, locale_name);
                    assert!(
                        outcome.is_err(),
                        "[{name}] locale {locale_name:?}: expected an error like {error}"
                    );
                    continue;
                }
                if browser_enforced_nothing(verdict) {
                    let outcome = run(name, &sample_js, locale_name);
                    assert!(
                        matches!(
                            outcome,
                            Err(ValidateError::SchemaInvalid(_) | ValidateError::SpecNotSupported(_))
                        ),
                        "[{name}] locale {locale_name:?}: the server must refuse a schema that does not compile, got {outcome:?}"
                    );
                    continue;
                }
                let result = run(name, &sample_js, locale_name)
                    .expect("validation runs")
                    .to_dict();
                assert_eq!(
                    result,
                    *verdict,
                    "verdict [{name}] locale {locale_name:?} on {}",
                    serde_json::to_string(sample).expect("sample json")
                );
                let order =
                    |v: &Value| v["errors"].as_object().map(v_key_order).unwrap_or_default();
                assert_eq!(order(&result), order(verdict), "error key order [{name}]");
            }
        }
    }
}

fn browser_enforced_nothing(verdict: &Value) -> bool {
    verdict["warnings"].as_array().is_some_and(|w| {
        w.iter()
            .any(|w| w.as_str().is_some_and(|t| t.starts_with(COMPILE_FAILURE)))
    })
}

#[test]
fn server_refuses_a_forged_mrz_flag() {
    let spec = &case_data("identifiers")["spec"];
    let forged = &case_data("identifiers")["data"][2];
    assert!(forged["passport"].get("raw").is_none());
    let result = validate_form_data(spec, &Js::from_json(forged), Some("en"), None).expect("runs");
    assert!(result.errors.iter().any(|(key, _)| key == "passport"));
}

fn v_key_order(map: &serde_json::Map<String, Value>) -> Vec<String> {
    map.keys().cloned().collect()
}

#[test]
fn same_jsonlogic() {
    let cases = logic().as_array().expect("jsonlogic array");
    let expected_results = expected()["jsonlogic"]
        .as_array()
        .expect("expected jsonlogic");
    for (index, (case, expected)) in cases.iter().zip(expected_results).enumerate() {
        let logic_js = Js::from_json(&case["logic"]);
        let data_js = Js::from_json(&case["data"]);
        if expected.get("error").is_some() {
            assert!(
                jsonlogic::apply(&logic_js, &data_js).is_err(),
                "jsonlogic #{index}: expected an error"
            );
            continue;
        }
        let result = jsonlogic::apply(&logic_js, &data_js).expect("jsonlogic runs");
        let result = match result {
            Js::Undefined => serde_json::json!({"$undefined": true}),
            other => other.as_json(),
        };
        assert_eq!(result, expected["result"], "jsonlogic #{index}");
    }
}

#[test]
fn same_identifier_checks() {
    let utils = utils();
    let expected_utils = &expected()["utils"];
    let identity: Vec<bool> = utils["identity"]
        .as_array()
        .expect("identity")
        .iter()
        .map(|pair| check_identity(pair[0].as_str().unwrap(), pair[1].as_str().unwrap()))
        .collect();
    assert_eq!(Value::from(identity), expected_utils["identity"]);

    let ibans: Vec<String> = utils["formatIban"]
        .as_array()
        .expect("formatIban")
        .iter()
        .map(|v| format_iban(v.as_str().unwrap()))
        .collect();
    assert_eq!(Value::from(ibans), expected_utils["formatIban"]);

    let plates: Vec<Value> = utils["plates"]
        .as_array()
        .expect("plates")
        .iter()
        .map(|pair| {
            let (f, v) = (pair[0].as_str().unwrap(), pair[1].as_str().unwrap());
            Value::Array(vec![
                Value::from(check_plate(f, v)),
                Value::from(format_plate(f, v)),
            ])
        })
        .collect();
    assert_eq!(Value::Array(plates), expected_utils["plates"]);

    let registries: Vec<Value> = utils["registries"]
        .as_array()
        .expect("registries")
        .iter()
        .map(|pair| {
            let (f, v) = (pair[0].as_str().unwrap(), pair[1].as_str().unwrap());
            Value::Array(vec![
                Value::from(check_company_registry(f, v)),
                Value::from(format_company_registry(f, v)),
            ])
        })
        .collect();
    assert_eq!(Value::Array(registries), expected_utils["registries"]);
}

#[test]
fn same_limits() {
    let expected = expected()["utils"]["limits"]
        .as_array()
        .expect("expected limits");
    for (case, expected) in utils()["limits"]
        .as_array()
        .expect("limits")
        .iter()
        .zip(expected)
    {
        let now = Moment::parse(case[2].as_str().expect("now")).expect("a local date and time");
        let result = match resolve_moment(&case[0], &Js::from_json(&case[1]), now) {
            Some(moment) => {
                let kind = match moment.kind {
                    MomentKind::Date => "date",
                    MomentKind::DateTime => "datetime",
                    MomentKind::Time => "time",
                };
                serde_json::json!([kind, moment.to_iso()])
            }
            None => Value::Null,
        };
        assert_eq!(&result, expected, "limit {case}");
    }
}

#[test]
fn same_mrz_reading() {
    let utils = utils();
    let texts = utils["mrz"].as_array().expect("mrz texts");
    let expected_mrz = expected()["utils"]["mrz"].as_array().expect("expected mrz");
    for (text, expected) in texts.iter().zip(expected_mrz) {
        let parsed = parse_mrz(text.as_str().expect("mrz text"), None);
        let result = parsed.map(|p| p.to_dict()).unwrap_or(Value::Null);
        assert_eq!(&result, expected, "mrz {text}");
    }
}
