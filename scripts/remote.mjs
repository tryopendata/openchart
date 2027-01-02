#!/usr/bin/env node
/**
 * Runs a shell command from the repo root on another machine through rr, or here when rr can't be used.
 *
 *   bun run remote --exclusive "bun run build && bun run test"
 *
 * A host can take several runs at once. `--exclusive` keeps the others off it, for a full suite
 * that uses most of its cores or memory.
 *
 * It runs here when rr isn't installed, when the hosts in `.rr.yaml` aren't set up on this
 * machine, in CI, or with OPENCHART_LOCAL=1. Once rr can be used, its failures are failures:
 * an unreachable host doesn't fall back to a local run.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** The names under `hosts:` in an `.rr.yaml`. */
export function projectHosts(yaml) {
  const block = yaml.match(/^hosts:\n((?:[ \t]+.*\n|\n)+)/m)?.[1] ?? '';
  return [...block.matchAll(/^\s*-\s*([\w.-]+)/gm)].map(([, name]) => name);
}

/**
 * What `rr host list` prints, null when rr isn't installed or can't read its config, or
 * undefined when it doesn't answer in time.
 */
function listHosts() {
  const { status, stdout, error } = spawnSync('rr', ['host', 'list'], {
    encoding: 'utf8',
    timeout: 5000,
  });
  if (error?.code === 'ETIMEDOUT') return undefined;
  return status === 0 ? stdout : null;
}

/**
 * Why commands have to run on this machine, or null when rr can take them.
 *
 * @param env - Environment to read `CI` and `OPENCHART_LOCAL` from.
 * @param readHosts - Returns the output of `rr host list`, null without a working rr, or
 *   undefined when rr is there but didn't answer. rr then has to report the problem itself.
 */
export function localReason(env = process.env, readHosts = listHosts) {
  if (env.CI) return 'this is CI';
  if (env.OPENCHART_LOCAL === '1') return 'OPENCHART_LOCAL=1';
  const output = readHosts();
  if (output === undefined) return null;
  if (output === null) return 'rr is not installed or has no config';
  let known;
  try {
    known = new Set(JSON.parse(output).data.hosts.map(({ name }) => name));
  } catch {
    return 'rr host list gave output this script cannot read';
  }
  const missing = projectHosts(readFileSync(`${ROOT}.rr.yaml`, 'utf8')).filter(
    (name) => !known.has(name),
  );
  return missing.length > 0 ? `rr has no host named ${missing.join(' or ')}` : null;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const flags = args[0] === '--exclusive' ? args.splice(0, 1) : [];
  const command = args.join(' ');
  if (!command) {
    console.error('Usage: bun run remote [--exclusive] "<command>"');
    process.exit(2);
  }
  const reason = localReason();
  if (reason) console.error(`Running on this machine: ${reason}.`);
  const [program, programArgs] = reason
    ? ['sh', ['-c', command]]
    : ['rr', ['run', ...flags, command]];
  const { status, error } = spawnSync(program, programArgs, { cwd: ROOT, stdio: 'inherit' });
  if (error) console.error(error.message);
  process.exit(status ?? 1);
}
