/**
 * Runs a fixture as a real consumer: a fresh Node process whose module graph
 * starts in the consumer directory, with no NODE_PATH or NODE_OPTIONS from the
 * workspace, recording every file it loads.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { placeFixture } from './fixture-files.mjs';

const RUNTIME_DIR = join(import.meta.dirname, 'runtime');

/** A consumer process exited non-zero. `stderr` holds its output. */
export class ConsumerRunError extends Error {
  constructor(fixtureName, status, stderr) {
    super(`Consumer fixture ${fixtureName} exited ${status}:\n${stderr}`);
    this.name = 'ConsumerRunError';
    this.stderr = stderr;
  }
}

/**
 * Copies the fixture into consumerRoot and runs its default export there.
 *
 * @param options.args - JSON-serializable arguments passed to the fixture.
 * @param options.svelte - Compile `.svelte` modules on load, as a Svelte app's bundler would.
 * @returns The fixture's result and the absolute paths of every file module the process loaded.
 * @throws {ConsumerRunError} When the fixture throws or the process fails.
 */
export function runConsumer(consumerRoot, fixtureName, { args = [], svelte = false } = {}) {
  const fixturePath = placeFixture(consumerRoot, fixtureName);
  const reportPath = join(consumerRoot, `${fixtureName}.report.json`);
  // Hooks run last-registered first, so the recorder goes after the Svelte
  // loader to see compiled components before the loader short-circuits them.
  const preloads = [...(svelte ? ['svelte-loader.mjs'] : []), 'load-recorder.mjs'].flatMap((file) => [
    '--import',
    join(RUNTIME_DIR, file),
  ]);
  const { NODE_PATH, NODE_OPTIONS, ...env } = process.env;
  const run = spawnSync(
    process.execPath,
    [...preloads, join(RUNTIME_DIR, 'run-fixture.mjs'), fixturePath, reportPath, JSON.stringify(args)],
    { cwd: consumerRoot, env, encoding: 'utf8' },
  );
  if (run.error) throw new Error(`Could not start Node for consumer fixture ${fixtureName}`, { cause: run.error });
  if (run.status !== 0) throw new ConsumerRunError(fixtureName, run.status, run.stderr);
  const report = JSON.parse(readFileSync(reportPath, 'utf8'));
  return {
    result: report.result,
    loadedFiles: report.loaded.filter((url) => url.startsWith('file:')).map((url) => fileURLToPath(url)),
  };
}

/** Names the OpenChart packages (such as `openchart-core`) whose installed files a consumer loaded, sorted. */
export function loadedOpenChartPackages(loadedFiles, consumerRoot) {
  const prefix = ['node_modules', '@opendata-ai', ''].join(sep);
  const names = loadedFiles
    .map((file) => relative(consumerRoot, file))
    .filter((path) => path.startsWith(prefix))
    .map((path) => path.split(sep)[2]);
  return [...new Set(names)].sort();
}

/**
 * Lists loaded files from outside the consumer and outside any node_modules,
 * other than this harness's own runtime: a workspace package's source or dist,
 * which a real consumer can never reach.
 */
export function unpackagedFiles(loadedFiles, consumerRoot) {
  return loadedFiles.filter(
    (file) =>
      !file.startsWith(consumerRoot) &&
      !file.startsWith(RUNTIME_DIR) &&
      !file.split(sep).includes('node_modules'),
  );
}
