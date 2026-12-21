#!/usr/bin/env node
/**
 * Read-only audit of application source for OpenChart names that v10 removes from the public
 * package roots. It parses each file with the TypeScript syntax tree, resolves named, aliased,
 * type-only, re-exported, namespace and dynamic uses, and lists the supported replacement from
 * docs/migrating-v10.md. Validation and renderer contracts and uses it cannot follow are reported for review. It never writes files
 * and never suggests the version-locked `/internal` entries.
 *
 * Usage: node scripts/audit-v10-imports.mjs [--json] <file-or-directory>...
 *        node scripts/audit-v10-imports.mjs --list
 * Exit status: 0 nothing to change, 1 imports to migrate or review, 2 invalid usage.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { auditScript } from './import-audit/bindings.mjs';
import { symbolMap } from './import-audit/catalog.mjs';

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']);
const COMPONENT_EXTENSIONS = new Set(['.vue', '.svelte']);
const USAGE =
  'Usage: node scripts/audit-v10-imports.mjs [--json] <file-or-directory>...\n       node scripts/audit-v10-imports.mjs --list';

/** Thrown for usage mistakes the caller can fix by changing the command line. */
class UsageError extends Error {}

/** Parses argv into the requested mode, paths and output format. */
function parseArguments(argv) {
  const flags = argv.filter((arg) => arg.startsWith('-'));
  const paths = argv.filter((arg) => !arg.startsWith('-'));
  const unknown = flags.find((flag) => flag !== '--json' && flag !== '--list');
  if (unknown) throw new UsageError(`Unknown option ${unknown}. The audit only reads files.`);
  if (flags.includes('--list')) {
    if (paths.length) throw new UsageError('--list takes no paths.');
    return { list: true };
  }
  if (!paths.length) throw new UsageError('Pass at least one file or directory to audit.');
  return { json: flags.includes('--json'), paths };
}

/** Lists auditable files under each path, skipping node_modules and hidden directories. */
function collectFiles(paths) {
  const files = [];
  const visit = (path, explicit) => {
    let stats;
    try {
      stats = statSync(path);
    } catch (error) {
      if (error.code === 'ENOENT')
        throw new UsageError(`Path not found: ${path}`, { cause: error });
      throw error;
    }
    if (stats.isDirectory()) {
      const name = path.split(/[\\/]/).pop();
      if (!explicit && (name === 'node_modules' || name.startsWith('.'))) return;
      for (const entry of readdirSync(path).sort()) visit(join(path, entry), false);
      return;
    }
    const extension = extname(path);
    if (SOURCE_EXTENSIONS.has(extension) || COMPONENT_EXTENSIONS.has(extension)) files.push(path);
  };
  for (const path of paths) visit(path, true);
  return files;
}

/** Splits a file into parseable scripts; Vue and Svelte components contribute their script blocks. */
function scriptsOf(file, text) {
  if (!COMPONENT_EXTENSIONS.has(extname(file))) return [{ code: text, lineOffset: 0 }];
  return [...text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((match) => {
    const start = match.index + match[0].indexOf('>') + 1;
    return { code: match[1], lineOffset: text.slice(0, start).split('\n').length - 1 };
  });
}

/** Audits every file under the given paths without modifying them. */
function auditPaths(paths) {
  const files = collectFiles(paths);
  const findings = [];
  const review = [];
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    const name = relative(process.cwd(), file) || file;
    for (const { code, lineOffset } of scriptsOf(file, text)) {
      const result = auditScript(code, name, lineOffset);
      findings.push(...result.findings);
      review.push(...result.review);
    }
  }
  const byPosition = (a, b) =>
    a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column;
  return {
    scanned: files.length,
    findings: findings.sort(byPosition),
    review: review.sort(byPosition),
  };
}

/** Formats an audit result for a terminal reader. */
function formatText({ scanned, findings, review }) {
  const lines = findings.map((f) => {
    const what = f.name ? `${f.name} from ${f.source}` : `import from ${f.source}`;
    const alias = f.local && f.local !== f.name ? ` (as ${f.local})` : '';
    const types = f.typeOnly ? ' [type-only]' : '';
    return `${f.file}:${f.line}:${f.column}  ${f.kind}: ${what}${alias}${types}\n    ${f.replacement} See ${f.guide}`;
  });
  for (const r of review)
    lines.push(`${r.file}:${r.line}:${r.column}  review: ${r.source}\n    ${r.reason}`);
  const files = scanned === 1 ? 'file' : 'files';
  lines.push(
    `Scanned ${scanned} ${files}: ${findings.length} to migrate, ${review.length} to review. No files were changed.`,
  );
  return `${lines.join('\n')}\n`;
}

/** Runs the CLI and returns its exit status. */
function main(argv) {
  let options;
  let result;
  try {
    options = parseArguments(argv);
    if (options.list) {
      process.stdout.write(`${JSON.stringify(symbolMap(), null, 2)}\n`);
      return 0;
    }
    result = auditPaths(options.paths);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    process.stderr.write(`${error.message}\n${USAGE}\n`);
    return 2;
  }
  process.stdout.write(options.json ? `${JSON.stringify(result, null, 2)}\n` : formatText(result));
  return result.findings.length || result.review.length ? 1 : 0;
}

process.exitCode = main(process.argv.slice(2));
