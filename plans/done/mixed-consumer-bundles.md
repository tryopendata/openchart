# Plan: mixed-consumer bundle check and Vanilla build roots

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Status: done, merged to main 2026-12-23 and released in 10.0.0-rc.4. Started: 2026-12-23. Timebox: none. Landing branch: deliver/mixed-bundles.
Gate: `bun run lint && bun run build && bun run typecheck && bun run test && bun run test:static && bun run test:scripts && bun run check:generated && bun run check:boundaries && bun run check:library-bundle && bun run check:tree-shaking && bun run check:mixed-consumer` plus the Playwright invariant and a11y projects and the site gate. Filtered tests: `node --test scripts/__tests__/mixed-consumer.test.mjs`. Typecheck: `bun run typecheck`.
Runner: `bun run remote "<command>"` for full suites and browser runs; checks that need git stay local.
Worktree setup: `bun install --frozen-lockfile && bun run build`.

Adopted from an application's embed-performance plan, reviewed there on 2026-12-20. Base: `aabf70d8` (the source plan was measured at `74fb11aa`, so every baseline is measured again).

## Spec

An application that loads several visualization families on demand pays for more than the family it draws, because functions two branches share land in shared chunks. The existing budgets bundle one import at a time and can't see it. Add a check that builds such an application from the packed release, runs it in Chromium and holds each family's initial JavaScript under a limit. Correct the bundle guide. Then decide, on measurements, whether Vanilla should build its chart, table and map mounts as extra private roots.

In scope: the packed Vite consumer, its graph checks in `test:scripts` and its browser run in CI, `docs/bundle-size.md`, the codebase and test maps, and the packaging experiment with its decision.

Out of scope: new public subpaths, extra Engine roots (measured, they added bytes), unbundled modules, named family validators, per-mark bundles, and changes to `check-tree-shaking.mjs` or `check-library-bundle.mjs`. A release is separate and needs its own approval.

Assumptions:
- The fixture keeps an exact Vite version in its own manifest and lockfile, installed into the temporary consumer. As a workspace it moved the root's Vitest to a different Vite. The install needs the network or a warm Bun cache.
- The browser run goes in CI's Playwright job, which has Chromium. The release workflow runs the graph checks through `test:scripts`.
- Family validators (section 3 of the source plan) stay deferred: they need a separate API review.

Error model: the check exits 1 and prints one line per problem, naming the app, the family, the observed total and the limit. A build, pack or browser failure is an error, never a skipped row. The fixture itself keeps its fallback and records the cause when a document is refused or a module fails to load.

## Contracts (scaffold commit)

    scripts/verification/consumers/
      mixed.mjs                 CLI: install, build, browse, report; wiring only
      mixed/install.mjs         packs the release and installs it with the app and its Vite
      mixed/build.mjs           lists the apps and builds one with the fixture's Vite
      mixed/graph.mjs           static closures, sizes and emitted sources of a build; pure
      mixed/limits.mjs          size limits and required or forbidden sources; pure
      mixed/inspect.mjs         builds an app and lists its graph problems
      mixed/documents.mjs       the saved documents the apps draw, repair or refuse
      mixed/report.mjs          formats the size ledger; pure
      mixed/browser.mjs         serves a build and records transfers and drawings
      mixed/visit.mjs           opens every app in Chromium and lists what went wrong
      fixtures/mixed-app/       the consumer: reader, adapters and pages

## Phases

### Phase 1: Check a mixed consumer and correct the guide (MVP)

Tag: mixed-consumer-bundles-phase-1
Demo: `bun run build && bun run check:mixed-consumer` prints the ledger and passes.
Test cases:
- Initial closures follow static imports and count a shared file once; the mixed union counts it once across families.
- Each family's closure holds its own compiler and mount, and none holds another family's adapter, the player (unless the document has a sequence) or export code.
- The plain variant has no player or description chunk. Leaving out migrations removes the migration source.
- A deliberate eager import, a chunk missing from the build, a closure over its limit and lost sequence code each fail with their own message.
- In Chromium: every family draws the same markup as a page with that one factory; requested files and bytes equal the static closure; the mixed page transfers the union once; exports load their chunk only on use; an invalid document reports the engine's full error list; a missing chunk leaves the fallback and fails the check.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | scripts/verification/consumers/, docs/bundle-size.md, docs/codebase-map.md, docs/test-map.md, .github/workflows/ci.yml, package.json | contracts | scripts/__tests__/mixed-consumer.test.mjs | opus | merged | deliver/mixed-bundles | check passes on the built packages and each fault fails |

