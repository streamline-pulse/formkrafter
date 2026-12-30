import { iterateBricks } from "./brick-spec.js";
import type { BrickSpec } from "./brick-spec.js";
import { listedOptions } from "../validators/value-checks.js";

export type SpecIssueCode =
    | "validations-without-data-type"
    | "input-without-key"
    | "duplicate-key"
    | "collection-without-children"
    | "content-in-row"
    | "options-not-in-form"
    | "image-without-text";

export interface SpecIssue {
    code: SpecIssueCode;
    path: string;
    key?: string;
    message: string;
}

const isDataCarrying = (brick: BrickSpec): boolean =>
    brick.type === "input" || brick.type === "collection";

const isRow = (brick: BrickSpec): boolean => brick.type === "panel" && brick.id === "row";

export function lintSpec(spec?: BrickSpec): SpecIssue[] {
    if (!spec) return [];

    const issues: SpecIssue[] = [];
    const seen = new Map<string, string>();

    for (const { brick, path } of iterateBricks(spec)) {
        const key = brick.configs?.key;

        if (isDataCarrying(brick)) {
            if (!key) {
                issues.push({
                    code: "input-without-key",
                    path,
                    message: `${brick.type} brick "${brick.id}" has no configs.key — it carries no data and is skipped by validation`,
                });
            } else if (!brick.dataType || brick.dataType === "void") {
                if (brick.validations?.length) {
                    issues.push({
                        code: "validations-without-data-type",
                        path,
                        key,
                        message: `"${key}" declares ${brick.validations.length} validation(s) but has no dataType — they are silently skipped, on the client and on the server`,
                    });
                }
            }
        }

        if (key && brick.validations?.some(({ validator }) => validator === "inOptions") && !listedOptions(brick)) {
            issues.push({
                code: "options-not-in-form",
                path,
                key,
                message: `"${key}" must hold a value of its list, but the form does not contain the list — the check is skipped, on the client and on the server`,
            });
        }

        if (key && isDataCarrying(brick)) {
            const previous = seen.get(key);
            if (previous) {
                issues.push({
                    code: "duplicate-key",
                    path,
                    key,
                    message: `key "${key}" is used by two bricks (${previous} and ${path}) — their values collide in the form data`,
                });
            } else {
                seen.set(key, path);
            }
        }

        if (brick.type === "collection" && !brick.children?.length) {
            issues.push({
                code: "collection-without-children",
                path,
                key,
                message: `collection "${key ?? brick.id}" has no row template — it can never produce data`,
            });
        }

        if (brick.id === "image" && brick.configs?.src && !brick.configs.alt && brick.configs.decorative !== true) {
            issues.push({
                code: "image-without-text",
                path,
                message: "this image has no alternative text and is not marked as decorative — somebody who cannot see it is told nothing",
            });
        }

        if (isRow(brick)) {
            for (const [index, child] of (brick.children ?? []).entries()) {
                if (child?.type !== "output" || child.id === "image") continue;
                issues.push({
                    code: "content-in-row",
                    path: `${path}.${index}`,
                    message: `${child.id} brick in a row takes a column like a field and reads as a label without one — place it above or below the row`,
                });
            }
        }
    }

    return issues;
}

const warningCache = new WeakMap<BrickSpec, string[]>();

export function validationWarnings(spec?: BrickSpec): string[] {
    if (!spec) return [];

    let warnings = warningCache.get(spec);
    if (!warnings) {
        warnings = lintSpec(spec)
            .filter((issue) => issue.code === "validations-without-data-type" || issue.code === "options-not-in-form")
            .map((issue) => issue.message);
        warningCache.set(spec, warnings);
    }
    return warnings;
}
