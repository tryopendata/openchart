---
title: "Migrating to v10"
description: "Check saved charts, review repairs and replace retired imports when upgrading from 9.x."
section: upgrading
order: 0
---

# Migrating to OpenChart v10

v10 changes the default design, reads publisher CSS as theme input, rejects configuration mistakes before rendering and refuses unusable exports with typed errors. Charts that set their own theme values keep them. This guide compares the main design defaults, explains how page CSS and themes combine, and gives a low-priority recipe that restores the v9 typography and series colors.

v10 also removes 25 renderer helpers from the public package roots. These include 20 layout metrics from `@opendata-ai/openchart-core` and five geometry functions from `@opendata-ai/openchart-engine`. They were tuning values and transition internals that OpenChart's own renderers share, so they move to version-locked internal entries. None of them has a drop-in public replacement. This guide shows the supported way to get the result each one was used for, and includes a read-only audit for direct imports and other uses to review. Upgrade the OpenChart packages your project uses together.

If you are still on v8, work through [the v9 migration guide](migrating-v9.md) first.

## Review charts that still validate

These changes follow rc.2. A successful validation checks the authored input. It cannot tell whether a saved chart still answers your question. Keep the old version and lockfile, [repair saved callout offsets](#annotations) before running `migrateSpecV9` on a copy, and retain its repair log. Render both versions at the same widths, with the same rows and theme. Compare the values in tooltips, accessible descriptions and exports as well as the image. Save the reviewed copy only after you have checked the following.

- **Measures.** A bar with `x.aggregate: "sum"` and a region on y draws one total per region. In [recipe 10](agent-patterns.md#10-aggregation), West is 80,000 from 42,000 and 38,000. Remove the aggregate only if you meant to draw the individual records. Use categorical color for visible series. To retain extra fields in a summary, declare an aggregate transform with named outputs and an intentional `groupby`. Do not rely on an observation ID or a tooltip to split a total.
- **Stacks.** Positive and negative bar totals now extend from zero in opposite directions. Use `stack: null` for signed groups if your previous chart used `"normalize"` or `"center"`. For a stacked histogram, verify the axis includes each complete stack.
- **Row identity.** When switching to a histogram or density curve, remove any inherited `encoding.key` that identifies a source row. A bin can contain many rows, and a density sample represents a position on a fitted curve. The compiler reports `/encoding/key/field` if a key disappears during aggregation. Keep the original IDs in your source data.
- **Order and derived columns.** Authored transforms run in order, then encoding bins and time units, then inline grouping. If your transform needs a bin edge, declare a bin transform first. Calculate fields that read wide columns such as sales before a fold replaces those columns. When combining a recipe with your own transforms, keep only the fold you intend to run. Sorting by another channel uses its reducer on the transformed observations before series splits. A filtered-out category disappears unless the scale has an explicit domain. Verify both wide and narrow views when a breakpoint changes a field or scale.
- **Inspecting sorted charts.** A derived sort such as `x.sort: "-y"` no longer writes the ordered categories into `compile(spec).spec.encoding.x.scale.domain`. Read `compileChart(spec, options).axes.x?.ticks.map(tick => tick.label)` for the labels shown in the rendered order. In a chart with A = 1 and B = 6, that order is B, A. An explicit scale domain stays in the authored spec.
- **Layers.** Use `compileChart` for the entire figure. The inspection API `compile` warns and returns the first normalized leaf. Check that shared categories and dates align. Resolve conflicting domains and sort directions. Independent y axes, or independent x axes, require exactly two leaves. In a layer with `facet`, `row` or `column`, every layer now draws in each panel, all layers need the same facet definition, and `resolve.scale` controls sharing between panels.
- **Marks and keys.** Use `mark: {type: "range", style: "bar"}` for an interval between two quantitative endpoints on a category. Check both endpoints. A channel's `legend: null` hides only its own key. Set `legend.show: false` to hide every key. Inspect bars with translucent fills because color alpha, fill opacity and overall opacity now multiply.
- **Shared keys.** Quantitative color and size now use values across layers. Check any explicit color domain against your data. Give a size range two nonnegative pixel values, such as `[3, 20]`, or omit it. Facets with independent color or size no longer display a single key for that channel.
- **Regression.** For an ordinary scatter plot whose fitted line you want to retain, use `mark: {type: "point", trendline: true}` or add `trendline: true` to its mark object. Check layers, facets and sequence steps individually. Leave categorical points, time charts and explicit opt-outs alone. The fit is over rendered points in screen coordinates.
- **Input errors.** Check each window offset for a nonnegative safe integer. Signed frame bounds remain valid. A reference line needs exactly one x or y coordinate, including zero. Use `mark.fill` or `mark.stroke` for constant paint, structured filter predicates and `legend.position` for placement.

### Read the authored input after validation

Replace `result.normalized` with `result.spec` after checking `result.valid`. A family guard on an arbitrary object checks its discriminator only. Validate external data before accessing a family’s fields. A valid chart can still wrap its rows and a child can inherit an encoding. Use `ChartInput`, `LayerInput` or `VizInput` for authored documents. Keep `ChartSpec`, `LayerSpec` and `VizSpec` for canonical inputs. Attach the host's rows to a data-stripped `StoredVizSpec` before validation.

```ts
import { isChartSpec, isLayerSpec } from '@opendata-ai/openchart-core';
import { compileChart, validateSpec } from '@opendata-ai/openchart-engine';

export function inspectChart(input: unknown) {
  const result = validateSpec(input);
  if (!result.valid) return result.errors;
  const { spec } = result;
  if (isChartSpec(spec)) {
    const rows = Array.isArray(spec.data) ? spec.data : spec.data.values;
    return rows.map(row => Object.keys(row));
  }
  if (isLayerSpec(spec)) return compileChart(spec, { width: 660, height: 420 });
  throw new Error('Choose the compiler for this visualization family.');
}
```

### Dispose renderer overrides

Review calls to `registerChartRenderer` against the [renderer key table](../packages/engine/README.md). Use a supported `ChartRendererKey`. A histogram dispatches to `bar:binned`, which also draws other quantitative binned bars. A density chart dispatches to `area`, which also draws ordinary areas. Arbitrary strings cannot introduce new marks.

Keep the disposer returned by registration and call it in `finally` or when the owner unmounts. Re-registering a saved function leaves older registrations live. Disposing the newest restores the previous active renderer. The deprecated `clearRenderers()` clears all overrides for that module instance and preserves built-ins. Avoid request-specific registrations on an SSR server where concurrent requests share the module.

## Install the release candidate

Keep your v9 lockfile and original saved documents so you can roll back. For a React app that imports the migration helper from the engine, run

```sh
npm install --save-exact @opendata-ai/openchart-react@10.0.0-rc.3 @opendata-ai/openchart-engine@10.0.0-rc.3
```

Use the same version for `@opendata-ai/openchart-core`, `@opendata-ai/openchart-vanilla`, `@opendata-ai/openchart-vue` and `@opendata-ai/openchart-svelte` if you import them. The `next` tag moves with each prerelease. An unversioned install still selects v9. For editors, use the [matching v10 JSON schema](https://unpkg.com/@opendata-ai/openchart-core@10.0.0-rc.3/schema/vizspec.schema.json).

## Check saved charts before upgrading

v10 checks authored options before it expands shorthand or lays out a chart. A misspelled subtitle now prevents compilation. A rejected update leaves the vanilla instance usable. In React, use [onInvalidSpec](reference/react.md#handling-invalid-drafts) to report a bad draft without unmounting the view. For an `INVALID_SPEC` exception, read each `path` in `error.errors` to find the original fields. For example, `/layer/0/encoding/x` points at the first child’s x channel.

When a sequence rejects an update through `onSequenceDiagnostic`, `chart.update()` returns `false` and keeps the previous view. Successful updates still return `undefined`. If you maintain your own adapter, check for `=== false` before saving a draft as accepted.

If you have saved callout offsets, run [`migrateSpecV10` once on the original v9 document](#annotations). Pass its copy to `migrateSpecV9` for structural repairs. For other documents, use `migrateSpecV9` directly. In this example a callout needs repositioning and a misspelled subtitle needs a manual correction.

```ts
import { migrateSpecV9, migrateSpecV10 } from '@opendata-ai/openchart-engine';

const saved = {
  mark: 'bar',
  data: [{ place: 'North', change: 12 }],
  encoding: {
    x: { field: 'place', type: 'nominal' },
    y: { field: 'change', type: 'quantitative' },
  },
  annotations: [
    { type: 'text', x: 'North', y: 12, text: '**Peak**', anchor: 'top', offset: { dy: -8 } },
  ],
  chrome: { subtitel: 'Change since 2020, in percent' },
};

const offsets = migrateSpecV10(saved);
console.log(offsets.repairs, offsets.notices ?? []);
const report = migrateSpecV9(offsets.spec);
for (const issue of report.errors) {
  console.log(issue.path, issue.message, issue.suggestion);
}

if (!report.spec || typeof report.spec !== 'object') throw new Error('Expected a chart');
const corrected = migrateSpecV9({
  ...report.spec,
  chrome: { subtitle: saved.chrome.subtitel },
});
if (!corrected.valid) throw new Error(JSON.stringify(corrected.errors));
console.log(corrected.spec, corrected.repairs);
```

Both helpers leave your input untouched. Inspect `repairs` for each changed path, its previous and new values, and the reason. Save the returned `spec` only after checking `valid` and reviewing those changes.

`migrateSpecV9` can move a chart’s top-level string `source` into `chrome.source` when the destination is free. Resolve conflicting credits yourself. Even with `stripUnknown`, the helper keeps credits on nested layers and marks for review. Decide which sources belong in the shared `chrome.source`.

- **Unknown options** stay in the copy by default. Use `{ stripUnknown: true }` only after confirming that you want to discard the values. In this example it would delete the subtitle. The helper can remove confirmed unknown fields in closed configuration objects. It leaves data columns, arbitrary metadata and ambiguous alternatives alone. It never guesses a replacement for an invalid enum.
- **Charts** use `mark` or `layer` to identify the document. Remove `type: 'chart'` from saved chart objects. Keep the family discriminator on tables, graphs and other typed families.
- **Specialized channels** need the types listed in the schema. For example, give map keys and Sankey source and target fields `type: 'nominal'`. Give Sankey values and map coordinates `type: 'quantitative'`. If you supply a graph layout, use `layout: { type: 'force' }`. The v9 schema also listed `radial` and `hierarchical`, which the compiler has always rejected.
- **Graph entrances** in both dimensions accept `true` or `false` for `animation.enter.stagger`. The helper converts the object form to `true`, matching how v9 played it. Chart entrances retain their stagger options.
- **Sequences** use `migrateSpecV9(companion, { kind: 'sequence' })`. Check the base chart separately, then prepare the sequence with that chart to catch problems that depend on its data.

The published schema checks structure. A valid structure can still fail `validateSpec` if a field references a column absent from the data.

## Race timing

Set a race's timing in the top-level `playback` block, the same block that times charts and maps with a `time` channel. That covers `duration`, `step`, `gaps`, `holdEnd`, `loop`, `autoplay`, `controls` and `period`. Keep `top`, `swap`, `rescale` and `summary` in `race`. The timing options in `race` are deprecated. They still work in v10, and an unchanged saved race plays as it did.

`migrateRaceTiming` moves them on a copy. It was added after rc.3, so it needs a later version of `@opendata-ai/openchart-engine`.

```ts
import { migrateRaceTiming } from '@opendata-ai/openchart-engine';

const savedRace = {
  type: 'race',
  mark: 'bar',
  data: [
    { year: 2023, country: 'Japan', gdp: 4213 },
    { year: 2024, country: 'Japan', gdp: 4026 },
  ],
  encoding: {
    time: { field: 'year', type: 'temporal' },
    key: { field: 'country' },
    value: { field: 'gdp' },
  },
  race: { top: 8, duration: 12000, swap: 400, controls: true },
};

const report = migrateRaceTiming(savedRace);
for (const notice of report.notices ?? []) console.log(notice.path, notice.message);
if (!report.valid) throw new Error(JSON.stringify(report.errors));
console.log(report.spec, report.repairs);
```

The `race` block in this example

```json
{ "race": { "top": 8, "duration": 12000, "swap": 400, "controls": true } }
```

becomes

```json
{ "race": { "top": 8, "swap": 400 }, "playback": { "duration": 12000, "controls": true } }
```

Rankings, timing, period labels and controls stay the same. Explicit `false` and `0` values move too. If nothing is left in `race`, the empty block is removed. `repairs` records both ends of each move, so writing each `from` value back in reverse order restores the original. Running the helper again changes nothing, and other chart families come back unchanged.

Some combinations need your decision. If one option is set in both blocks, even to the same value, or `duration` is in one block and `step` in the other, the helper leaves those options alone. The report has `valid: false`, an error at the `playback` option, and a notice with the `race` option's path and value. Keep the value you want in `playback`, delete the one in `race`, and run the helper again. Options outside the conflict still move.

A `period` moves when it is `false` or an object with only a `format`. `playback.period.position` has no effect on a race.

## Annotations

Check saved callouts with `anchor: 'top'` or `'bottom'` and an `offset`. In v9 the text block straddled the point. In v10 its left edge starts there, so keeping the same offset moves the label right by half its width.

Run `migrateSpecV10` **once on the original v9 document**. The helper returns a copy without a version marker. Running it on the repaired copy shifts the label a second time. It only adjusts offsets. If you also need the structural repairs above, run `migrateSpecV9` on the adjusted copy and review both reports.

For a single line estimated to be narrower than 14 em, the helper subtracts half the estimated width from `offset.dx` (initially zero if omitted). It skips drop-lines, which already sat beside the point. A subtitle, an explicit `maxWidth`, a line break or an uncertain fit leaves the offset unchanged and adds a path to `notices`.

Review `notices` even when `valid` is true. Check repaired labels at the original chart width because even a short note could wrap on a narrow v9 chart.

The helper checks chart annotations, layer children and breakpoint overrides. Run `migrateSpecV10(originalCompanion, { kind: 'sequence' })` separately for each v9 sequence companion. Check `errors` before saving. The offset repair ignores `stripUnknown`.

### Callouts and notes

| Setting | v9 | v10 | To keep a v9 choice |
| --- | --- | --- | --- |
| Leader attachment | A ray from the block center | A side leader aligns with the first or last line. A vertical leader follows the aligned edge. | Adjust `connectorOffset.from` by hand. There is no center-ray setting. |
| Leader shape | Straight by default | Straight within 10 degrees of either axis, otherwise a curve | Set `connector: 'straight'`. |
| Top and bottom anchors | Centered block | Left edge on the point. An unpinned block can flip to its right edge near the plot boundary. | Subtract half the block width from `offset.dx`, or use the repair above for saved offsets. |
| Wrap width | Up to 240px | Up to 14 em (182px at 13px), with a 4 em minimum | Set `maxWidth: 240` for a fixed width. |
| Default marker | Open ring | A single line or area path within 6px supplies the dot color. A scatter ring clears the point. | Set `dot: true` for the standard ring or `dot: { fill: '#fff' }` for a white center. |
| Automatic placement | Diagonals had no extra cost | Favors short horizontal and vertical leaders | Set `anchor` and `offset` to keep a particular position. |
| Numbered notes | Number in a ring at the point | A 16px disc beside the marker repeats in the list. In a fixed `subtract` layout the list disc can shrink to fit. | The old number style has no switch. Set `responsive: false` on a callout to keep it inline. |

At crossings and on a dual-axis chart's secondary series, the default marker stays an open ring. A dot on an existing endpoint marker still takes its colors.

### Reference lines and ranges

| Setting | v9 | v10 | To keep a v9 choice |
| --- | --- | --- | --- |
| Quantitative scale | Dashed, 1px | Dotted, 1.4px | Set `style: 'dashed'`. |
| Time, UTC, band or point scale | Dashed, 1px | Solid, 1px | Set `style: 'dashed'`. |
| `style: 'dotted'` | Square-ended 2px dashes with 2px gaps | Round dots | Set `strokeDash: [2, 2]`. |
| Horizontal line label | Could slide along the line | Tries right then left above the line, then both ends below | Set `labelAnchor: 'left'` or pin with `labelOffset`. |
| Vertical line label | Inside the plot by default | Beside the line in a row above the plot, inside when space runs out | Set `labelAnchor: 'top'` alone for the old inside position. |
| Plate and connector | A plate could cover the line and a displaced label could have a connector | Automatic labels have neither | Use `labelPlacement: 'outside'` on a horizontal line for a plate and connector in the right gutter. |
| Range tint | Yellow at 10% in both modes | Neutral at 6.5% in light mode and 10% in dark mode | Set `fill: '#f0c040'` on one band or `theme: { colors: { annotationRangeFill: '#f0c040' } }` on the chart. |
| Translucent fill | Another 10% opacity by default | Uses the fill's own alpha | Set `opacity: 0.1` to multiply that alpha again. |
| Range label | Centered | Top left, or above the plot for a narrow band | Set `labelAnchor: 'top'` to center it. |
| Range paint order | Above the marks | Below SVG gridlines and marks. Canvas charts keep the previous order. | Set `zIndex: 0` to keep the band in the annotation stack. |

Bar lists still use their own reference strokes. The default is solid, with `4,4` for dashed and `1,3` for dotted.

For a forecast, `fillPattern: 'hatch'` replaces the flat range tint with diagonal lines.

Edits now target the active breakpoint's annotation array. Moving a callout writes its anchor and offset and sets `responsive: false`. Dragging a labeled range moves its label without changing the interval. See [responsive placement and editing](reference/annotations.md#responsive-placement-and-editing) for how to restore automatic placement.

### Annotation colors

Set these fields under `theme.colors`. An opaque range color you supply still gets 10% opacity unless you set `opacity` on the range.

| Field | v9 light / dark | v10 light / dark | To restore v9 |
| --- | --- | --- | --- |
| `annotationLabel` | `#333333` / `#d1d5db` | `#27272a` / `#d1d5db` | `{ light: '#333333', dark: '#d1d5db' }` |
| `annotationMuted` | `#6b7280` / `#9ca3af` | `#52525b` / `#9ca3af` | `{ light: '#6b7280', dark: '#9ca3af' }` |
| `annotationLeader` | `#8f8f8f` / `#9aa0a6` | `#85858a` / `#9aa0a6` | `{ light: '#8f8f8f', dark: '#9aa0a6' }` |
| `annotationRule` | `#888888` / `#9ca3af` | `#6b6b70` / `#9ca3af` | `{ light: '#888888', dark: '#9ca3af' }` |
| `annotationRangeFill` | `#f0c040` / `#f0c040` | `#09090b` / `#fafafa` | `'#f0c040'` |

## Check custom themes

Keep portable themes in your specs. Use [theme roles](theme-roles.md) for publisher defaults and their server equivalents. In dark mode an explicitly supplied color keeps its value even when it equals the light default. Supply a light and dark pair when that color should change with the mode.

A malformed spec theme now fails validation at its authored path. For example, an empty categorical palette has no first color for a table bar or graph node. Omit the palette to inherit one. If a compile option or host default is invalid, the compiler keeps valid settings and falls back to the next source for that field. Handle `theme.invalid-override` through `onDiagnostic`. Without that callback, `onWarn` receives a string.

## Review the new default design

A chart that leaves a role unset takes the new default. The tables below show how to restore individual v9 choices. Review narrow figures and both color modes even if you already set a theme. [Theme roles](theme-roles.md) lists every current default and its CSS name.

### Typography and frame

| Role | v9 | v10 | Set it with |
| --- | --- | --- | --- |
| Headline family | `"Inter Variable", Inter`, then the system sans | `"Schibsted Grotesk Variable", "Schibsted Grotesk"`, then the body stack | `chrome.title.fontFamily` |
| Headline weight | 600 | 700 | `chrome.title.fontWeight`, `--oc-title-weight` |
| Subtitle size | 14px | 15px, except Sankey, which keeps 14px | `fonts.sizes.subtitle`, `chrome.subtitle.fontSize`, `--oc-subtitle-size` |
| Axis tick size | 12px | 13px, falling back to 12px on a category axis that needs it | `fonts.sizes.axisTick`, `--oc-axis-tick-size` |
| Eyebrow color | `#06b6d4` in both modes | `#0e7490` light, `#06b6d4` dark | `chrome.eyebrow.color` |
| Ranking values | 11px, placed beside each bar, 2px bar ends | 14px, weight 600, in a right-aligned column 12px from the plot, square bar ends | `labels.placement`, `labels.fontSize`, `mark.cornerRadius` |
| Column values | 10px | 13px where every label fits, otherwise 10px | `labels.fontSize` |

The body text keeps the Inter-first stack at 13px. The title stays 26px with -0.022em tracking and a 1.15 line height, and the source, byline and footer stay 12px. The frame keeps 20px of padding, 6px between chrome lines, 16px above the plot and 12px above the footer.

The headline face applies only while the title and the body both use the built-in families. A family from your theme (`fonts.family`) or stylesheet (`--oc-font-family`) sets the headline too, unless you also give the title its own `chrome.title.fontFamily`. The `essay`, `wire`, `broadsheet`, `terminal` and `legacyEditorial` presets name their families, so their headlines don't change. `broadsheet` and `legacyEditorial` also keep their 12px and 11px ticks.

### Fitting rules

A default can give way where it would cost content. Each rule applies only to an automatic choice. An explicit value in any theme source or stylesheet, a forced placement or an authored size is never replaced.

- A category axis keeps 13px ticks unless they would skip a label or cut a rotated one short. If 12px shows every label whole, the axis uses 12px. Set `fonts.sizes.axisTick` or `--oc-axis-tick-size` to keep one size everywhere.
- A ranking is a horizontal bar chart with one series, no stacking, no negative values, one bar per category and value labels with no `placement`. Its values move to the right-aligned column only when the plot keeps at least 140px and 70% of the available width, and every row is at least 1px taller than a label. Otherwise the v9 placement applies. Set `labels: { placement: 'adaptive' }` to keep the v9 placement, size and 2px ends.
- Horizontal bar labels stay on their own rows, including in grouped charts. In dense groups, automatic values can shrink to 9px. A value with no room can be omitted to avoid labeling the wrong bar.
- Simple column charts, one value per category with no color channel, stacking or `placement`, use 13px values when every label fits inside the plot and stays 2px from its neighbors. Otherwise they use 10px.
- Legends wrap to the available width. Check long series names and crowded pie and donut labels at your smallest supported size.
- A wrapped headline that would end on one word carries a word down from the line above, when that line keeps enough text and the headline needs no extra line. Explicit line breaks, `maxLines` and authored alignment are kept.
- A Sankey diagram keeps a 14px subtitle to leave room for its flows, unless a theme or stylesheet sets the subtitle size.

### Series colors

The six categorical slots now start with blue and ochre. Each slot has a stroke for lines and points and a quieter fill for bars, areas and slices.

| Slot | v9 light stroke / fill | v10 light stroke / fill | v9 dark stroke / fill | v10 dark stroke / fill |
| --- | --- | --- | --- | --- |
| 1 | `#0a879e` / `#1390a0` | `#0066a7` / `#2278ae` | `#22d3ee` / `#72cedc` | `#75c2f2` / `#67b6e7` |
| 2 | `#bf7e1f` / `#b58245` | `#9b6d1d` / `#b08652` | `#f9be78` / `#f3c898` | `#fecf7e` / `#fcc48e` |
| 3 | `#4170cb` / `#587fc8` | `#0b4c39` / `#06593f` | `#6591e1` / `#7698d6` | `#1f9a7c` / `#449171` |
| 4 | `#b2417f` / `#bf6291` | `#83628d` / `#987e9c` | `#d771a4` / `#d281a8` | `#f8d6fa` / `#eacff5` |
| 5 | `#3ca368` / `#57a072` | `#4d5c1d` / `#5a6725` | `#6ebf8c` / `#82ba95` | `#9bb272` / `#9aa35d` |
| 6 | `#9c7bd2` / `#9981c3` | `#6e1957` / `#6c345b` | `#bca1ed` / `#c2afe7` | `#af639d` / `#a16691` |

At the Machado/CIE76 threshold of 15, all four v10 arrays keep their nearest pair apart under protanopia, deuteranopia and tritanopia. In v9 only the light strokes passed deuteranopia and only the dark strokes passed tritanopia. Light strokes reach at least 4.57:1 against white and light fills 3.29:1. No array stays distinct in grayscale, so keep labels, patterns or dashes for print. `scripts/verification/live/check-publication.mjs` checks these values against the built packages.

The other color defaults that changed:

| Role | v9 | v10 |
| --- | --- | --- |
| Slots 7 to 12, light | `#8e8f19`, `#b086eb`, `#ac3225`, `#00bfc0`, `#a5538c`, `#65b1f6` | `#6e9b82`, `#3c1982`, `#cd8219`, `#8769e6`, `#372d05`, `#d71e5f` |
| Slots 7 to 12, dark | same as light | `#9bd2b4`, `#644bb9`, `#cd7d0f`, `#af7dff`, `#736437`, `#c896af` |
| `seriesStrategy: 'accent-neutral'` greys, light | `#52525b`, `#71717a`, `#a1a1aa` | `#44444d`, `#6a6a73`, `#93939c` |
| `seriesStrategy: 'accent-neutral'` greys, dark | `#a1a1aa`, `#71717a`, `#52525b` | `#bcbcc5`, `#888891`, `#5e5e67` |
| Sequential `blue`, light | `#deebf7` to `#08519c` | `#e2eff5`, `#b7d8ea`, `#84bbd9`, `#509bc5`, `#2176a9`, `#08456e` |
| Sequential `blue`, dark | same as light | `#d4e9f5`, `#afd6ee`, `#84bbdb`, `#5095be`, `#367da9`, `#1d6591` |

Slot 1 also colors the default selection outline (`selectionColor`), so selected marks are outlined in blue. The interface accent `--oc-accent` stays `#06b6d4`. A palette you supply, an explicit `scale.range` or a named `scheme` other than `blue` is unaffected.

### Fonts

OpenChart names its faces but never downloads one. A page that loads neither face shows the headline in Inter or the system sans, still at weight 700. To draw the default design, self-host the two variable fonts. One file each covers every weight the defaults use, 400 through 700:

```sh
npm install @fontsource-variable/schibsted-grotesk @fontsource-variable/inter
```

```js
// Once, in the page's entry module. Both register the family names the default stacks list first.
import '@fontsource-variable/schibsted-grotesk';
import '@fontsource-variable/inter';
```

Live charts measure text with the faces the page has loaded and measure again when a face finishes loading, so a font that arrives after the first render doesn't leave the layout sized for the fallback. `svg-with-fonts` and raster exports embed the faces they find in the page's stylesheets, or the ones you pass as `fonts` ([Export API](reference/export.md#supplied-export-fonts)). On a server, `renderStaticPNG` draws and measures only the font bytes you supply, so pass Schibsted Grotesk as well as Inter to draw the default headline ([Static rendering](static-rendering.md#png-rendering-and-font-measurement)).

## Set publisher styles in CSS

The public `--oc-*` variables are inputs. Set them on the element you pass to the mount or on any ancestor, such as a page section or `:root`. The mount reads the shared roles listed in [Theme roles](theme-roles.md) from that element's cascade before it measures, and writes the resolved values as private `--_oc-*` properties on its own root, tooltip and controls. Two consequences follow:

- Set public variables on the host or an ancestor you control. A selector like `.oc-root` can match the host in some mounts and a descendant in others. Properties set only on descendants cannot affect measurement.
- The library never writes public variables on live charts, so reading `getComputedStyle(el).getPropertyValue('--oc-text')` returns your own value or nothing. Read resolved values from the layout instead: `chart.layout.theme` on a mounted chart, or the `theme` of a compiled layout. External CSS that used `var(--oc-text)` without a fallback should supply one, such as `var(--oc-text, #09090b)`.

Sources combine from lowest to highest priority: built-in defaults, publisher CSS (or `hostTheme` on a server), the spec's `theme`, the nearest theme provider, then the component prop or mount option. Within the authored layers a specific setting beats a general one, so `chrome.title.fontSize` beats `fonts.sizes.title`, and either beats `--oc-title-size`. Objects merge field by field. Arrays and `{ light, dark }` pairs replace whole, and so does a palette: an authored `colors.categorical` supplies the fills too, replacing `--oc-series-N-fill`. A CSS color is a concrete value for the active mode, so give the dark value under the selector you switch for dark mode.

Theme providers have two limits. A nested provider replaces the outer one rather than merging with it, so repeat the outer fields you still want. And because a provider's theme ranks above page CSS, any field it sets masks the stylesheet's value for that role on every chart inside it.

Charts follow attribute changes on the host and its ancestors, such as a class, an inline style or a `data-mode` switch, and with `darkMode: 'auto'` they follow the system color scheme as soon as it changes. Call `refreshTheme()` after any change a mount can't see: a stylesheet loaded or edited through the CSSOM, a rule that starts matching because of an element outside the ancestor chain, or a media query other than the color scheme. It reads the CSS again and keeps the instance's theme and dark mode options. The eight vanilla mount families and their Vue and Svelte components expose `refreshTheme()` directly. In React, use the family handle's `instance`, as in `chartRef.current?.instance?.refreshTheme()`. Use a specific component when you need a handle. `ChartStory` reads the provider and `mountOptions` at creation.

To change the spec and appearance together, call `update(spec, { appearance: { theme, darkMode } })`. If the spec is rejected, the previous view keeps both settings. Omitting `appearance` keeps the current overrides. Providing it replaces both fields, so `{ appearance: {} }` clears them. To replace just the appearance, call `setTheme({ theme, darkMode })`.

An invalid CSS value is skipped, and the role falls back to the next lower source. The mount reports it through `onDiagnostic` with the code `theme.invalid-override` and a path such as `/hostTheme/--oc-title-size`. Without that callback, `onWarn` receives the path and message as one string.

## Handle export errors

The chart, Sankey, bar list, tile map and geo map mounts now throw `ExportRequestError`, exported from `@opendata-ai/openchart-vanilla`, for an export request they can't fulfill. Where bar list, tile map and geo map returned an empty string in v9, wrap the export call in `try/catch` and check `code`:

- `NOT_READY`: nothing is rendered yet, or the instance was destroyed.
- `UNKNOWN_FORMAT`: the mount can't encode the requested format.
- `UNRESOLVED_PAINT`: a paint expression still needs the page after resolution. Live mounts can resolve publisher variables and `currentColor` when they sample the host. Detached exports use the committed result. Explicit export themes and static rendering cannot look up page styles. `error.unresolved` lists each field's JSON Pointer and expression. Use a concrete color, a fallback such as `var(--brand, #1b7fa3)`, or an OpenChart role such as `var(--oc-text)`.

Table SVG and PNG exports, Race GIF exports, `renderStaticSVG` and `renderStaticPNG` throw the same `UNRESOLVED_PAINT` error before writing a file. Encoder failures, such as `ExportFormatUnsupportedError` where a browser can't encode WebP, keep their own types.

## Audit your imports

Run the audit in an OpenChart checkout. Pass the paths to your application source.

```sh
node scripts/audit-v10-imports.mjs ../my-app/src
node scripts/audit-v10-imports.mjs --json src packages/widgets > v10-imports.json
node scripts/audit-v10-imports.mjs --list   # the full old-to-new symbol map as JSON
```

It reads `.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs` and `.cjs` files plus the `<script>` blocks of `.vue` and `.svelte` components, and skips `node_modules` and hidden directories. It parses each file with the TypeScript syntax tree, which lets it follow local bindings.

| Use | Example | Reported as |
| --- | --- | --- |
| Named or aliased import | `import { TICK_LABEL_OFFSET as gap } from '@opendata-ai/openchart-react'` | `import`, with the local name |
| Type-only import or type query | `import type { ... }`, `typeof import('@opendata-ai/openchart-core').LABEL_GAP_DEFAULT` | `import` or `type-query`, marked type-only |
| Re-export | `export { cubicPath as curve } from '@opendata-ai/openchart-engine'` | `re-export` |
| Namespace member | `import * as engine from ...; engine.refreshConnector(...)` | `namespace` |
| Dynamic import or `require` | `const { cubicPath } = await import('@opendata-ai/openchart-engine')` | `dynamic` |
| Internal entry | `import ... from '@opendata-ai/openchart-core/internal'` | `internal-entry` |

The audit lists validation and renderer imports for manual review, even when a use is already safe. It cannot infer which application stores a validation result or whether a custom renderer should persist. Review the cases the audit could not resolve. These include a namespace object passed to a function, a computed member such as `core[key]`, `import(...).then(...)`, and `export *` from an OpenChart root, whose importers may read a removed name through your module. Supported names in the same import, including the [names that stay](#names-that-stay), are not reported.

In Vue and Svelte, the audit flags namespace bindings for review because the template or a second script block can read those names. Inspect those uses before upgrading.

The audit never edits files. Each finding prints the location, the removed name and the replacement section of this guide. It exits 0 when nothing needs changing, 1 when it found imports to migrate or uses to review, and 2 for invalid usage such as an unknown option or a missing path, so you can run it in CI.

## Public imports

The removed names now live in `@opendata-ai/openchart-core/internal` and `@opendata-ai/openchart-engine/internal`. Those entries exist so the engine, vanilla renderer and framework adapters of the same release agree on pixel values. They are version-locked plumbing with no compatibility promise between releases, so don't import them in an application. The audit reports any import of them.

React, Vue and Svelte re-export the core root, so the 20 layout metrics are also gone from `@opendata-ai/openchart-react`, `@opendata-ai/openchart-vue` and `@opendata-ai/openchart-svelte`. The five engine functions were never re-exported by the framework packages.

| Removed name | v9 import | Use instead |
| --- | --- | --- |
| 20 layout metrics, listed in [Layout metrics](#layout-metrics) | core, react, vue, svelte | Compiled layout geometry, or `theme.spacing` |
| `refreshConnector`, `automaticControlPoint`, `interpolateAnnotationGeometry` | engine | `layout.annotations`, or the annotation preview functions ([Annotation geometry](#annotation-geometry)) |
| `cubicPath`, `flowShapeFromPath` | engine | `lineMarks` from `compileGeoMap` ([Map flow geometry](#map-flow-geometry)) |

### Names that stay

These looked like candidates for the move but stay public in v10, because applications size and edit charts with them:

```ts
import { NARROW_VIEWPORT_MAX } from '@opendata-ai/openchart-core';
import { facetMinHeight, legendGap } from '@opendata-ai/openchart-engine';

// Automatic height for a three-row facet grid with two columns, plus the legend gap
// at the container width. Charts narrower than NARROW_VIEWPORT_MAX use the compact layout.
const width = 680;
const height = facetMinHeight(3, 2) + legendGap(width);
const compact = width < NARROW_VIEWPORT_MAX;
console.log({ height, compact }); // { height: 308, compact: false }
```

The axis-measuring helpers `axisTitleOffset`, `getAxisTitleOffset`, `computeXAxisExtentFromLabels` and `maxRotatedLabelWidth` stay on the core root, as do the breakpoint constants. On the engine root, `computeArrowheadPoints`, `ARROWHEAD_LENGTH`, `createAnnotationEditContext`, `inverseLabelPlacement`, `previewAnnotationMove`, `previewConnectorBend` and `previewConnectorOffset` stay.

## Layout metrics

These constants describe where OpenChart's own renderer draws axis text. Reading them gave you the default offset, not the one a chart actually used: the engine adjusts every reservation for font size, tick content, rotation and container width, so a value copied from a constant drifts from the rendered chart.

| Removed name | What it controlled |
| --- | --- |
| `AXIS_TITLE_GAP`, `AXIS_TITLE_OFFSET_COMPACT`, `AXIS_TITLE_OFFSET_DEFAULT`, `AXIS_TITLE_TRAILING_PAD` | Y-axis title distance from the plot |
| `TICK_LABEL_OFFSET`, `INLINE_Y_TICK_OFFSET` | Y-axis tick label distance from the plot or gridline |
| `LABEL_GAP_COMPACT`, `LABEL_GAP_DEFAULT` | Gap between category labels and the plot |
| `MAX_LEFT_LABEL_FRACTION_COMPACT`, `MAX_LEFT_LABEL_FRACTION_DEFAULT`, `MAX_LEFT_LABEL_FRACTION_MEDIUM`, `MAX_LEFT_LABEL_FRACTION_MEDIUM_MAX` | Widest share of the container left labels may reserve |
| `HPAD_COMPACT_FRACTION`, `HPAD_COMPACT_MIN`, `TOP_PAD_EXTRA_NARROW` | Container padding on narrow viewports |
| `X_AXIS_BAND_HEIGHT`, `X_AXIS_TITLE_BAND`, `X_AXIS_TITLE_BAND_ROTATED`, `X_AXIS_ROTATED_EXTENT_CAP`, `TICK_LINE_HEIGHT_FACTOR` | Height reserved below the plot for x-axis ticks and title |

To position your own overlay, legend or caption against a chart, compile it and read the resolved geometry. The layout carries the plot rectangle, every tick position, how far tick labels and the title extend past the plot, and where the title is anchored:

```ts
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { compileChart } from '@opendata-ai/openchart-engine';

const spec: ChartSpec = {
  mark: 'bar',
  data: [
    { country: 'India', population: 1463 },
    { country: 'China', population: 1410 },
    { country: 'Brazil', population: 217 },
  ],
  encoding: {
    x: { field: 'population', type: 'quantitative', axis: { title: 'Population (millions)' } },
    y: { field: 'country', type: 'nominal' },
  },
};

const layout = compileChart(spec, { width: 680, height: 400 });
const plot = layout.area; // { x, y, width, height } after axes, legend and chrome
const xAxis = layout.axes.x;
const xTicks = xAxis?.ticks.map((tick) => ({ label: tick.label, x: tick.position }));
// Room taken below the plot by tick labels and the axis title, in pixels.
const belowPlot = xAxis?.extent;
console.log(plot.width > 0, xTicks?.[0], belowPlot !== undefined, xAxis?.titlePosition !== undefined);
```

To change the spacing itself, set it in the theme rather than recomputing it. Theme spacing applies the same way to live mounts and standalone exports, because the engine reserves the space and the renderer draws into it:

```ts
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';

const spec: ChartSpec = {
  mark: 'bar',
  data: [
    { country: 'India', population: 1463 },
    { country: 'Brazil', population: 217 },
  ],
  encoding: {
    x: { field: 'population', type: 'quantitative' },
    y: { field: 'country', type: 'nominal' },
  },
  // 12px between the x-axis line and its tick labels instead of the default.
  theme: { spacing: { xAxisLabelPadding: 12 } },
};

const svg = renderStaticSVG(spec, { width: 680, height: 400 });
console.log(svg.startsWith('<svg'));
```

`spacing` also takes `padding`, `axisMargin`, `xAxisHeight`, `chromeGap`, `chromeToChart` and `chartToFooter`. See [Theming tokens](theming-tokens.md) for the full list and the matching CSS inputs.

## Annotation geometry

`refreshConnector`, `automaticControlPoint` and `interpolateAnnotationGeometry` rebuild a connector from intermediate renderer state during transitions. Their inputs change whenever placement does, so calling them from an application reproduced v9 internals rather than the chart on screen. The mounts animate connectors on `update()` themselves.

For the final geometry, read `layout.annotations`. For an editor that drags a label or a connector end, take a snapshot with `createAnnotationEditContext` and preview each gesture from it. The previews return the same resolved annotation shape the renderer draws, with the connector rebuilt:

```ts
import type { ChartSpec } from '@opendata-ai/openchart-core';
import {
  compileChart,
  createAnnotationEditContext,
  previewAnnotationMove,
  previewConnectorOffset,
} from '@opendata-ai/openchart-engine';

const spec: ChartSpec = {
  mark: 'bar',
  data: [
    { country: 'India', population: 1463 },
    { country: 'China', population: 1410 },
    { country: 'Brazil', population: 217 },
  ],
  encoding: {
    x: { field: 'population', type: 'quantitative' },
    y: { field: 'country', type: 'nominal' },
  },
  annotations: [
    { type: 'text', id: 'largest', x: 1463, y: 'India', text: 'Largest', offset: { dx: -40, dy: 30 } },
  ],
};

const layout = compileChart(spec, { width: 680, height: 400 });
const placed = layout.annotations[0]; // final label bounds and connector
const edit = createAnnotationEditContext(layout, spec);
const ref = { type: 'annotation', index: 0, id: 'largest' } as const;

// Drag the label 10px right; the connector follows.
const moved = previewAnnotationMove(edit, ref, { dx: 10, dy: 0 });
// Nudge where the connector meets the bar.
const nudged = previewConnectorOffset(edit, ref, 'to', { dx: 4, dy: 0 });
console.log(placed?.label?.connector !== undefined, moved.label?.connector?.from, nudged.label?.connector?.endpoint);
```

Create a new context after the edit is committed or the chart resizes. `computeArrowheadPoints` remains public for drawing an arrowhead on a connector you already have.

## Map flow geometry

`cubicPath` and `flowShapeFromPath` built flow outlines during map camera updates. The compiled map already carries the finished geometry for every flow line, so read it from `compileGeoMap`:

```ts
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap } from '@opendata-ai/openchart-engine';

function square(id: string, x: number): GeoJSON.Feature {
  const ring = [[x, 0], [x, 10], [x + 10, 10], [x + 10, 0], [x, 0]];
  return { type: 'Feature', id, properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
}

const spec: GeoMapSpec = {
  type: 'map',
  data: [],
  encoding: {},
  geo: {
    features: { type: 'FeatureCollection', features: [square('A', 0), square('B', 40)] },
    projection: 'identity',
  },
  lines: {
    data: [{ from: 'A', to: 'B' }],
    feature: { field: 'from', type: 'nominal' },
    feature2: { field: 'to', type: 'nominal' },
    arrow: true,
  },
};

const map = compileGeoMap(spec, { width: 600, height: 300 });
for (const flow of map.lineMarks) {
  // shape: the filled outline. centerline: the path it was built from. head: the arrow triangle.
  console.log(flow.shape.startsWith('M'), flow.centerline.startsWith('M'), flow.head?.length);
}
```

The coordinates are map-local, so they line up with the map's features under the same camera transform.

## Deprecated clarity preset

`clarity` stays exported from the core root and the framework re-exports in v10, still deprecated, because existing applications start tables with it. v9 already adopted its typography as the default, so all it adds now is three colors. Set them explicitly to stop depending on the preset:

```ts
import { mergeThemeConfig, type ThemeConfig } from '@opendata-ai/openchart-core';

export const clarityColors = {
  colors: {
    background: { light: '#ffffff', dark: '#09090b' },
    axis: { light: '#52525b', dark: '#a1a1aa' },
  },
  chrome: {
    eyebrow: { color: { light: '#0f766e', dark: '#5eead4' } },
  },
} satisfies ThemeConfig;

// Your overrides replace the matching color; the other two stay.
export const theme = mergeThemeConfig(clarityColors, {
  colors: { axis: { light: '#3f3f46', dark: '#d4d4d8' } },
});
```

Omit `clarityColors` entirely if you're happy with the default background, axis and eyebrow colors.

## Keep v9 typography and series colors

Apply the following layer to a publisher container with class `oc-v9`. Declare it before your other publisher layers, on the same element or above it. Unlayered rules on that element and settings closer to the chart take precedence. Set `data-mode="dark"` on the container when you select dark mode. A forced mode or system preference change needs a matching change to this attribute.

```css
@layer openchart-compat {
  :where(.oc-v9) {
    --oc-font-family: "Inter Variable", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    --oc-title-size: 26px;
    --oc-title-weight: 600;
    --oc-subtitle-size: 14px;
    --oc-axis-tick-size: 12px;
    --oc-endpoint-label-size: 13px;
    --oc-endpoint-value-size: 12px;
    --oc-endpoint-entry-gap: 6px;
    --oc-endpoint-value-gap: 4px;
    --oc-endpoint-column-gap: 18px;
    --oc-border-radius: 8px;
    --oc-series-1: #0a879e;
    --oc-series-1-fill: #1390a0;
    --oc-series-2: #bf7e1f;
    --oc-series-2-fill: #b58245;
    --oc-series-3: #4170cb;
    --oc-series-3-fill: #587fc8;
    --oc-series-4: #b2417f;
    --oc-series-4-fill: #bf6291;
    --oc-series-5: #3ca368;
    --oc-series-5-fill: #57a072;
    --oc-series-6: #9c7bd2;
    --oc-series-6-fill: #9981c3;
  }
  :where(.oc-v9[data-mode="dark"]) {
    --oc-series-1: #22d3ee;
    --oc-series-1-fill: #72cedc;
    --oc-series-2: #f9be78;
    --oc-series-2-fill: #f3c898;
    --oc-series-3: #6591e1;
    --oc-series-3-fill: #7698d6;
    --oc-series-4: #d771a4;
    --oc-series-4-fill: #d281a8;
    --oc-series-5: #6ebf8c;
    --oc-series-5-fill: #82ba95;
    --oc-series-6: #bca1ed;
    --oc-series-6-fill: #c2afe7;
  }
}
```

For a headless compile or static export, pass `hostTheme: v9HostTheme(dark)` with the same mode. Lengths in this object are numbers in pixels. Weights are unitless.

```ts
import type { HostThemeDefaults } from '@opendata-ai/openchart-core';

export function v9HostTheme(dark: boolean): HostThemeDefaults {
  return {
    '--oc-font-family': '"Inter Variable", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    '--oc-title-size': 26,
    '--oc-title-weight': 600,
    '--oc-subtitle-size': 14,
    '--oc-axis-tick-size': 12,
    '--oc-endpoint-label-size': 13,
    '--oc-endpoint-value-size': 12,
    '--oc-endpoint-entry-gap': 6,
    '--oc-endpoint-value-gap': 4,
    '--oc-endpoint-column-gap': 18,
    '--oc-border-radius': 8,
    '--oc-series-1': dark ? '#22d3ee' : '#0a879e',
    '--oc-series-1-fill': dark ? '#72cedc' : '#1390a0',
    '--oc-series-2': dark ? '#f9be78' : '#bf7e1f',
    '--oc-series-2-fill': dark ? '#f3c898' : '#b58245',
    '--oc-series-3': dark ? '#6591e1' : '#4170cb',
    '--oc-series-3-fill': dark ? '#7698d6' : '#587fc8',
    '--oc-series-4': dark ? '#d771a4' : '#b2417f',
    '--oc-series-4-fill': dark ? '#d281a8' : '#bf6291',
    '--oc-series-5': dark ? '#6ebf8c' : '#3ca368',
    '--oc-series-5-fill': dark ? '#82ba95' : '#57a072',
    '--oc-series-6': dark ? '#bca1ed' : '#9c7bd2',
    '--oc-series-6-fill': dark ? '#c2afe7' : '#9981c3',
  };
}
```

Both recipes supply defaults below the spec, provider and mount theme. An authored palette still supplies its own fills, and an authored title size still wins. To remove the recipe, remove the class and call `refreshTheme()` for an immediate repaint, or omit `hostTheme` on the next compile.

Setting `--oc-font-family` also returns the headline to Inter, because a publisher family replaces the default headline face. The border radius applies to containers and tooltips. It does not set the corners of data marks.

The recipes have no CSS input for the remaining v9 values. Restore the ones you need in the spec or an authored theme, which rank above the recipe: `chrome: { eyebrow: { color: '#06b6d4' } }` for the eyebrow in both modes, `colors: { sequential: { blue: ['#deebf7', '#c6dbef', '#9ecae1', '#6baed6', '#3182bd', '#08519c'] } }` for the blue ramp in both modes, `labels: { placement: 'adaptive' }` for ranking values and `labels: { fontSize: 10 }` for column values. Slots 7 to 12 and the accent-neutral greys have no setting of their own; give the color channel an explicit `scale.range` to keep them.

Neither recipe restores old line breaks, measured label placement or grouping geometry. The ordinary 20px padding, 6px chrome gap and 16px and 12px gaps around the plot need no override. To reproduce a published figure exactly, keep its exported asset or use the pinned v9 renderer with the original fonts and inputs.
