---
paths:
  - "**/*"
---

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

Run full suites, their builds and browser tests through rr:

```bash
bun run remote "bun run build && bun run test"
bun run remote "bun run build && cd site && bunx astro build && node scripts/e2e.mjs"
```

`scripts/remote.mjs` syncs the working tree to a host in `.rr.yaml`, installs dependencies and runs the command from the repo root. Runs queue while a host is busy, and the exit code is the command's own. When rr isn't installed or those hosts aren't set up, it runs the command on this machine. When rr is set up but no host answers, it fails: say so, and don't count it as a pass.

These stay on this machine:
- Checks that need git, since the remote copy has no `.git`: `bun run test:scripts` and the API inventory check. Run `bun run build` here first, because they read `dist/` and a remote build doesn't send it back.
- `bun run test:visual`, because the committed baselines are per platform.
- `lint`, `typecheck` and a run of one test file.

`prod` runs Ubuntu 26.04, which this repo's Playwright has no browser build for. Put `export PLAYWRIGHT_HOST_PLATFORM_OVERRIDE=ubuntu24.04-x64;` in front of `bunx playwright install chromium` and of any browser run there.

`prod` has no `make`, so call the commands behind the site's Makefile targets there. A pipe hides a failing exit code: redirect to a file and print its tail instead.

A `PreToolUse` hook (`.claude/hooks/prefer-rr.mjs`) stops Claude Code and Codex from running a full suite here when rr can take it. Prefix a command with `OPENCHART_LOCAL=1` when it has to run here.
