import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { heavyPart } from '../../.claude/hooks/prefer-rr.mjs';
import { localReason, projectHosts } from '../remote.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const hosts = projectHosts(readFileSync(join(root, '.rr.yaml'), 'utf8'));
const listing = (names) => () => JSON.stringify({ data: { hosts: names.map((name) => ({ name })) } });

/** The environment of a machine without rr: PATH holds only node and sh. */
function withoutRr(t) {
  const bin = mkdtempSync(join(tmpdir(), 'openchart-no-rr-'));
  t.after(() => rmSync(bin, { recursive: true, force: true }));
  symlinkSync(process.execPath, join(bin, 'node'));
  symlinkSync('/bin/sh', join(bin, 'sh'));
  return { PATH: bin, HOME: bin };
}

test('commands go to rr when every project host is set up', () => {
  assert.ok(hosts.length > 0);
  assert.equal(localReason({}, listing([...hosts, 'another'])), null);
});

test('a slow rr is not taken for a missing one', () => {
  assert.equal(
    localReason({}, () => undefined),
    null,
  );
});

for (const { name, env = {}, read, reason } of [
  { name: 'without rr', read: () => null, reason: /not installed/ },
  { name: 'when rr knows only other hosts', read: listing(['laptop']), reason: /no host named/ },
  { name: 'when rr prints something else', read: () => 'hosts: none', reason: /cannot read/ },
  { name: 'in CI', env: { CI: 'true' }, read: listing(hosts), reason: /CI/ },
  { name: 'on request', env: { OPENCHART_LOCAL: '1' }, read: listing(hosts), reason: /LOCAL=1/ },
]) {
  test(`commands run on this machine ${name}`, () => {
    assert.match(localReason(env, read), reason);
  });
}

test('without rr the command runs here and keeps its exit code', (t) => {
  const run = spawnSync(process.execPath, ['scripts/remote.mjs', 'echo ran; exit 3'], {
    cwd: root,
    env: withoutRr(t),
    encoding: 'utf8',
  });
  assert.equal(run.stdout, 'ran\n');
  assert.match(run.stderr, /Running on this machine: rr is not installed/);
  assert.equal(run.status, 3);
});

for (const { args, sent } of [
  { args: ['bun run test -- a.test.ts'], sent: 'run|bun run test -- a.test.ts|' },
  { args: ['--exclusive', 'bun run test'], sent: 'run|--exclusive|bun run test|' },
]) {
  test(`rr gets ${sent}`, (t) => {
    const env = withoutRr(t);
    const rr = `#!/bin/sh\n[ "$1" = host ] && echo '${listing(hosts)()}' || printf '%s|' "$@"\n`;
    writeFileSync(join(env.PATH, 'rr'), rr, { mode: 0o755 });
    const run = spawnSync(process.execPath, ['scripts/remote.mjs', ...args], {
      cwd: root,
      env,
      encoding: 'utf8',
    });
    assert.equal(run.stdout, sent, run.stderr);
  });
}

test('without rr the hook allows a full suite', (t) => {
  const run = spawnSync(process.execPath, ['.claude/hooks/prefer-rr.mjs'], {
    cwd: root,
    env: withoutRr(t),
    input: JSON.stringify({ tool_input: { command: 'bun run test' } }),
    encoding: 'utf8',
  });
  assert.equal(run.status, 0, run.stderr);
});

for (const command of [
  'bun run test',
  'bun run test 2>&1 | tail -20',
  'bun run build && bun run test > out.log 2>&1',
  'cd packages/engine && bun run test',
  'bunx vitest run',
  'bun run test -- --reporter dot',
  'bun run remote "bun run build" && bun run test',
  'OPENCHART_LOCAL=1 bun run build && bun run test',
  '(cd site && make e2e)',
  "cat <<'END-DOC'\nnotes\nEND-DOC\nbun run test",
  'bun run test:static',
  'bun run test:invariants',
  'bun run test:browser',
  'bunx playwright test --project=invariants',
  'cd site && make e2e',
  'PORT_E2E=4390 node scripts/e2e.mjs landing.spec.ts',
]) {
  test(`the hook sends to rr: ${command}`, () => assert.notEqual(heavyPart(command), null));
}

for (const command of [
  'bun run remote "bun run build && bun run test"',
  'bun run remote --exclusive "bun run build && bun run test"',
  'rr run "bun run test"',
  'OPENCHART_LOCAL=1 bun run test',
  'bun run test packages/engine/src/compile',
  'bunx vitest run src/facets.test.ts',
  'bun run test:scripts',
  'bun run test:visual',
  'bun run typecheck && bun run lint',
  'git commit -m "Speed up bun run test"',
  "printf '%s' 'Example; bun run test; done'",
  "cat > notes.md <<'EOF'\nbun run test\nEOF",
  "cat <<'END-DOC'\nbun run test\nEND-DOC",
  'bun run test -- --reporter dot packages/engine/src/compile',
  'bun run test:browser e2e/a11y/keyboard-exit.spec.ts',
  'bunx playwright test --project=a11y e2e/a11y/keyboard-exit.spec.ts:12',
]) {
  test(`the hook allows here: ${command}`, () => assert.equal(heavyPart(command), null));
}