Run inline.

### Phase 2: Decide on private Vanilla roots

Tag: mixed-consumer-bundles-phase-2
Depends on: phase 1
Demo: control and candidate rows side by side, from one commit.

Decision rule, against the same graph without the change: at least 20% less cold table JS and 10% less map JS in the application's shipping graph, no chart regression, at most 3% growth in all emitted JS and 2% in mixed transfers, mixed JS under 500 KB, and no path slower than the larger of 5% or 100 ms over five cold and warm runs (100 ms RTT and 1.6 Mbps, and desktop).

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | S | packages/vanilla/tsup.config.ts, scripts/verification/consumers/mixed/limits.mjs, docs/bundle-size.md | contracts | scripts/__tests__/mixed-consumer.test.mjs, scripts/__tests__/packed-consumers.test.mjs | opus | merged | deliver/mixed-bundles | shipped or held, with the numbers in the Log |

Run inline.

## Log

- Plan critique skipped: the source plan's review of 2026-12-20 was a completed devil's-advocate pass.
- The fixture is not a workspace. As one, it moved the root's Vitest from Vite 8.3.8 to 8.4.4.
- Phase 2 shipped the three private roots. Control and candidate are both built from this branch's sources. Sizes are gzip bytes.

  An application's real embed graph:

  | Load | Control | Candidate | Change | Requests |
  | --- | --- | --- | --- | --- |
  | Chart | 484,884 | 459,186 | -5.3% | 3 to 6 |
  | Table | 507,174 | 381,831 | -24.7% | 4 to 4 |
  | Map | 484,798 | 425,612 | -12.2% | 3 to 8 |
  | One of each | 509,082 | 502,685 | -1.3% | 6 to 10 |
  | All emitted JS | 528,696 | 534,804 | +1.2% | |

- Mixed JS missed the 500 KB cap by 2,685 bytes. The same graph was 474,410 bytes on 10.0.0-rc.2 and 491,674 on rc.3, and the control is already over, so growth elsewhere in OpenChart caused it. The maintainer decided to ship, reading the cap as no worse than the build it replaces.
- Timing, medians of five cold and five warm runs at 100 ms RTT and 1.6 Mbps, and on desktop: slow cold table 4,623 to 4,001 ms, line -123 ms, bar -138 ms, map -278 ms. The mixed page drew 88 ms later and was stable 164 ms sooner. Everything else moved by 32 ms or less. No path broke the 5% or 100 ms rule. Screenshots matched.
- Timing ran on a pack that also emitted declarations for the private roots. The shipped config leaves those out; its JavaScript gives the same sizes in the application's embed.
- Against the control pack, the export map, CSS, worker and declaration names are the same. `export-gif.d.ts` differs only in import order.
- Phase 1 review: six findings, all fixed. Final review: five findings. Four fixed. The map's static GIF encoder is a runtime change outside this scope, so the check names it as the one exception and forbids it for every other family.
- Playwright 1.59.1 has no Chromium build for the Ubuntu 26.04 runner. `PLAYWRIGHT_HOST_PLATFORM_OVERRIDE=ubuntu24.04-x64` installs and runs the 24.04 one.

## Follow-ups

- A map carries the frame-by-frame GIF encoder before it draws (`playback/export-gif.ts`, `gif-frame-encoder.ts`, `gif-encode.ts`, about 5.5 kB minified). `map-playback-host.ts` imports it statically, and did before this branch. Its export clones the live SVG at once, so loading it on use has to capture the SVG first and needs its own tests.
- An application that budgets its own chunks by name has to update those budgets when it takes this release, because the split renames and adds chunks.
