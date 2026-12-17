/**
 * Reads and runs steps of the Release workflow (.github/workflows/release.yml),
 * so the packed-consumer check applies the dependency rewrite the published
 * packages get rather than a copy of it that could drift.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

/** Step that pins `workspace:*` dependencies to the sibling packages' versions. */
export const REWRITE_STEP = 'Rewrite workspace dependencies to real versions';

/** Step that fails the release when a `workspace:` reference survives the rewrite. */
export const VERIFY_STEP = 'Verify no workspace references remain';

/**
 * Returns the `run` script of the one step with this name in the workflow.
 *
 * @throws {Error} When no step, or more than one, has the name, or the step has no `run` script.
 */
export function readWorkflowStep(workflowPath, stepName) {
  const workflow = parse(readFileSync(workflowPath, 'utf8'));
  const matches = Object.values(workflow.jobs ?? {})
    .flatMap((job) => job.steps ?? [])
    .filter((step) => step.name === stepName);
  if (matches.length !== 1) {
    throw new Error(`${workflowPath} has ${matches.length} steps named "${stepName}", expected 1`);
  }
  const [step] = matches;
  if (typeof step.run !== 'string') {
    throw new Error(`${workflowPath} step "${stepName}" has no run script`);
  }
  return step.run;
}

/**
 * Runs a workflow `run` script with the shell GitHub Actions uses on Linux runners.
 *
 * @param cwd - Directory standing in for the repository checkout.
 * @throws {Error} When the script exits non-zero; the message carries its output.
 */
export function runWorkflowStep(script, cwd) {
  const run = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', script], {
    cwd,
    encoding: 'utf8',
  });
  if (run.error) throw new Error(`Could not start bash for a workflow step in ${cwd}`, { cause: run.error });
  if (run.status !== 0) {
    throw new Error(`Workflow step exited ${run.status} in ${cwd}:\n${run.stdout}${run.stderr}`);
  }
  return run.stdout;
}
