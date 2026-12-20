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
  const release = (env = {}, args = ['minor', '--dry-run']) =>
    spawnSync(process.execPath, ['scripts/release.mjs', ...args], {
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

test('a keyword bump from a prerelease asks for the version instead of guessing', async () => {
  const repo = await releaseRepo();
  try {
    for (const name of PACKAGES)
      await writeFile(join(repo.root, 'packages', name, 'package.json'), '{"version":"8.9.0-rc.1"}\n');
    for (const bump of ['patch', 'minor', 'major']) {
      const { status, stdout, stderr } = repo.release({ CI: 'true' }, [bump, '--dry-run']);
      assert.equal(status, 1, stdout);
      assert.match(stderr, /8\.9\.0-rc\.1 is a prerelease; pass the next version explicitly/);
      assert.doesNotMatch(stdout, /NaN/);
    }
    const explicit = repo.release({ CI: 'true' }, ['8.9.0-rc.2', '--dry-run']);
    assert.equal(explicit.status, 0, explicit.stderr);
    assert.match(explicit.stdout, /Releasing: 8\.9\.0-rc\.1 -> 8\.9\.0-rc\.2 \(dry run\)/);
  } finally {
    await repo.cleanup();
  }
});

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

test('the Release workflow runs on core tags only, not on pushes to main', () => {
  assert.deepEqual(workflow.on, { push: { tags: ['core-v*'] } });
  assert.equal(workflow.jobs.publish.if, undefined);
});

/**
 * Puts a `gh` stub first on PATH that records each call and answers like the GitHub API:
 * `refuse` maps a tag to the error text the API returns for it.
 */
async function fakeGh(repo, refuse = {}) {
  const bin = join(repo.base, 'bin');
  const log = join(repo.base, 'gh.log');
  await mkdir(bin, { recursive: true });
  await writeFile(log, '');
  const cases = Object.entries(refuse)
    .map(([tag, error]) => `  *refs/tags/${tag}\\ *) echo '${error}' >&2; exit 1 ;;`)
    .join('\n');
  await writeFile(
    join(bin, 'gh'),
    `#!/bin/sh\nprintf '%s\\n' "$*" >> '${log}'\ncase "$* " in\n${cases}\nesac\n`,
    { mode: 0o755 },
  );
  return {
    env: { PATH: `${bin}:${process.env.PATH}` },
    calls: async () => (await readFile(log, 'utf8')).split('\n').filter(Boolean),
  };
}

const tagCalls = (version, sha, packages = PACKAGES) =>
  packages.map(
    (name) => `api repos/{owner}/{repo}/git/refs -f ref=refs/tags/${name}-v${version} -f sha=${sha}`,
  );

test('a release commits the bump, tags every package from the release commit and pushes main', async () => {
  const repo = await releaseRepo('# Changelog\n\n## [8.9.0] - 2026-10-14\n\n- Reviewed release behavior.\n');
  try {
    const gh = await fakeGh(repo);
    const { status, stdout, stderr } = repo.release(gh.env, ['minor']);
    assert.equal(status, 0, stderr);
    const sha = repo.git('rev-parse', 'HEAD');
    assert.equal(repo.git('log', '-1', '--format=%s'), 'release: openchart v8.9.0');
    assert.deepEqual(await gh.calls(), tagCalls('8.9.0', sha));
    assert.match(stdout, /Created 6 verified tags via GitHub API \(6 total\)/);
    const origin = (...args) => execFileSync('git', ['--git-dir', repo.origin, ...args], { encoding: 'utf8' }).trim();
    assert.equal(origin('rev-parse', 'main'), sha);
    assert.equal(origin('branch', '--list', 'release-staging'), '');
    for (const name of PACKAGES) {
      const manifest = await readFile(join(repo.root, 'packages', name, 'package.json'), 'utf8');
      assert.equal(JSON.parse(manifest).version, '8.9.0', name);
      const changelog = await readFile(join(repo.root, 'packages', name, 'CHANGELOG.md'), 'utf8');
      assert.match(changelog, /^# Changelog\n\n## \[8\.9\.0\]\(.*core-v8\.8\.0\.\.\.core-v8\.9\.0\) \(\d{4}-\d{2}-\d{2}\)\n\n- Reviewed release behavior\.\n/, name);
    }
    assert.equal(repo.git('status', '--porcelain'), '');
  } finally {
    await repo.cleanup();
  }
});

test('a rerun skips a tag GitHub already has and tags the rest', async () => {
  const repo = await releaseRepo();
  try {
    const gh = await fakeGh(repo, { 'engine-v8.9.0': 'gh: Reference already exists (HTTP 422)' });
    const { status, stdout, stderr } = repo.release(gh.env, ['minor']);
    assert.equal(status, 0, stderr);
    assert.deepEqual(await gh.calls(), tagCalls('8.9.0', repo.git('rev-parse', 'HEAD')));
    assert.match(stdout, /Tag engine-v8\.9\.0 already exists, skipping\nCreated 5 verified tags via GitHub API \(6 total\)/);
  } finally {
    await repo.cleanup();
  }
});

test('any other tag failure stops the release before main is pushed', async () => {
  const repo = await releaseRepo();
  try {
    const published = execFileSync('git', ['--git-dir', repo.origin, 'rev-parse', 'main'], { encoding: 'utf8' }).trim();
    const gh = await fakeGh(repo, { 'vanilla-v8.9.0': 'gh: Resource not accessible by integration (HTTP 403)' });
    const { status, stdout, stderr } = repo.release(gh.env, ['minor']);
    assert.equal(status, 1);
    assert.match(stderr, /Resource not accessible by integration \(HTTP 403\)/);
    assert.doesNotMatch(stdout, /Pushed commit to origin/);
    const sha = repo.git('rev-parse', 'HEAD');
    assert.deepEqual(await gh.calls(), tagCalls('8.9.0', sha, ['core', 'engine', 'vanilla']));
    const origin = (...args) => execFileSync('git', ['--git-dir', repo.origin, ...args], { encoding: 'utf8' }).trim();
    assert.equal(origin('rev-parse', 'main'), published);
    assert.equal(origin('rev-parse', 'release-staging'), sha);
  } finally {
    await repo.cleanup();
  }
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
