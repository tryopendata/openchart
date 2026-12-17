# Breaking changes and migration

**Recommended v10 contract.** Preserve authored intent and provide a documented recipe for v9 styling. Exact historical output requires archived exports or a pinned v9 renderer with its fonts. Maintaining a second layout engine would double the fitting and verification work. No silent rewrites during compilation.

## Breaking changes and upgrade paths

| Change | Benefit | Upgrade and release condition |
| --- | --- | --- |
| Change ordinary defaults across every visualization | One reading hierarchy, measured label system and accessible palette in browser and export | Publish a v9-to-v10 table of final values, fit decisions and example diffs. Test omitted, partial and explicit configs. Hold promotion until the full review set passes. |
| Make public CSS variables inherited author inputs, with private effective output | A publisher's page styles reach measurement, canvas and exports. Removing overrides restores the cascade. | Existing scoped input names stay valid. Audit styles reading default `var(--oc-*)` values outside the library or inspecting inline stamps. Supply explicit fallbacks for external CSS. Move internal descendant overrides to the host. Document how to read resolved values where a public layout exists. Ship a mapping for each changed variable. |
| Move implementation-only exports off the core and engine roots | Separates supported consumer APIs from sibling renderer dependencies. | Audit all direct imports and re-exports using the reviewed symbol map. Move to supported public replacements. No publisher should depend on the new internal subpaths. |
| Reject unknown configuration keys, invalid types and unsupported enum values across every visualization | Makes configuration mistakes visible before rendering. | Run the migration report on copies of stored specs and sequence companions. Review paths and repair invalid inputs. Open data fields stay intact. Option and CSS fallbacks retain their own behavior. |
| Separate domain stroke from tick text in SVG | Aligns SVG with the existing CSS and export contract. Muted rules no longer dictate text contrast. | `--oc-axis` maps to `colors.hairline` for the rule. `--oc-text-muted` maps to `colors.axis` for labels. Where callers intentionally styled both via `colors.axis`, set both typed fields. Test different rule and label colors in live and detached views. |
| Diagnose unresolved external CSS in standalone export | Prevents shipping a detached figure with missing paint. | Keep CSS references valid in specs. For static output supply a concrete paint or supported fallback for external variables. Document the path-specific export error, test `var(--oc-text)` still works from the resolved scope, and cover `var(--ink)` with and without a concrete fallback. |
| Add required `refreshTheme` and complete `setTheme` on instance interfaces | A theme change no longer resets graph position, focus or selection. Publishers can explicitly refresh styles without remounting. | Consumers creating structural mocks or implementing instance interfaces must supply the new methods or narrow their types to the methods used. Test real handles in all adapters and remove any reliance on a theme change recreating the instance. |
| Unify Vue highlight removal with React and Svelte | A missing prop consistently relinquishes control. | Pass `null` to clear. Removing a controlled value alone keeps the current highlight until the next spec update or user action. The next spec supplies its own highlight. |
| Respond immediately to system mode changes for `darkMode: 'auto'` | A figure stays synchronized with the publication between resizes. | Use `'off'` or `'force'` for a fixed mode. The default for omitted mode remains unchanged. Test automatic updates with publisher CSS. |
| Report invalid export requests consistently | Prevents an empty string masquerading as an image or promise. | Bar list, tile map and geo map callers checking for an empty string should wrap the export call itself in `try/catch` and handle `ExportRequestError.code` values `NOT_READY` or `UNKNOWN_FORMAT`. Chart and Sankey use the same error codes. Preserve existing handling of encoder errors. |
| Retire the deprecated `clarity` export | Removes an obsolete preset name that now carries only three color overrides. Removal was announced for v10 in `packages/core/src/theme/presets.ts`. | Replace imports with the explicit partial below, or omit them when accepting new defaults. Remove the export from core barrels and re-exports, update tests, examples and generated references. Stored expanded theme objects stay valid. |
| Restrict graph `animation.enter.stagger` to boolean | Stops accepting delay and order controls that graphs ignore. `packages/engine/src/graphs/animation.ts` currently tests only `phase.stagger !== false`. | Convert accepted graph object forms to `true`. Preserve `false`, `true` and omitted values. Ship a repair and a precise diagnostic together. Defer this removal if the repair or schema cannot ship. |

The `clarity` and graph stagger removals are recommendations based on existing deprecations. They can land independently of the new defaults. The CSS, export and instance changes are part of the proposed runtime architecture. Existing one-argument updates remain valid. Implementers of custom handles should forward the new optional `appearance` field for combined updates.

### Public imports

