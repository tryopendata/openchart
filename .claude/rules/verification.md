# Verification

Always verify:
- Tests pass (`bun run test`)
- Linting passes (`bun run lint`)
- Types check (`bun run typecheck`)
- Build succeeds (`bun run build`)

Before merging a branch to main, also run what CI runs beyond that gate, or main goes red after the merge (it did after the playground and flow-lines merges):
- `bun run check:tree-shaking` (bundle budgets and bare-import residue; a new feature usually needs a budget raised on purpose, and module constants must be literals, not expressions, or they survive a bare import)
- `bun run check:mixed-consumer` (an app from the packed release that loads several families; needs a build and Chromium)
- `bun run check:generated`, `bun run check:boundaries`, `bun run check:library-bundle`, `bun run test:static` and `bun run test:scripts`
- `cd site && make lint && make check && make test && make build` (`make check` type-checks site tests, which `make build` doesn't)

## Where to run it

Run full suites, their builds and browser tests through rr.

```bash
bun run remote --exclusive "bun run build && bun run test"
bun run remote --exclusive "if uname -sm | grep -q 'Linux x86_64'; then export PLAYWRIGHT_HOST_PLATFORM_OVERRIDE=ubuntu24.04-x64; fi; bun run build && bunx playwright install chromium --only-shell && bun run test:browser"
bun run remote "bun run build && cd site && bunx astro build && bunx playwright install chromium && node scripts/e2e.mjs --workers=4"
```

The first two use most of a host's cores or memory, so `--exclusive` waits for an empty host and keeps other runs off it. The site suite, one test file, one package or one spec can share a host, so leave it out there. Test servers take a free port, so runs from different worktrees don't meet.

rr tries `prod` first and syncs the working tree only after it locks a host. Set the timeout to cover the wait and the run. rr installs dependencies, runs the command from the repo root and returns its exit code.

The root's Playwright has no browser build for Ubuntu 26.04, which `prod` runs. Start any other root browser run there, such as `check:mixed-consumer`, with the same override. The site has a newer Playwright and doesn't need it.

`scripts/remote.mjs` runs locally if rr or the hosts in `.rr.yaml` aren't set up. If they're configured but no host answers, report the failure.

These stay on this machine:
- Checks that need git, since the remote copy has no `.git`: `bun run test:scripts` and the API inventory check. Run `bun run build` here first, because they read `dist/` and a remote build doesn't send it back.
- `bun run test:visual`, because the committed baselines are per platform.
- `lint`, `typecheck` and a run of one test file.

`prod` has no `make`, so call the commands behind the site's Makefile targets there. A pipe hides a failing exit code: redirect to a file and print its tail instead.

A `PreToolUse` hook (`.claude/hooks/prefer-rr.mjs`) stops Claude Code and Codex from running a full suite here when rr can take it. Prefix a command with `OPENCHART_LOCAL=1` when it has to run here.
