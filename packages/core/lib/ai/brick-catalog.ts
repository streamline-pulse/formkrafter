import type { BrickType } from "../utils/brick-type.js";

/**
 * The bricks a language model may write, with the configs each one reads. The
 * strict schema (schema/form-spec.strict.schema.json) is generated from this
 * list and fromStrictSpec reads it back, so a brick or a config a model can use
 * is declared once, here. The web components test that every registered brick
 * is either listed here or in AI_EXCLUDED_BRICKS, with the configs it reads.
 */
export type CatalogConfig =
  /** `required`: the brick shows nothing without it. */
  | { kind: "text"; description: string; required?: true }
  | { kind: "string"; description: string }
  | { kind: "number"; description: string }
  | { kind: "choice"; values: readonly string[]; description: string }
  | { kind: "options"; description: string };

export type CatalogDataType = "string" | "number" | "boolean" | "array" | "void";

export interface CatalogBrick {
  id: string;
  type: BrickType;
  dataType: CatalogDataType;
  /** What the brick is for, written for the model. */
  description: string;
  /** Configs besides key, label and description, which every field has. */
  configs: Record<string, CatalogConfig>;
  /** Configs written when the model gives none; those it is not told about are not asked of it. */
  defaults?: Record<string, unknown>;
  /** Whether the brick holds a value under configs.key. */
  field: boolean;
  /** "bricks": any brick; "fields": the fields of one row of a collection. */
  children?: "bricks" | "fields";
}

const placeholder: CatalogConfig = { kind: "text", description: "Example shown in the empty control." };
const options: CatalogConfig = { kind: "options", description: "The choices, in display order: label shown, value stored." };

const countries: Record<string, CatalogConfig> = {
  countries: { kind: "string", description: "The only countries offered: ISO codes, for example BJ, TG. All of them when null." },
  preferredCountries: { kind: "string", description: "The countries listed first: ISO codes, for example BJ, TG." },
};
const MARKDOWN = "One paragraph per line; lines starting with - make a list; **bold**, *italic* and [links](https://…) are understood.";

const field = (
  id: string,
  dataType: CatalogDataType,
  description: string,
  configs: Record<string, CatalogConfig> = {},
  defaults?: Record<string, unknown>,
): CatalogBrick => ({ id, type: "input", dataType, description, configs, ...(defaults ? { defaults } : {}), field: true });