Publish a complete old-to-new symbol map generated from the [audited manifest](public-contracts.md#0a-define-the-supported-public-api). Include affected framework re-exports, types, namespace imports and direct imports. Test each replacement against the packed candidate and keep working examples in the upgrade guide. Preserve supported subpaths and keep existing names with downstream users until the replacement is proven. Internal entry points are version-locked library plumbing.

### Replacement for the v9 clarity import

```ts
const clarityColors = {
  colors: {
    background: { light: '#ffffff', dark: '#09090b' },
    axis: { light: '#52525b', dark: '#a1a1aa' },
  },
  chrome: {
    eyebrow: { color: { light: '#0f766e', dark: '#5eead4' } },
  },
} satisfies ThemeConfig
```

Use `mergeThemeConfig(clarityColors, overrides)` to keep the authored leaf order. Check the replacement against the frozen v9 preset object in both modes.

### Stored specs and migration code

Ship `migrateSpecV9` beside `packages/engine/src/migration/v8.ts` with strict validation, even if graph stagger stays. Follow the `migrateSpecV8` copy-and-report pattern and include unresolved issues. Use the appropriate authored schema for the spec or companion. Keep application envelopes outside the walker.

1. Preflight saved inputs without editing them. Report unknown keys, bad enum values and wrong types with their original JSON Pointers and suggested fixes. For example, flag `/chrome/subtitel` and suggest `subtitle`. Keep the supplied value until the author chooses the correction.
2. Preserve unknown fields in the returned copy by default and label it unresolved. Offer explicit removal only for confirmed unknown configuration keys in a resolved closed object. Record the exact pointer and original value for restoration. Never strip arbitrary data, metadata dictionaries or geography payloads. If a union branch is ambiguous, report the discriminator first.
3. Revalidate the resulting copy. Report success only when the destination validator accepts it. Test repeat execution, caller immutability, restoration and equivalence to a corrected reference render. Keep the original stored document for rollback.

If graph stagger removal ships, scope that repair to recognized graph specs. For a non-null, non-array object at `/animation/enter/stagger`, replace the ignored object with `true` and report discarded fields. Never rewrite data rows, strings, non-graph animation objects, unrelated arrays or arbitrary document envelopes. Leave other malformed inputs for validation. Verify immutability, idempotence, empty objects, nested unrelated keys and both graph dimensions.

For that optional removal, narrow `GraphEnterPhaseConfig` in `packages/core/src/types/spec.ts`, change `validateGraphAnimation` in `packages/engine/src/compiler/validation/common-fields.ts` and regenerate the public schema and LLM references. Reject retired input with path, code, message and a suggested boolean or migration. Check public compile, rejected live update and both graph renderer paths. Keep object stagger on chart families that implement it. Verify schema output against representative positive and negative fixtures, including code paths that bypass generated schema validation.

Preserve `migrateSpecV8` and `legacyEditorial`. Run the v8 repair before the v9 repair for older documents. Audit the v8 helper's reads of live defaults, keep historical repair semantics stable and test both v8 styling modes against saved fixtures. Record any layout differences for migrated documents. Follow [the existing migration guide](../../../docs/migrating-v9.md) for packaging, import examples and upgrade order.

## Compatibility without a second design system

- Publish tested v9 defaults in `docs/migrating-v10.md` as low-priority publisher CSS and equivalent mode-specific `hostTheme` inputs for headless use. Derive the changed roles from the frozen v9 light/dark values. Include stacks, sizes, weights, gaps, palettes, label metrics and radius where expressible. Put existing publisher rules above the recipe in cascade priority. Keep the recipe below all authored themes. List nonrecoverable placement, text metrics and fitting differences.
- Avoid merging a complete legacy preset into authored themes. A recipe's explicit `categoricalFill` would suppress a caller's categorical-to-fill fallback, and `chrome.title.fontSize` would mask an authored `fonts.sizes.title`. Require a test where the recipe specifies fill `#555555` and title 26, then `{ colors: ['#123456'], fonts: { sizes: { title: 30 } } }` yields both stroke and fill `#123456` and title 30. Check CSS, headless and removal cases.
- Compare `essay`, `wire`, `broadsheet`, `terminal` and `legacyEditorial` against v9. Pin changed inherited leaves that define each preset's identity. Keep remaining defaults open to publisher styles. Review partial preset plus spec, provider and mount combinations, including explicit `rule: null`.
- Keep JSON and TypeScript themes, existing shorthand, public variable names, providers, explicit ranges and existing mount options. A CSS-only API would remove portable themes and complicate static output. Changing palette semantics, chart selection, default sorting, localization, annotation content or scale policy has no demonstrated dependency on this redesign. Defer those changes.
- Upgrade all installed OpenChart packages together. Back up stored documents, dry-run repairs on copies, review diagnostics and run application type checks. Compare published embeds at their actual sizes, in dark mode and detached exports before saving migrated documents. The release guide must distinguish changed files from inputs that need no edits.
