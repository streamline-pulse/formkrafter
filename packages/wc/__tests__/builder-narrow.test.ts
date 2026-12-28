import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const css = readFileSync(join(import.meta.dir, '../src/components/fk-form-builder/fk-form-builder.css'), 'utf8');

/**
 * Stencil scopes the rules of the builder (`.fk-builder__palette.sc-fk-form-builder`)
 * but not those inside `@container`: the narrow layout must come last and be one
 * class stronger, or the columns keep their widths and the form shrinks to nothing.
 */
describe('the narrow builder', () => {
  const at = css.indexOf('@container (max-width: 820px)');
  const narrow = css.slice(at);

  test('comes after the rules of the columns', () => {
    for (const column of ['palette', 'main', 'inspector']) {
      const base = css.indexOf(`\n.fk-builder__${column} {`);
      expect(base).toBeGreaterThan(-1);
      expect(at).toBeGreaterThan(base);
    }
  });

  test('outweighs the scoped rules', () => {
    for (const column of ['palette', 'main', 'inspector']) {
      expect(narrow).toContain(`.fk-builder > .fk-builder__${column}`);
      expect(narrow).not.toMatch(new RegExp(`(?<!> )\\.fk-builder__${column}\\s*[,{]`));
    }
  });
});
