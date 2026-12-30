//! Default validation messages, per locale — `validators/default-messages.ts` in the core.

use std::collections::HashMap;
use std::sync::{LazyLock, RwLock};

use serde_json::{Map, Value};

use crate::js::{self, Js};
use crate::spec::resolve_localized_text;

fn base_messages() -> HashMap<String, HashMap<String, String>> {
    let en = [
        ("required", "This field is required"),
        ("minLength", "Must be at least {value} characters"),
        ("maxLength", "Must be at most {value} characters"),
        ("min", "Must be at least {value}"),
        ("max", "Must be at most {value}"),
        ("pattern", "Invalid format"),
        ("minItems", "Select at least {value} item(s)"),
        ("maxItems", "Select at most {value} item(s)"),
        ("step", "Must be a multiple of {value}"),
        ("decimals", "At most {value} decimal(s)"),
        ("minWords", "At least {value} word(s)"),
        ("maxWords", "At most {value} word(s)"),
        ("inOptions", "Choose a value from the list"),
        ("maxFileSize", "File too large: at most {value} MB"),
        ("fileTypes", "This type of file is not accepted: {value}"),
        ("unique", "This value is already taken"),
        ("email", "Invalid email address"),
        ("url", "Invalid URL"),
        ("type", "Invalid value"),
        ("custom", "Invalid value"),
        ("identity", "Invalid identifier for this format"),
        ("iban", "Invalid IBAN"),
        ("dateRange", "The end before the start is not allowed"),
        ("mrz", "Machine-readable zone unreadable or inconsistent"),
        ("plate", "Invalid registration plate for this format"),
        ("registry", "Invalid registration number for this format"),
        ("phone", "Invalid phone number"),
        ("country", "Choose a country from the list"),
        ("rating", "Give a rating from 1 to {value}"),
        ("consent", "You must accept to continue"),
        ("date", "Invalid date"),
        ("datetime", "Invalid date and time"),
        ("time", "Invalid time"),
        ("dateFormat", "YYYY-MM-DD"),
        ("earliest", "Earliest allowed: {value}"),
        ("latest", "Latest allowed: {value}"),
        ("closedWeekdays", "This day of the week is not available"),
        ("closedDates", "This date is not available"),
        ("check", "This answer does not fit the others"),
        ("calculated", "This value is not the calculated one"),
    ];
    let fr = [
        ("required", "Ce champ est obligatoire"),
        ("minLength", "Minimum {value} caractères"),
        ("maxLength", "Maximum {value} caractères"),
        ("min", "Minimum {value}"),
        ("max", "Maximum {value}"),
        ("pattern", "Format invalide"),
        ("minItems", "Sélectionnez au moins {value} élément(s)"),
        ("maxItems", "Sélectionnez au plus {value} élément(s)"),
        ("step", "Doit être un multiple de {value}"),
        ("decimals", "Au plus {value} décimale(s)"),
        ("minWords", "Au moins {value} mot(s)"),
        ("maxWords", "Au plus {value} mot(s)"),
        ("inOptions", "Choisissez une valeur de la liste"),
        ("maxFileSize", "Fichier trop lourd : {value} Mo au plus"),
        (
            "fileTypes",
            "Ce type de fichier n’est pas accepté : {value}",
        ),
        ("unique", "Cette valeur est déjà prise"),
        ("email", "Adresse email invalide"),
        ("url", "URL invalide"),
        ("type", "Valeur invalide"),
        ("custom", "Valeur invalide"),
        ("identity", "Identifiant invalide pour ce format"),
        ("iban", "IBAN invalide"),
        ("dateRange", "La fin ne peut pas précéder le début"),
        ("mrz", "Zone de lecture illisible ou incohérente"),
        ("plate", "Immatriculation invalide pour ce format"),
        (
            "registry",
            "Numéro d’immatriculation invalide pour ce format",
        ),
        ("phone", "Numéro de téléphone invalide"),
        ("country", "Choisissez un pays de la liste"),
        ("rating", "Donnez une note de 1 à {value}"),
        ("consent", "Vous devez accepter pour continuer"),
        ("date", "Date invalide"),
        ("datetime", "Date et heure invalides"),
        ("time", "Heure invalide"),
        ("dateFormat", "DD/MM/YYYY"),
        ("earliest", "Au plus tôt : {value}"),
        ("latest", "Au plus tard : {value}"),
        (
            "closedWeekdays",
            "Ce jour de la semaine n’est pas disponible",
        ),
        ("closedDates", "Cette date n’est pas disponible"),
        ("check", "Cette réponse ne va pas avec les autres"),
        ("calculated", "Cette valeur n’est pas celle du calcul"),
    ];
    let pack = |entries: &[(&str, &str)]| {
        entries
            .iter()
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .collect()
    };
    HashMap::from([("en".to_string(), pack(&en)), ("fr".to_string(), pack(&fr))])
}

static MESSAGES: LazyLock<RwLock<HashMap<String, HashMap<String, String>>>> =
    LazyLock::new(|| RwLock::new(base_messages()));

/// Add or override the default messages of a locale (`registerValidationMessages`).
///
/// Register the same messages on the client, or the server and the browser word their errors
/// differently.
pub fn register_validation_messages(locale: &str, messages: &HashMap<String, String>) {
    let mut packs = MESSAGES.write().expect("messages lock");
    let pack = packs.entry(locale.to_string()).or_default();
    for (validator, message) in messages {
        pack.insert(validator.clone(), message.clone());
    }
}

/// The default message of a validator, with `{value}` filled in; English when the locale has none.
pub fn default_validation_message(
    validator: &str,
    locale: Option<&str>,
    value: Option<&Value>,
) -> String {
    let packs = MESSAGES.read().expect("messages lock");
    let en = packs.get("en").expect("English pack");
    let pack = locale.and_then(|l| packs.get(l)).unwrap_or(en);
    let template = pack
        .get(validator)
        .or_else(|| en.get(validator))
        .map(String::as_str)
        .unwrap_or("Invalid value");
    let fill = match value {
        Some(value) => js::to_string(&Js::from_json(value)),
        None => String::new(),
    };
    template.replacen("{value}", &fill, 1)
}

/// `{label}` in a message is the name of the field: `configs.errorLabel`, or its label.
pub(crate) fn labelled(
    message: String,
    configs: &Map<String, Value>,
    locale: Option<&str>,
) -> String {
    if !message.contains("{label}") {
        return message;
    }
    let name = ["errorLabel", "label"]
        .iter()
        .filter_map(|name| resolve_localized_text(configs.get(*name)?, locale).as_str())
        .find(|text| !text.is_empty())
        .or_else(|| configs.get("key").and_then(Value::as_str));
    message.replace("{label}", name.unwrap_or(""))
}
