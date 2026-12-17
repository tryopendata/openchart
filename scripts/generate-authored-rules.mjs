#!/usr/bin/env node
/**
 * Generates the per-family structural rules the engine checks authored specs with, from the
 * published schemas in packages/core/schema. Writes
 * packages/engine/src/compiler/authored/generated/rules.ts.
 *
 * Run `node scripts/generate-authored-rules.mjs` after regenerating the schemas. Pass `--check`
 * to exit 1 when the committed rules differ from a fresh generation.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderAuthoredRules, RULES_PATH } from './authored-rules/render.mjs';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const outPath = join(repoRoot, RULES_PATH);
const next = renderAuthoredRules(repoRoot);

if (process.argv.includes('--check')) {
  const current = existsSync(outPath) ? readFileSync(outPath, 'utf8') : '';
  if (current === next) console.log('Authored rules are up to date.');
  else {
    console.error(`Authored rules drift: ${RULES_PATH} is out of date. Run: node scripts/generate-authored-rules.mjs`);
    process.exitCode = 1;
  }
} else {
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, next);
  console.log(`Wrote ${RULES_PATH} (${next.length} bytes)`);
}
