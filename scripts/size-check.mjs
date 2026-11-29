#!/usr/bin/env node
/**
 * Size budget for the published packages.
 *
 * The docs advertise concrete bundle sizes against Form.io; this keeps the
 * claim honest and catches a heavy dependency the day it lands rather than
 * releases later. Methodology matches the docs table: bundle the package
 * entry with bun, minified, and measure the gzipped output.
 *
 * Budgets are current size plus ~10% headroom — tighten or raise them
 * consciously when the numbers move for a good reason.
 *
 * Reading the numbers: the bundle uses code splitting, so dynamic imports
 * (acorn in core, CodeMirror in wc) stay separate chunks. The first figure
 * is the eager cost — the entry plus the chunks it imports statically; the
 * total adds the on-demand chunks, under its own budget, and is the
 * everything-included upper bound (react/vue re-export every component).
 * These are drift tripwires, not the download sizes advertised in the docs.
 */
import { mkdtempSync, rmSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { gzipSync } from 'node:zlib'

const ROOT = resolve(import.meta.dirname, '..')

// budgetKb: the eager cost; totalKb: eager plus the on-demand chunks.
const TARGETS = [
  { name: 'formkrafter-core', entry: 'packages/core/dist/index.js', budgetKb: 78, totalKb: 105 },
  { name: 'formkrafter-wc (builder + renderer)', entry: 'packages/wc/dist/components/index.js', budgetKb: 83, totalKb: 110, external: [] },
  { name: 'formkrafter-react', entry: 'packages/react/dist/index.js', budgetKb: 140, totalKb: 375, external: ['react'] },
  { name: 'formkrafter-vue', entry: 'packages/vue/dist/index.js', budgetKb: 140, totalKb: 375, external: ['vue'] },
  { name: 'formkrafter-wc styles.css', file: 'packages/wc/dist/formkrafter-wc/formkrafter-wc.css', budgetKb: 10 },
  { name: 'formkrafter-react-native', entry: 'packages/react-native/dist/index.js', budgetKb: 118, totalKb: 118, external: ['react', 'react-native'] },
]

// Static `import … from "./chunk"` / `import "./chunk"`, not `import("./chunk")`.
const STATIC_IMPORT = /\b(?:import|export)\s*(?:[\w$*{][^"'()]*?\bfrom\s*)?["'](\.\/[^"']+)["']/g

/** The entry and every chunk it reaches through static imports. */
function staticClosure(dir, entry) {
  const seen = new Set()
  const visit = (file) => {
    if (seen.has(file)) return
    seen.add(file)
    for (const [, spec] of readFileSync(join(dir, file), 'utf8').matchAll(STATIC_IMPORT)) {
      visit(spec.slice(2))
    }
  }
  visit(entry)
  return [...seen]
}

function gzippedConcat(dir, files) {
  return gzipSync(Buffer.concat(files.map((f) => readFileSync(join(dir, f))))).length
}

const out = mkdtempSync(join(tmpdir(), 'fk-size-'))
let failed = 0

try {
  for (const target of TARGETS) {
    let bytes
    let lazyBytes = 0
    if (target.file) {
      bytes = gzipSync(readFileSync(join(ROOT, target.file))).length
    } else {
      const dir = join(out, target.name.replace(/[^a-z-]/g, ''))
      execFileSync(
        'bun',
        [
          'build',
          join(ROOT, target.entry),
          '--minify',
          '--target=browser',
          '--splitting',
          '--entry-naming=entry.[ext]',
          '--chunk-naming=chunk-[hash].[ext]',
          ...(target.external ?? []).flatMap((e) => ['--external', e]),
          '--outdir',
          dir,
        ],
        { stdio: ['ignore', 'ignore', 'inherit'] },
      )
      const eager = staticClosure(dir, 'entry.js')
      const all = readdirSync(dir).filter((f) => f.endsWith('.js'))
      bytes = gzippedConcat(dir, eager)
      lazyBytes = gzippedConcat(dir, all) - bytes
    }

    const kb = bytes / 1024
    const totalKb = (bytes + lazyBytes) / 1024
    const over = kb > target.budgetKb || (target.totalKb !== undefined && totalKb > target.totalKb)
    if (over) failed++
    console.log(
      `  ${over ? 'FAIL' : 'ok  '}  ${target.name.padEnd(40)} ${kb.toFixed(1).padStart(7)} KB gz  (budget ${target.budgetKb} KB)` +
        (target.totalKb !== undefined
          ? `  + ${(lazyBytes / 1024).toFixed(1)} KB on demand = ${totalKb.toFixed(1)} KB  (budget ${target.totalKb} KB)`
          : ''),
    )
  }

  if (failed > 0) {
    console.error(`\n${failed} artifact(s) exceed their size budget.`)
    process.exit(1)
  }
  console.log('\nAll artifacts are within budget.')
} finally {
  rmSync(out, { recursive: true, force: true })
}
