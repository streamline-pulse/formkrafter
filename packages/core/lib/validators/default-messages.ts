import { fkLocaleFallbacks } from "../i18n.js";

const DEFAULT_MESSAGES: Record<string, Record<string, string>> = {
  en: {
    required: "This field is required",
    minLength: "Must be at least {value} characters",
    maxLength: "Must be at most {value} characters",
    min: "Must be at least {value}",
    max: "Must be at most {value}",
    pattern: "Invalid format",
    minItems: "Select at least {value} item(s)",
    maxItems: "Select at most {value} item(s)",
    step: "Must be a multiple of {value}",
    decimals: "At most {value} decimal(s)",
    minWords: "At least {value} word(s)",
    maxWords: "At most {value} word(s)",
    inOptions: "Choose a value from the list",
    maxFileSize: "File too large: at most {value} MB",
    fileTypes: "This type of file is not accepted: {value}",
    unique: "This value is already taken",
    email: "Invalid email address",
    url: "Invalid URL",
    type: "Invalid value",
    custom: "Invalid value",
    identity: "Invalid identifier for this format",
    iban: "Invalid IBAN",
    dateRange: "The end before the start is not allowed",
    mrz: "Machine-readable zone unreadable or inconsistent",
    plate: "Invalid registration plate for this format",
    registry: "Invalid registration number for this format",
    phone: "Invalid phone number",
    country: "Choose a country from the list",
    rating: "Give a rating from 1 to {value}",
    consent: "You must accept to continue",
    date: "Invalid date",
    datetime: "Invalid date and time",
    time: "Invalid time",
    dateFormat: "YYYY-MM-DD",
    earliest: "Earliest allowed: {value}",
    latest: "Latest allowed: {value}",
    closedWeekdays: "This day of the week is not available",
    closedDates: "This date is not available",
    check: "This answer does not fit the others",
    calculated: "This value is not the calculated one",
    schema: "This form cannot be validated: its validation rules are invalid",
  },
  fr: {
    required: "Ce champ est obligatoire",
    minLength: "Minimum {value} caractères",
    maxLength: "Maximum {value} caractères",
    min: "Minimum {value}",
    max: "Maximum {value}",
    pattern: "Format invalide",
    minItems: "Sélectionnez au moins {value} élément(s)",
    maxItems: "Sélectionnez au plus {value} élément(s)",
    step: "Doit être un multiple de {value}",
    decimals: "Au plus {value} décimale(s)",
    minWords: "Au moins {value} mot(s)",
    maxWords: "Au plus {value} mot(s)",
    inOptions: "Choisissez une valeur de la liste",
    maxFileSize: "Fichier trop lourd : {value} Mo au plus",
    fileTypes: "Ce type de fichier n’est pas accepté : {value}",
    unique: "Cette valeur est déjà prise",
    email: "Adresse email invalide",
    url: "URL invalide",
    type: "Valeur invalide",
    custom: "Valeur invalide",
    identity: "Identifiant invalide pour ce format",
    iban: "IBAN invalide",
    dateRange: "La fin ne peut pas précéder le début",
    mrz: "Zone de lecture illisible ou incohérente",
    plate: "Immatriculation invalide pour ce format",
    registry: "Numéro d’immatriculation invalide pour ce format",
    phone: "Numéro de téléphone invalide",
    country: "Choisissez un pays de la liste",
    rating: "Donnez une note de 1 à {value}",
    consent: "Vous devez accepter pour continuer",
    date: "Date invalide",
    datetime: "Date et heure invalides",
    time: "Heure invalide",
    dateFormat: "DD/MM/YYYY",
    earliest: "Au plus tôt : {value}",
    latest: "Au plus tard : {value}",
    closedWeekdays: "Ce jour de la semaine n’est pas disponible",
    closedDates: "Cette date n’est pas disponible",
    check: "Cette réponse ne va pas avec les autres",
    calculated: "Cette valeur n’est pas celle du calcul",
    schema: "Ce formulaire ne peut pas être validé : ses règles de validation sont invalides",
  },
};

export function registerValidationMessages(
  locale: string,
  messages: Record<string, string>
): void {
  DEFAULT_MESSAGES[locale] = { ...DEFAULT_MESSAGES[locale], ...messages };
}

export function defaultValidationMessage(
  validator: string,
  locale?: string,
  value?: unknown
): string {
  const chain = [locale ?? "en", ...fkLocaleFallbacks(), "en"];
  const template =
    chain.map((code) => DEFAULT_MESSAGES[code]?.[validator]).find((text) => text !== undefined) ??
    "Invalid value";

  return template.replace("{value}", String(value ?? ""));
}
