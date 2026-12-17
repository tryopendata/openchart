---
paths:
  - "**/*.test.*"
  - "**/*.spec.*"
  - "**/tests/**"
  - "**/__tests__/**"
---

# Testing Rules

When writing tests, load the ce:writing-tests skill for general patterns.

## Where tests go

[`docs/test-map.md`](../../docs/test-map.md) maps features to test folders and lists every
folder and the runner that discovers it. Put a new test in the folder that already covers the
feature. `scripts/__tests__/test-layout.test.mjs` (in `bun run test:scripts`) fails when a test
folder is missing from the map, a test matches no runner, a file passes 800 lines, two tests in
one package share a name (unless each is named for a module beside it), or a `*-regressions` or
`*-review` sidecar appears. Split a growing file by behavior under the feature's name as a
prefix, with shared setup in `<feature>.test-support.ts` beside it, and add a case found in
review to the file for the behavior it covers.

## Flaky Tests

When fixing flaky tests, load the ce:writing-tests skill (flaky-test guidance is in its references/flaky-tests.md).

| Symptom | Likely Cause |
|---------|--------------|
| Passes alone, fails in suite | Shared state between tests |
| Random timing failures | Race condition or missing await |
| DOM assertion fails intermittently | Missing waitFor or async render |

## Layout Geometry Tests

Compare computed coordinates with a tolerance that reflects the drawing precision.
The chart and map layout snapshots use six decimal places. For individual coordinates,
use `toBeCloseTo` or `expect.closeTo`. Keep exact checks for labels, row order,
visibility and boundary decisions such as which bin contains a value.

Collision and fitting logic (label rotation, thinning, tick density) is
font-size- and width-dependent. Tests for it must sweep both dimensions:

- Font: `axisTick: 12` AND `axisTick: 14` (the deployed blog theme). The default is 13
  (`packages/core/src/theme/defaults.ts`), between the two, so the sweep brackets it.
- Width: ~330 (blog mobile), ~360 (small phone), ~680 (desktop-ish)

Why: the 7.9.x dropped-label bug passed every default-theme test across three
patch releases; it only reproduced with `theme: { fonts: { sizes: { axisTick: 14 } } }`
at phone widths. The `testing--mobile-regression--one-wide-x-label-large-ticks` story
mirrors that production config.
