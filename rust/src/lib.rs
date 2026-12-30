//! Server-side FormKrafter: validation, spec linting, rules and identifier checks, with parity
//! against the TypeScript core (the fixtures in `parity/` are the contract).

pub mod calculate;
mod checks;
mod countries;
pub mod identity;
pub mod js;
pub mod jsonlogic;
pub mod lint;
pub mod messages;
pub mod moments;
mod prepare;
pub mod rules;
pub mod spec;
mod unique;
pub mod validate;
mod value_checks;

/// The core version these fixtures were generated from.
pub const CORE_VERSION: &str = "0.46.0";

pub use identity::{
    check_company_registry, check_iban, check_identity, check_plate, format_company_registry,
    format_iban, format_plate, parse_mrz, MrzResult, RegistryFormat, IDENTITY_FORMATS,
    PLATE_FORMATS, REGISTRY_FORMATS,
};
pub use lint::{lint_spec, validation_warnings, SpecIssue};
pub use messages::{default_validation_message, register_validation_messages};
pub use moments::{Moment, MomentKind};
pub use prepare::prepare_form_data;
pub use rules::{
    get_affected_properties, hidden_keys, is_rule_active, rule_effects, JavaScriptMode,
    JavaScriptRule, RuleEffects, RuleError,
};
pub use spec::{
    as_spec, build_validation_schema, configs_of, default_form_data, default_form_data_at,
    iterate_bricks, iterate_schema_bricks, resolve_localized_text, row_scope,
};
pub use unique::{collect_unique_checks, UniqueCheck, UniqueReuse};
pub use validate::{
    assert_schema_compiles, assert_supported, validate_form_data, validate_form_data_with,
    ErrorDetail, SpecNotSupported, ValidateError, ValidateOptions, ValidationResult,
};
