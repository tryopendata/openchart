/**
 * Resolves public specifiers with Node and imports the ones that run headless, in a child
 * process rooted where a consumer would be, so the parent never loads package code and
 * resolution goes through the real exports maps.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const PROBE_SOURCE = `
const { resolveOnly, execute } = JSON.parse(process.env.OC_API_PROBE);
const describe = (error) => error instanceof Error ? \`\${error.name}: \${error.message}\` : String(error);
const report = {};
for (const specifier of [...resolveOnly, ...execute]) {
  try {
    report[specifier] = { url: import.meta.resolve(specifier) };
  } catch (error) {
    report[specifier] = { error: describe(error) };
  }
}
for (const specifier of execute) {
  if (report[specifier].error) continue;
  try {
    const namespace = await import(specifier);
    report[specifier].names = Object.keys(namespace);
  } catch (error) {
    report[specifier].error = describe(error);
  }
}
process.stdout.write(JSON.stringify(report));
`;

/** Allows for importing every entry of all six packages on a loaded CI runner. */
const PROBE_TIMEOUT_MS = 120_000;

/**
 * Resolves every specifier and imports the executable ones from `root`.
 *
 * @param resolveOnly - Specifiers to resolve without importing (assets, browser-only modules).
 * @param execute - Specifiers to import, whose runtime export names are returned.
 * @returns Per specifier, the resolved file and, for executed ones, the export names; or the
 *   error Node raised.
 * @throws {Error} When the probe process itself fails, with its stderr.
 */
export function probeRuntime(root, resolveOnly, execute) {
  let output;
  try {
    output = execFileSync(process.execPath, ['--input-type=module', '-e', PROBE_SOURCE], {
      cwd: root,
      env: { ...process.env, OC_API_PROBE: JSON.stringify({ resolveOnly, execute }) },
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: PROBE_TIMEOUT_MS,
    });
  } catch (cause) {
    throw new Error(`Runtime probe failed in ${root}: ${cause.stderr || cause.message}`, { cause });
  }
  const report = JSON.parse(output);
  return new Map(
    Object.entries(report).map(([specifier, { url, names, error }]) => [
      specifier,
      { file: url ? realFile(fileURLToPath(url)) : null, names, error },
    ]),
  );
}

/** Resolves symlinks when the file exists; a missing target is reported by its own check. */
function realFile(path) {
  return existsSync(path) ? realpathSync(path) : path;
}
