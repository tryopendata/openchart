import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parse } from 'yaml';

const PACKAGES = ['core', 'engine', 'vanilla', 'react', 'vue', 'svelte'];

/** A throwaway repo laid out like openchart at 8.8.0, with a bare repo as origin. */
async function releaseRepo(changelog = '# Changelog\n') {
  const base = await mkdtemp(join(tmpdir(), 'openchart-release-test-'));
  const root = join(base, 'repo');
  const origin = join(base, 'origin.git');
  await mkdir(join(root, 'scripts'), { recursive: true });
  await cp(new URL('../release.mjs', import.meta.url), join(root, 'scripts/release.mjs'));
  for (const name of PACKAGES) {
    await mkdir(join(root, 'packages', name), { recursive: true });
    await writeFile(join(root, 'packages', name, 'package.json'), '{"version":"8.8.0"}\n');
    await writeFile(join(root, 'packages', name, 'CHANGELOG.md'), '# Changelog\n');
  }
  await writeFile(join(root, 'CHANGELOG.md'), changelog);
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  execFileSync('git', ['init', '--bare', '-b', 'main', origin]);
  git('init', '-b', 'main');
  git('config', 'user.email', 'release-test@example.invalid');
  git('config', 'user.name', 'Release test');
  git('config', 'commit.gpgsign', 'false');
  git('add', '.');
  git('commit', '-m', 'release: openchart v8.8.0');
  git('tag', 'core-v8.8.0');
  git('commit', '--allow-empty', '-m', 'feat: fallback release behavior');
  git('remote', 'add', 'origin', origin);
  git('push', '-q', 'origin', 'main');
  const release = (env = {}) =>
    spawnSync(process.execPath, ['scripts/release.mjs', 'minor', '--dry-run'], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, CI: '', ...env },
    });
  return { base, root, origin, git, release, cleanup: () => rm(base, { recursive: true, force: true }) };
}

for (const reviewed of [true, false]) {
  test(`release dry run uses ${reviewed ? 'reviewed notes' : 'conventional commits'} without writing`, async () => {
    const changelog = reviewed
      ? '# Changelog\n\n## [8.9.0] - 2026-10-14\n\n### Fixed\n\n- Reviewed release behavior.\n\n## [8.8.0]\n\nOlder notes.\n'
      : '# Changelog\n';
    const repo = await releaseRepo(changelog);
    try {
      const before = repo.git('rev-parse', 'HEAD');
      const { status, stdout, stderr } = repo.release({ CI: 'true' });
      assert.equal(status, 0, stderr);
      assert.match(stdout, /Releasing: 8\.8\.0 -> 8\.9\.0 \(dry run\)/);
      assert.match(stdout, reviewed ? /Reviewed release behavior/ : /fallback release behavior/);
      if (reviewed) assert.doesNotMatch(stdout, /Older notes|fallback release behavior/);
      assert.equal(repo.git('status', '--porcelain'), '');
      assert.equal(repo.git('rev-parse', 'HEAD'), before);
      assert.equal(await readFile(join(repo.root, 'CHANGELOG.md'), 'utf8'), changelog);
    } finally {
      await repo.cleanup();
    }
  });
}

test('untracked files do not block a release', async () => {
  const repo = await releaseRepo();
  try {
    await writeFile(join(repo.root, 'notes.local.md'), 'scratch\n');
    const { status, stdout, stderr } = repo.release();
    assert.equal(status, 0, stderr);
    assert.match(stdout, /Releasing: 8\.8\.0 -> 8\.9\.0 \(dry run\)/);
  } finally {
    await repo.cleanup();
  }
});

test('a modified tracked file blocks a release', async () => {
  const repo = await releaseRepo();
  try {
    await writeFile(join(repo.root, 'CHANGELOG.md'), '# Changelog\n\nedited\n');
    const { status, stdout, stderr } = repo.release();
    assert.equal(status, 1);
    assert.match(stderr, /Working tree is not clean/);
    assert.match(stderr, /CHANGELOG\.md/);
    assert.doesNotMatch(stdout, /Releasing:/);
  } finally {
    await repo.cleanup();
  }
});

test('main behind origin blocks a release', async () => {
  const repo = await releaseRepo();
  try {
    const other = join(repo.base, 'other');
    execFileSync('git', ['clone', '-q', repo.origin, other]);
    const git = (...args) => execFileSync('git', args, { cwd: other, encoding: 'utf8' });
    git('-c', 'user.email=o@example.invalid', '-c', 'user.name=o', '-c', 'commit.gpgsign=false', 'commit', '--allow-empty', '-qm', 'fix: landed elsewhere');
    git('push', '-q', 'origin', 'main');
    const { status, stdout, stderr } = repo.release();
    assert.equal(status, 1);
    assert.match(stderr, /main is 1 commit\(s\) behind origin\/main\. Pull first\./);
    assert.doesNotMatch(stdout, /Releasing:/);
  } finally {
    await repo.cleanup();
  }
});

// The Release workflow publishes from the core tag the script creates, so a
// commit landing on main after the release commit can't skip the publish.
const workflow = parse(
  await readFile(new URL('../../.github/workflows/release.yml', import.meta.url), 'utf8'),
);
const versionStep = workflow.jobs.publish.steps.find((step) => step.id === 'version');

test('the Release workflow runs on core tags only, not on pushes to main', async () => {
  assert.deepEqual(workflow.on, { push: { tags: ['core-v*'] } });
  assert.equal(workflow.jobs.publish.if, undefined);
  const script = await readFile(new URL('../release.mjs', import.meta.url), 'utf8');
  assert.match(script, /const tag = `\$\{pkg\}-v\$\{newVersion\}`/);
  assert.equal(PACKAGES[0], 'core');
});

for (const [tag, expected] of [
  ['core-v8.9.0', 'version=8.9.0'],
  ['core-v8.9.1', null],
]) {
  test(`the workflow's version step ${expected ? 'reads' : 'refuses'} ${tag} for packages at 8.9.0`, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'openchart-release-step-'));
    try {
      await mkdir(join(dir, 'packages/core'), { recursive: true });
      await writeFile(join(dir, 'packages/core/package.json'), '{"version":"8.9.0"}\n');
      const output = join(dir, 'github-output');
      await writeFile(output, '');
      const result = spawnSync('bash', ['-e', '-c', versionStep.run], {
        cwd: dir,
        encoding: 'utf8',
        env: { ...process.env, GITHUB_REF_NAME: tag, GITHUB_OUTPUT: output },
      });
      if (expected) {
        assert.equal(result.status, 0, result.stderr);
        assert.equal((await readFile(output, 'utf8')).trim(), expected);
      } else {
        assert.equal(result.status, 1);
        assert.match(result.stdout, /Tag core-v8\.9\.1 does not match packages\/core version 8\.9\.0/);
        assert.equal(await readFile(output, 'utf8'), '');
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
}
