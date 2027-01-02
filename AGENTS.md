# OpenChart agent notes

Codex should read `.claude/CLAUDE.md` first for the package layout and conventions.
Search `docs/codebase-map.md` (156 KB) by feature or function name instead of reading it whole.
If the map is wrong or missing something you needed, update it in the same change.
See `docs/architecture.md` for the package dependencies, compile pipeline, registry pattern and
theme resolution. `docs/test-map.md` says where each feature's tests live and which runner
discovers them. `CONVENTIONS.md` predates the move to Biome and six packages. Where it
disagrees with `.claude/CLAUDE.md`, the latter wins.

Rules live in `.claude/rules/`. Read the ones that cover your change before editing:
`testing.md` (tests, layout sweeps), `svg-animation.md` (entrances, resize, transitions),
`error-handling.md`, `spec-grammar.md` (spec field names), `visual-regression.md` and
`visual-verification.md` (rendering changes), `verification.md`, `releasing.md` and `frontend/` (adapters).

## Commands

Run from the repo root. `bun install` first in a fresh worktree.

| Command | What it does |
| --- | --- |
| `bun run build` | Build every package in dependency order; adapters and examples need it |
| `bun run dev` | Start the Ladle dev server for examples |
| `bun run test` | Vitest across packages; `bun run test -- <path>` for one file |
| `bun run remote "<command>"` | Run a command on another machine through rr, or here when rr isn't set up; `--exclusive` before the command keeps other runs off the host |
| `bun run lint` | Biome over packages and examples |
| `bun run typecheck` | `tsc --noEmit` across packages and examples (svelte uses svelte-check) |
| `bun run check:generated` | Schema, llms, token and motion CSS outputs match their generators |
| `bun run test:visual` | Playwright screenshot baselines, for rendering changes (see `visual-regression.md`) |
| `bun run test:invariants` | Playwright layout invariants across viewports |
| `bun run test:browser` | Run CI's Chromium accessibility and layout invariant projects with four workers |

For one package, run `bun run typecheck` from its directory and its tests with `bun run remote "bun run build && cd packages/<name> && bun run test"`.

Run full suites and browser tests through rr with `bun run remote "<command>"`. Add `--exclusive` for all of Vitest or `test:browser`. It uses the hosts in `.rr.yaml`, or this machine when rr isn't set up. `.claude/rules/verification.md` says what stays local.

A change is done when test, lint, typecheck and build pass (`.claude/rules/verification.md`), plus the checks CI runs after the build: `bun run check:boundaries`, `check:library-bundle`, `check:tree-shaking` (per-entry size budgets), `check:mixed-consumer` (an app with several families, in Chromium), `check:generated`, `test:static`, `test:scripts` (including the test layout check against `docs/test-map.md`), and the Playwright invariant and a11y projects.

## Invariants

- Packages depend one way: core, then engine, then vanilla, then the react, vue and svelte
  adapters. The engine is headless (spec to layout, no DOM); vanilla is the only package that
  touches the DOM; adapters hold no rendering logic. Nothing enforces this in lint, so review does.
- Every mount type is a sibling. Chart (`mount.ts`), table, graph, sankey, tilemap, barlist, geo
  map and race (`*-mount.ts` in `packages/vanilla/src`) each have their own `update`, `resize`
  and `destroy`. A behavior change to one mount is checked against all of them, and against the
  react, vue and svelte wrappers, which create, update and recreate the vanilla instance.
- `update` compiles the new spec before committing it. A rejected spec keeps the last valid
  view, and export and resize keep working (`packages/vanilla/src/__tests__/lifecycle-contracts.test.ts`).
- A re-render keeps interaction state. Sankey, tilemap, barlist and map capture mark focus before
  `render()` and restore it after (`interactions/mark-navigation.ts`). Table keeps the focused
  cell, search focus, selection and pending query. Graph keeps its camera, interaction manager
  and surviving selection. Chart rebuilds its tooltip and interaction wiring each render but keeps
  the hovered mark (`interactions/mark-hover.ts`) and the series search and you-draw-it controllers.
  It re-arms a waiting entrance. Wiring cleanup never calls `onMarkLeave`.
- Chart holds renders during a drag (`deferred-renders.ts`) and runs them when the drag ends,
  and `update`, `setInteraction` and `replayEntrance` cancel a drag first. Code that changes what
  a chart render does covers the deferred path too.
- Every mount except race owns one `createEntranceLifecycle`, and all of those except graph resize
  through `admitResize()`. Don't hand-roll pending-resize or owed-entrance state (`svg-animation.md`).
- All eight mount families restyle in place with `setTheme({ theme, darkMode })` and resample
  publisher CSS with `refreshTheme()`. Adapters use the shared mount binding.
  When the spec and appearance change together, call `update(spec, { appearance })`.
  Check that focus, tooltip, camera, selection and a waiting entrance survive where applicable.
  A structural option such as the chart renderer can require replacement. Carry a completed entrance
  across replacement with `suppressEntrance` and preserve Race playback state.
  `resolveThemeScope` applies mode defaults, publisher defaults, spec theme and option theme
  in that order, then derives dependent roles.
- Specs are inputs, never outputs: compile and scale code must not write into the spec. Spec types
  are permissive and layout types are fully resolved; don't mix them.
- Invalid specs: `validateSpec` (`packages/engine/src/compiler/validate.ts`) returns errors with
  a path, code, message and suggestion, and the public compile entry points throw them. Internal
  passes assume validated input, so a new spec field or enum gets validation at that boundary.
  Invalid theme options report diagnostics. Unknown option values must fall back to a documented
  default, never throw or render garbage.
- Generated files (schema, llms, token and motion CSS) are never edited by hand; change the
  generator and run it.

## Code Review Rules

- A change to one mount, lifecycle method or adapter is checked against its siblings: every
  other mount type, `update`, `resize`, `destroy`, `setTheme`, `refreshTheme` and structural recreation, deferred drag renders and
  the three framework wrappers.
- State a user can see (focus, tooltip, selection, drag, a waiting entrance, camera) survives
  every re-render path the change touches, with a test per path.
- Wrong spec or option values a user can pass (unknown enum values, wrong types, empty values)
  get a validation error or a documented fallback and a test; none crash.
- Tests assert rendered output or public results, not counts or internal identity, and each new
  test was seen failing. Layout tests follow the sweeps in `.claude/rules/testing.md`.
- Errors are never swallowed and keep their context (`.claude/rules/error-handling.md`).
- Rendering changes were checked visually and, when baselines change, with `test:visual`.
- Public API changes keep the adapters, types, docs and generated schema in step.
