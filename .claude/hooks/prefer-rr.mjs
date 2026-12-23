#!/usr/bin/env node
/**
 * PreToolUse hook for Bash: stops a full test suite from running on this machine when rr can
 * run it elsewhere, and names the command to use. Without rr it allows everything.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { localReason } from '../../scripts/remote.mjs';

/** Commands that hand the work to rr, or say on purpose that it runs here. */
const PLACED = /\brr (?:run|exec)\b|\bbun run remote\b|scripts\/remote\.mjs|\bOPENCHART_LOCAL=1\b/;

/** Full suites and browser runs. A run that names a test file or filter is allowed here. */
const HEAVY = [
  /^(?:bun run test(?::coverage)?|(?:bunx |npx )?vitest run)(?:\s+-\S+)*$/,
  /^bun run test:(?:static|invariants|perf|packed-browser)\b/,
  /^(?:bunx |npx )(?:--no-install )?playwright test\b(?!.*(?:visual|update-snapshots))/,
  /^make (?:-C \S+ )?(?:e2e|build|test)\b/,
  /^node (?:site\/)?scripts\/e2e\.mjs\b/,
];

/** The first part of a shell command that should run through rr, or null. */
export function heavyPart(command) {
  if (PLACED.test(command)) return null;
  const parts = command.split(/&&|\|\||[;|\n]/).map((part) =>
    part
      .replace(/(?:\s*(?:\d*>>?\s*&?\S+|&))+\s*$/, '')
      .trim()
      .replace(/^(?:\w+=\S*\s+)+/, ''),
  );
  return parts.find((part) => HEAVY.some((pattern) => pattern.test(part))) ?? null;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { tool_input: input } = JSON.parse(readFileSync(0, 'utf8'));
  const heavy = heavyPart(input?.command ?? '');
  if (heavy && localReason() === null) {
    console.error(
      `Run "${heavy}" through rr, not on this machine: bun run remote "bun run build && <command>" (runs from the repo root). For a deliberate local run, prefix the command with OPENCHART_LOCAL=1.`,
    );
    process.exit(2);
  }
}
