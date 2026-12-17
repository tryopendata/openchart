# OpenChart 10 technical plan

**Recommendation.** Build the new publication design across all six packages in one major release. Freeze the v9 comparison, prove both public contract changes, then consolidate theme resolution. Prove the shared design in real renderers before changing every family. Publishers can style an entire section of a page through CSS. Valid JSON and TypeScript themes remain supported.

**Decision boundary.** The public API restructuring and strict runtime spec validation are approved for the v10 plan, conditional on separate whole-library regression checks. Prove them under the existing visual defaults before changing the design. The exact export moves and migration cases need evidence from the consumer audit. This plan covers library behavior, adapters, documentation, examples and migration. It leaves data, narrative, sorting, formatting policy, chart selection and editorial emphasis to the author.

- [Product and UX contract](product-design.md) defines the visual decisions and family exceptions.
- [Public API and strict spec validation](public-contracts.md) defines the two refactors, migration safeguards and whole-library test gates.
- [Theme resolution and runtime](theming.md) defines the API, precedence, ownership and lifecycle.
- [Breaking changes and migration](migration.md) specifies the compatibility promise and rejected changes.
- [Architectural debt](architecture-debt.md) assigns targeted improvements and their acceptance tests to the delivery slices.
- [Verification and rollout](verification.md) includes the frozen v9 comparison, test matrix and release criteria.

## Technical review disposition

The independent `ce:devils-advocate` review found a viable architecture and identified three issues to resolve before implementation. The corrected replay now distinguishes the engine's boolean mode from the static API's string mode. The role mapping preserves the separate axis rule and tick text colors. The proposal specifies how to handle CSS expressions already present in authored specs.

The review also identified three release risks. The revised plan specifies a combined spec and appearance update, places compatibility defaults below authored themes and adds renderer checks for numeric typography, material opacity and export overrides. These are implementation requirements. The subsequent architecture review added [targeted checks and performance experiments](architecture-debt.md). The v10 behavior still needs implementation and verification. Final design approval depends on matched live renders, and the proposed public API changes remain subject to migration tests.

## Why the change spans the system

In 9.18.1, a theme value may be measured by the engine, emitted as a CSS default on a library root, stamped onto the mount or read independently by an export. A publisher can change the appearance of some text while leaving reserved space or a canvas mark untouched. Increasing the font size for bar values risks collisions if the fitter and painter use different inputs. A more saturated fill can work in a bar and lose contrast at scatter opacity.

Make every renderer consume the same effective roles. Keep the fitting decisions local to the family. A right-aligned value column helps rankings. It has no place in the common frame shared with maps.

```mermaid
flowchart TD
  CSS[Scoped publisher CSS] --> V[Vanilla samples and normalizes]
  V --> H[Optional host defaults]
  S[Portable spec and layer themes] --> E[Engine selects theme scopes]
  T[Provider and explicit options] --> E
  H --> E
  E --> C[Core resolves each scope and mode]
  C --> L[Engine measures and lays out]
  L --> B[Vanilla SVG, HTML, canvas and graph renderers]
  L --> X[Supported static renderers]
  B --> D[Detached browser exports]
```

Arrows show data flow. Imports still run from each adapter to vanilla, vanilla to engine and engine to core, with direct imports from lower packages where already allowed. Core owns values and derivation. The engine owns chart semantics and geometry. Vanilla owns browser effects. React, Vue and Svelte deliver configuration and lifecycle events. No new package, DOM dependency in core or engine, external font request, global theme store or mandatory CSS framework.

## Delivery sequence

Work on a v10 integration branch. Keep the published v9 line stable. Each slice includes tests, documentation for its contract and generated outputs it affects. Keep prototypes and theme comparisons in fixtures until the default promotion. Avoid a public design-version switch.

