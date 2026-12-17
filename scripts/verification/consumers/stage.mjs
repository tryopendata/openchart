/**
 * Builds the release staging tree: a copy of each package's publishable files
 * laid out as packages/<dir>, rewritten by the Release workflow's own steps the
 * way the publish job rewrites the checkout before `npm publish`.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readWorkflowStep, REWRITE_STEP, runWorkflowStep, VERIFY_STEP } from './release-workflow.mjs';

/** Package directories the release publishes, in the workflow's publish order. */
export const RELEASE_PACKAGES = ['core', 'engine', 'vanilla', 'react', 'vue', 'svelte'];

/**
 * Copies each package's manifest, top-level files and `files` entries into
 * stageRoot/packages/<dir>. npm pack later keeps only what it would publish, so
 * copying a superset changes nothing; an entry the build never produced is left
 * out here exactly as npm would leave it out of the tarball.
 */
export function stagePackages(repoRoot, stageRoot) {
  for (const dir of RELEASE_PACKAGES) {
    const source = join(repoRoot, 'packages', dir);
    const target = join(stageRoot, 'packages', dir);
    mkdirSync(target, { recursive: true });
    for (const entry of readdirSync(source, { withFileTypes: true })) {
      if (entry.isFile()) cpSync(join(source, entry.name), join(target, entry.name));
    }
    const manifest = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8'));
    for (const published of manifest.files ?? []) {
      const from = join(source, published);
      if (existsSync(from)) cpSync(from, join(target, published), { recursive: true });
    }
  }
}

/**
 * Applies the workflow's rewrite step, then its verification step, to the staged packages.
 *
 * @throws {Error} When either step fails, for example a sibling missing from the workspace
 *   or a `workspace:` reference left behind.
 */
export function rewriteForRelease(stageRoot, workflowPath) {
  runWorkflowStep(readWorkflowStep(workflowPath, REWRITE_STEP), stageRoot);
  runWorkflowStep(readWorkflowStep(workflowPath, VERIFY_STEP), stageRoot);
}
