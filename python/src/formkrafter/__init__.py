"""FormKrafter for Python backends: the spec compiled to the browser's validation schema, and submitted
data validated with it — same error keys, same messages, same verdict as `@streamline-pulse/formkrafter-core`.
"""

from formkrafter import jsonlogic
from formkrafter.identity import (
    IDENTITY_FORMATS,
    PLATE_FORMATS,
    REGISTRY_FORMATS,
    MrzResult,
    check_company_registry,
    check_iban,
    check_identity,
    check_plate,
    format_company_registry,
    format_iban,
    format_plate,
    parse_mrz,
)
from formkrafter.lint import SpecIssue, lint_spec, validation_warnings
from formkrafter.messages import default_validation_message, register_validation_messages
from formkrafter.prepare import prepare_form_data
from formkrafter.rules import (
    JavaScriptMode,
    JavaScriptRule,
    RuleEffects,
    get_affected_properties,
    hidden_keys,
    is_rule_active,
    rule_effects,
)
from formkrafter.spec import (
    BrickSpec,
    as_spec,
    build_validation_schema,
    configs_of,
    default_form_data,
    iterate_bricks,
    iterate_schema_bricks,
    row_scope,
)
from formkrafter.texts import resolve_localized_text
from formkrafter.unique import UniqueCheck, collect_unique_checks
from formkrafter.validate import (
    ErrorDetail,
    SchemaInvalid,
    SpecNotSupported,
    ValidationResult,
    assert_schema_compiles,
    assert_supported,
    validate_form_data,
)

__version__ = "0.5.0"
# The core release whose behaviour this version reproduces (parity/expected.json).
CORE_VERSION = "0.44.0"

__all__ = [
    "CORE_VERSION",
    "IDENTITY_FORMATS",
    "PLATE_FORMATS",
    "REGISTRY_FORMATS",
    "BrickSpec",
    "ErrorDetail",
    "JavaScriptMode",
    "JavaScriptRule",
    "MrzResult",
    "RuleEffects",
    "SchemaInvalid",
    "SpecIssue",
    "SpecNotSupported",
    "UniqueCheck",
    "ValidationResult",
    "as_spec",
    "assert_schema_compiles",
    "assert_supported",
    "build_validation_schema",
    "check_company_registry",
    "check_iban",
    "check_identity",
    "check_plate",
    "collect_unique_checks",
    "configs_of",
    "default_form_data",
    "default_validation_message",
    "format_company_registry",
    "format_iban",
    "format_plate",
    "get_affected_properties",
    "hidden_keys",
    "is_rule_active",
    "iterate_bricks",
    "iterate_schema_bricks",
    "jsonlogic",
    "lint_spec",
    "parse_mrz",
    "prepare_form_data",
    "register_validation_messages",
    "resolve_localized_text",
    "row_scope",
    "rule_effects",
    "validate_form_data",
    "validation_warnings",
]