| Slice | Depends on | Work and exit condition |
| --- | --- | --- |
| 0. Freeze the comparison | v9.18.1 | Replay the [frozen inputs](../../../scripts/verification/inputs.json). Capture matching live cases, package sizes and timings, including dense endpoint labels and a twelve-figure publisher page. Inventory public CSS names, typed fields, style consumers, defaults and export routes, including unthemed constants. Record existing failures separately. Freeze public exports and the schema versus runtime validation corpus. |
| 0A. Separate the public API | 0 | Fix the known headless declaration failures in a separate preliminary change. Introduce explicit internal entry points in core and engine. Move sibling imports and remove only audited public aliases. Require the [API gate](public-contracts.md#0a-define-the-supported-public-api), migration examples and the full regression matrix against packed consumers. |
| 0B. Enforce the authored grammar | 0A | Generate strict runtime checks for all spec kinds and sequences. Ship the migration report and opt-in repairs. Require the [validation gate](public-contracts.md#0b-enforce-the-spec-grammar-at-runtime), a valid retry after failed updates and the full regression matrix with v9 styles. |
| 1. Resolve once | 0B | In `packages/core/src/{theme,types,styles,colors}` and `scripts/generate-css-tokens.mjs`, implement the registry and provenance rules using v9 values. Validate each source before merging and expose path-specific diagnostics. Wire the engine's compile paths and explicit headless defaults. Extend the headless type tests to host defaults and separate token documentation from runtime data. Require equivalent output on v9 inputs with no new overrides. Account for intentional differences individually. Isolate endpoint row reuse in a separate commit with output and timing comparisons. |
| 2. Prove the browser boundary | 1 | In `packages/vanilla/src`, run a vertical slice through chart SVG, scatter canvas, a table, tooltip and detached export. Scope the pilot to development builds. Switch the corresponding CSS consumers and generated root defaults together. Keep the previous generated CSS available to unmigrated families until slice 3. Prove scoped inheritance, mode changes, invalid input, remeasurement, removal and isolation. Prove the shared host notifications and live OS preference handling before expanding. Block further rollout if the browser reads its own output. |
| 3. Complete runtime coverage | 2 | Move all remaining consumers, including both graph renderers, sequences and static paths, to the common contract. Add in-place theme updates to the four remaining mount families. Share the update decision across adapters and the settled export path across five SVG mounts. Update all three framework adapters, public types, subpath exports and examples together. Require state preservation, current hook layouts after vanilla reflows, teardown, package budgets and equivalent-input tests. |
| 4. Choose the reference design | 1 for exploration, 3 for approval | Try the [candidate roles](product-design.md) using real library output. Compare v9, shared roles alone and roles with local fitting. Record chosen values, palette, font availability, compact behavior and rejected variants. Design review approves a set across families. Keep the current value for any failed candidate and rerun the combined set. |
| 5. Fit each family | 4 | Implement shared chrome and measurement first, then comparison charts, Cartesian and compound charts, tables and matrices, maps, networks and time-based views. Each slice must cover light, dark, compact and authored cases plus its [family checks](product-design.md). Remove superseded constants and CSS paths. |
| 6. Migrate and promote | 3–5 | Review the public export diff and schema parity results. Recheck both refactors against the final package set. Land remaining approved deprecation removals separately with migration fixtures. Switch the default in core, regenerate outputs, reconcile presets, site theme, docs and snapshots. Re-run the complete [release matrix](verification.md) using packaged entry points. Publish the migration guide and reviewed changelog with the six-package candidate. |

Slices 0–3 must be testable without approving a new typeface. Explore slice 4 in parallel after slice 1 using fixture overrides and a development build for geometry. A candidate that needs hand-edited SVG or replacement copy fails review. Keep the optional graph cleanup separable if its migration is incomplete.

## What constitutes success

1. An unchanged ordinary spec reads in the same visual hierarchy in a chart, table, map or graph. Supplied settings, facts and interaction state survive the change. Every intended visible difference is attributable to a documented default or fitting rule.
2. Two neighboring publishers can independently rebrand each family, including its measured geometry, without JavaScript theme duplication. Equivalent concrete inputs yield matching geometry and colors wherever the same fonts, measurement and output features are available.
3. Each breaking change has a tested upgrade path. The API inventory accounts for every moved symbol. Runtime checks reject malformed configuration across all families while preserving valid shorthand, open data and unknown column names. The supported static and live views, adapter surfaces, accessibility representations and documentation agree. No silent loss of required labels, keys, marks, provenance or keyboard access.
4. Existing build, dependency, package-size, visual, performance and accessibility checks pass. Owners review the matched renders and migration diffs before promoting the release. A passing screenshot update alone cannot approve a design.
