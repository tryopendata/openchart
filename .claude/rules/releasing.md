---
paths:
  - "scripts/release.mjs"
  - "CHANGELOG.md"
  - "packages/*/package.json"
  - ".github/workflows/release.yml"
---

# Releasing

Releases are cut manually using `scripts/release.mjs`. All 6 packages are always released together at the same version.

## How to release

```bash
node scripts/release.mjs patch    # 6.13.1 -> 6.13.2
node scripts/release.mjs minor    # 6.13.1 -> 6.14.0
node scripts/release.mjs major    # 6.13.1 -> 7.0.0
node scripts/release.mjs 6.15.0   # explicit version
```

The script:
1. Bumps `version` in all 6 `packages/*/package.json` files
2. Copies the reviewed version entry from the root `CHANGELOG.md` into each package changelog; falls back to conventional commits when no reviewed entry exists
3. Commits as `release: openchart vX.Y.Z`
4. Creates per-package git tags via GitHub API (`core-vX.Y.Z`, `engine-vX.Y.Z`, etc.) so they get verified signatures
5. Pushes the commit to origin

Before it starts, the script refuses to run if tracked files are modified, if
you're not on `main`, or if `main` is behind `origin/main`. Untracked files are
ignored, since the release commit stages only the files it writes.

The `core-vX.Y.Z` tag triggers the Release workflow, which checks out that tag,
builds, tests, publishes to npm, and creates a GitHub release. Because it runs
from the tag, a commit pushed to `main` after the release commit can't skip the
publish.

## Prerelease versions

Any version containing a `-` (e.g. `8.1.0-rc.1`) publishes under the npm `next`
dist-tag instead of `latest`, so a bare `npm install` never picks up a release
candidate. From a prerelease, `patch`/`minor`/`major` refuse to guess the
next version; pass it explicitly (`node scripts/release.mjs 10.0.0-rc.2` or
`10.0.0`). Install prereleases explicitly:

```bash
npm install @opendata-ai/openchart-react@next
```

## Dry run

Add `--dry-run` to preview the release without touching anything:

```bash
node scripts/release.mjs minor --dry-run
```

It prints the version bump and the generated changelog entry, then stops. No
files are written, no commit is created, nothing is tagged or pushed. Your
working tree is unchanged.

## What NOT to do

- Don't edit `package.json` versions by hand
- Don't create release tags manually
- Don't push a `core-v*` tag yourself: it publishes whatever commit it points at

## CI on release commits

CI and deploy-examples skip on release commits (prefix `release:`). The Release workflow handles build/typecheck/test verification before publishing.

Before releasing, write the target version section in the root changelog and review it in the release-preparation PR. Run `bun run test:scripts` to verify dry-run behavior and changelog selection.

## Choosing bump type

- `patch` for bug fixes only
- `minor` for new features (backwards compatible)
- `major` for breaking changes