export const BRICK_CATALOG: readonly CatalogBrick[] = [
  field("text", "string", "One line of free text.", {
    placeholder,
    mask: { kind: "string", description: "Input mask: 9 a digit, a a letter, A a letter in capitals, * either; other characters are inserted as they are." },
  }),
  field("textarea", "string", "Several lines of free text.", { placeholder }),
  field("email", "string", "An email address.", { placeholder }),
  field("url", "string", "A web address (https://…).", { placeholder }),
  field(
    "phone",
    "string",
    "A phone number: its country, then the number as dialled there. Stored in international form, +2290197123456.",
    {
      placeholder,
      mask: { kind: "string", description: "Input mask of the number without its dial code: 9 a digit, other characters inserted as they are. Only when every number is of one country." },
      defaultCountry: { kind: "string", description: "The country chosen at the start: an ISO code, when the form is for one country." },
      ...countries,
    },
    { countryPicker: true },
  ),
  field("country", "string", "A country, chosen by its name and stored as its ISO code (BJ).", { placeholder, ...countries }),
  field("number", "number", "A number.", {
    placeholder,
    prefix: { kind: "text", description: "Shown before the control, for example a currency." },
    suffix: { kind: "text", description: "Shown after the control, for example a unit." },
  }),
  field("date", "string", "A date, stored as YYYY-MM-DD. Say which dates make sense: a date of birth is not after today, the end of a stay not before its start."),
  field("time", "string", "A time of day, stored as HH:MM. Limit it with earliest and latest when hours are closed."),
  field("datetime", "string", "A date and a time, stored as YYYY-MM-DDTHH:MM. The same limits as a date apply."),
  field("checkbox", "boolean", "A yes/no box; the label sits beside it. Use it for each item of a list someone ticks."),
  field("yes-no", "boolean", "A question answered by yes or no. Unlike a checkbox, no is an answer: use it when both must be told apart from no answer.", {
    yesLabel: { kind: "text", description: "Replaces Yes." },
    noLabel: { kind: "text", description: "Replaces No." },
  }),
  field("consent", "boolean", "Terms to accept. With the validator required, the form is refused until the box is ticked. The label takes Markdown links.", {
    content: { kind: "text", description: `The text to accept, shown above the box. ${MARKDOWN}` },
  }),
  field(
    "rating",
    "number",
    "An opinion given in stars, from 1.",
    { stars: { kind: "number", description: "How many stars, 2 to 10; 5 when null." } },
    { stars: 5 },
  ),
  field("select", "string", "One choice in a drop-down list. Prefer radio for 2 to 4 short choices.", { placeholder, options }),
  field("radio", "string", "One choice among a few options, all visible.", { options }),
  field("multi-select", "array", "Several choices in a drop-down list.", { placeholder, options }),
  field("select-boxes", "array", "Several choices, one box each, all visible.", { options }),
  {
    id: "data-grid",
    type: "collection",
    dataType: "array",
    description: "A table whose rows the person adds; children are the fields of one row.",
    configs: {},
    field: true,
    children: "fields",
  },
  {
    id: "heading",
    type: "output",
    dataType: "void",
    description: "A title above a part of the form. Put it above a row, not in it.",
    configs: {
      label: { kind: "text", description: "The title.", required: true },
      description: { kind: "text", description: "A line under the title." },
      level: { kind: "number", description: "1 for the title of the form, 2 for a part, 3 and 4 inside it; 2 when null." },
    },
    field: false,
  },
  {
    id: "content",
    type: "output",
    dataType: "void",
    description: "Fixed text shown to the person, not a question. Put it above or below a row, not in it.",
    configs: { content: { kind: "text", description: `The text. ${MARKDOWN}`, required: true } },
    defaults: { format: "markdown" },
    field: false,
  },
  {
    id: "alert",
    type: "output",
    dataType: "void",
    description: "A notice that must be seen: a deadline, a risk, what to have at hand. Rare, or none is seen.",
    configs: {
      variant: { kind: "choice", values: ["info", "warning", "success", "danger"], description: "What the notice is; info when null." },
      label: { kind: "text", description: "Its title; the kind of notice when null." },
      content: { kind: "text", description: `The notice. ${MARKDOWN}`, required: true },
    },
    field: false,
  },
  {
    id: "group",
    type: "panel",
    dataType: "void",
    description: "A titled box around related bricks.",
    configs: { label: { kind: "text", description: "The group's title." } },
    field: false,
    children: "bricks",
  },
  {
    id: "row",
    type: "panel",
    dataType: "void",
    description: "Bricks side by side; they stack on narrow screens. Put in one row only questions shown together.",
    configs: {},
    field: false,
    children: "bricks",
  },
  {
    id: "column",
    type: "panel",
    dataType: "void",
    description: "Bricks one under the other; the usual root of a form.",
    configs: {},
    field: false,
    children: "bricks",
  },
];

/** Registered bricks a model does not write, and why. */
export const AI_EXCLUDED_BRICKS: Readonly<Record<string, string>> = {
  password: "a form written by a model must not ask for a password",
  image: "needs a picture the host holds",
  divider: "headings and groups set the parts of a form apart",
  hidden: "carries a value the host sets, not one a person enters",
  tags: "free list of words; select-boxes or textarea cover what a model needs",
  signature: "legal capture belongs in forms a person designs",
  "geo-point": "needs the host's map tiles",
  "geo-area": "needs the host's map tiles",
  "geo-address": "needs the host's search and map services",
  "geo-layer": "needs the host's layers",
  "national-id": "country identifier formats are a design decision",
  mrz: "identity documents belong in forms a person designs",
  "tax-id": "country identifier formats are a design decision",
  iban: "bank details belong in forms a person designs",
  money: "currency lists are a design decision",
  appointment: "needs the host's slot provider",
  document: "needs the host's document reader",
  measure: "unit families are a design decision",
  "vehicle-plate": "country plate formats are a design decision",
  "company-registry": "country registry formats are a design decision",
  "date-range": "two dates cover it",
  tabs: "navigation belongs in forms a person designs",
  stepper: "navigation belongs in forms a person designs",
  address: "the host's address model is a design decision",
  file: "needs the host's upload service",
  "key-value": "free-form object, not a question",
  recap: "a summary page, not a question",
  code: "a code editor is not a question for a person",
  "nested-form": "references the host's stored forms",
};

const byId = new Map(BRICK_CATALOG.map((brick) => [brick.id, brick]));

export const catalogBrick = (id: string): CatalogBrick | undefined => byId.get(id);
