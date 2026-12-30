/**
 * Parity fixtures for the server ports (python/ and rust/): the core compiles every case of
 * parity/cases.json and records the schema, the lint issues and the
 * verdict on each data sample; it also evaluates jsonlogic.json (rules) and
 * utils.json (identifiers, plates, registries, MRZ). pytest and cargo test replay them, so
 * a change in the core that a port does not follow fails that port's tests.
 *
 *   bun scripts/parity.ts          # rewrite expected.json and both CORE_VERSIONs (run by version-packages)
 *   bun scripts/parity.ts --check  # fail when expected.json is stale (CI)
 */
import { readFileSync, writeFileSync } from "node:fs";
// Modules, not the index: the index re-exports types as values, which bun cannot load from source.
import { buildValidationSchema, type BrickSpec } from "../packages/core/lib/utils/brick-spec.ts";
import { lintSpec } from "../packages/core/lib/utils/lint-spec.ts";
import { prepareFormData } from "../packages/core/lib/utils/prepare.ts";
import { collectUniqueChecks } from "../packages/core/lib/utils/unique.ts";
import { validateFormData } from "../packages/core/lib/validators/validator.ts";
import { checkIdentity, formatIban } from "../packages/core/lib/utils/identity.ts";
import { checkCompanyRegistry, checkPlate, formatCompanyRegistry, formatPlate } from "../packages/core/lib/utils/registries.ts";
import { formatIsoMoment, resolveMoment, type MomentLimit } from "../packages/core/lib/utils/moments.ts";
import { parseMrz } from "../packages/core/lib/utils/mrz.ts";
import { loadJsRuntime } from "../packages/core/lib/services/js-runtime.ts";
// the core's own copy: workspaces install dependencies per package
import jsonLogic from "../packages/core/node_modules/json-logic-js/logic.js";

type Case = {
  name: string;
  spec: BrickSpec;
  locales: (string | null)[];
  data: unknown[];
  /** The local date and time read as now; needed by a case with a limit that follows today. */
  now?: string;
  /** Answers the host gives beside the form. */
  scope?: Record<string, unknown>;
  /** Records what prepareFormData makes of each sample too. */
  prepare?: boolean;
  /** Records the answers collectUniqueChecks asks the host to look up. */
  unique?: boolean;
};

await loadJsRuntime();

const root = new URL("../parity/", import.meta.url);
const cases = JSON.parse(readFileSync(new URL("cases.json", root), "utf8")) as Case[];
const read = (name: string) => JSON.parse(readFileSync(new URL(name, root), "utf8"));
const logicCases = read("jsonlogic.json") as { logic: unknown; data: unknown }[];
const utils = read("utils.json") as Record<string, unknown[]>;

// JSON keeps no undefined: mark it, so the port can tell it from null
const marked = (value: unknown): unknown => (value === undefined ? { $undefined: true } : value);
const evaluate = (logic: unknown, data: unknown) => {
  try {
    return { result: marked(jsonLogic.apply(logic as never, data)) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
};
const pairs = (name: string) => utils[name] as [string, string][];

const core = JSON.parse(readFileSync(new URL("../packages/core/package.json", import.meta.url), "utf8")) as { version: string };

const expected = {
  core: core.version,
  cases: cases.map(({ name, spec, locales, data, now, scope, prepare, unique }) => ({
    name,
    ...(prepare
      ? { prepared: data.map((sample) => prepareFormData(spec, sample as Record<string, unknown>, { context: scope, clock: { now } })) }
      : {}),
    ...(unique ? { unique: data.map((sample) => collectUniqueChecks(spec, sample, locales[0] ?? undefined, scope)) } : {}),
    lint: lintSpec(spec),
    locales: locales.map((locale) => ({
      locale,
      schema: buildValidationSchema(spec, locale ?? undefined),
      results: data.map((sample) => {
        try {
          return validateFormData(spec, sample, locale ?? undefined, scope, { now });
        } catch (error) {
          return { error: error instanceof Error ? error.message : String(error) };
        }
      }),
    })),
  })),
  jsonlogic: logicCases.map(({ logic, data }) => evaluate(logic, data)),
  utils: {
    identity: pairs("identity").map(([format, value]) => checkIdentity(format, value)),
    formatIban: (utils.formatIban as string[]).map((value) => formatIban(value)),
    plates: pairs("plates").map(([format, value]) => [checkPlate(format, value), formatPlate(format, value)]),
    registries: pairs("registries").map(([format, value]) => [
      checkCompanyRegistry(format, value),
      formatCompanyRegistry(format, value),
    ]),
    limits: (utils.limits as [MomentLimit, Record<string, unknown>, string][]).map(([limit, scope, now]) => {
      const moment = resolveMoment(limit, scope, { now });
      return moment ? [moment.kind, formatIsoMoment(moment)] : null;
    }),
    mrz: (utils.mrz as string[]).map((text) => parseMrz(text)),
  },
};

const output = `${JSON.stringify(expected, null, 2)}\n`;
const target = new URL("expected.json", root);

if (process.argv.includes("--check")) {
  let current = "";
  try {
    current = readFileSync(target, "utf8");
  } catch {
    // missing file: stale by definition
  }
  if (current !== output) {
    console.error("parity/expected.json is stale: run `bun scripts/parity.ts`.");
    process.exit(1);
  }
} else {
  writeFileSync(target, output);
  const init = new URL("../python/src/formkrafter/__init__.py", import.meta.url);
  writeFileSync(init, readFileSync(init, "utf8").replace(/^CORE_VERSION = ".*"$/m, `CORE_VERSION = "${core.version}"`));
  const lib = new URL("../rust/src/lib.rs", import.meta.url);
  writeFileSync(
    lib,
    readFileSync(lib, "utf8").replace(/^pub const CORE_VERSION: &str = ".*";$/m, `pub const CORE_VERSION: &str = "${core.version}";`)
  );
  console.log(`wrote ${expected.cases.length} cases (core ${core.version})`);
}
