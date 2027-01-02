#!/usr/bin/env node
/**
 * PreToolUse hook for Bash: stops a full test suite from running on this machine when rr can
 * run it elsewhere, and names the command to use. Without rr it allows everything.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { localReason } from '../../scripts/remote.mjs';

/** Test runner options whose value is a separate word, so that word is not a test filter. */
const VALUE_OPTIONS = /\s--?(?:reporter|project|config|c|pool|shard|maxWorkers|environment)\s+[^-\s]\S*/g;

/**
 * Full suites and browser runs. A run that names a test file or filter is allowed here, except
 * the site's e2e script, which needs a full site build.
 */
const HEAVY = [
  /^(?:bun run test(?::coverage)?|(?:bunx |npx )?vitest run)(?:\s+-\S+)*$/,
  /^bun run test:(?:static|invariants|browser|perf|packed-browser)\b(?!.*\.spec\.ts\b)/,
  /^(?:bunx |npx )(?:--no-install )?playwright test\b(?!.*(?:visual|update-snapshots|\.spec\.ts\b))/,
  /^make (?:-C \S+ )?(?:e2e|build|test)\b/,
  /^node (?:site\/)?scripts\/e2e\.mjs\b/,
];

/** The commands of a shell line. Separators inside quotes and heredoc bodies don't split it. */
function commandsOf(line) {
  const code = line.replace(/<<-?\s*(['"]?)([^\s'"<>;|&]+)\1([^\n]*)\n[\s\S]*?(?:\n\s*\2(?=\n|$)|$)/g, '$3');
  const words = code.match(/\\[\s\S]|'[^']*'|"(?:\\[\s\S]|[^"\\])*"|&&|\|\||[;|\n]|[\s\S]/g) ?? [];
  const commands = [''];
  for (const word of words) {
    if (/^(?:&&|\|\||[;|\n])$/.test(word)) commands.push('');
    else commands[commands.length - 1] += word;
  }
  return commands;
}

/** The first command in a shell line that should run through rr, or null. */
export function heavyPart(line) {
  for (const command of commandsOf(line)) {
    const bare = command
      .replace(/^[\s({]+/, '')
      .replace(/[\s)}]+$/, '')
      .replace(/(?:\s*(?:\d*>>?\s*&?\S+|&))+\s*$/, '');
    const [assignments] = bare.match(/^(?:\w+=\S*\s+)*/);
    if (/\bOPENCHART_LOCAL=1\b/.test(assignments)) continue;
    const run = bare.slice(assignments.length);
    if (HEAVY.some((pattern) => pattern.test(run.replace(VALUE_OPTIONS, '')))) return run;
  }
  return null;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { tool_input: input } = JSON.parse(readFileSync(0, 'utf8'));
  const heavy = heavyPart(input?.command ?? '');
  if (heavy && localReason() === null) {
    console.error(
      `Run "${heavy}" through rr, not on this machine: bun run remote "bun run build && <command>" (runs from the repo root; add --exclusive before the command for all of Vitest or test:browser). For a deliberate local run, prefix the command with OPENCHART_LOCAL=1.`,
    );
    process.exit(2);
  }
}
