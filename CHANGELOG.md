# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/), and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [10.1.1] - 2026-12-30

The packages have no code changes since 10.1.0. This release covers the repository's test tooling, contributor instructions and website.

## [10.1.0] - 2026-12-30

### Added

- Set `markSelection: 'mark'` to select one SVG mark on click. The default selects the whole series ([#264](https://github.com/tryopendata/openchart/issues/264)).

### Changed

- Automatic continuous axes expand to include reference lines. Set `scale.domain` to keep the previous bounds ([#267](https://github.com/tryopendata/openchart/issues/267)).
- Value labels and tooltips share decimal places within a field, so `12.5` and `15` appear as `12.5` and `15.0`. Set the channel's `format` to choose the precision, for example `'.2f'` for two places ([#263](https://github.com/tryopendata/openchart/issues/263)).
- Two January 1 observations a year apart now get year ticks. Quarter and month starts also limit tick density. Set `axis.tickCount` to request the previous spacing ([#262](https://github.com/tryopendata/openchart/issues/262)).
- On a chart without a color field, `series` in `onMarkClick`, `onMarkHover` and `onMarkFocus` is `undefined`, as documented. It used to hold text from the mark's label, such as the category name. Read the category from `datum`.

### Fixed

- Tab and Shift+Tab can leave a chart in select or edit mode when a link or legend entry has focus ([#261](https://github.com/tryopendata/openchart/issues/261)).
- Clicking near a line or area selects the closest series, even during the entrance animation. `onMarkClick` also fires in read mode. Hovering near a series fires `onMarkHover` and moving away fires `onMarkLeave` ([#265](https://github.com/tryopendata/openchart/issues/265)).
- Updating a chart from `onMarkHover` or `onMarkLeave` no longer fires the pair again while the mouse rests on a mark. An update that removes the hovered mark fires `onMarkLeave` once.
- Clicking a bar's value label in select mode selects the bar instead of clearing the selection.
- Colored lollipops, dots, ticks, beeswarms and other marks report the series they belong to in mark events and selection, and respond to hovering its legend entry. Before, some reported text from their label, and canvas points reported nothing.
- A row with a blank category counts as its own series on every mark. Selecting it no longer selects the whole chart, and you can hide the last named series while blank rows remain.
- The missing-data warning now says "1 observation has no price" for one missing price ([#266](https://github.com/tryopendata/openchart/issues/266)).
- Reference lines beyond a fixed axis bound no longer appear at the edge or reserve space for a label. `diagnoseChart` reports them as `annotations.unplaced` ([#267](https://github.com/tryopendata/openchart/issues/267)).

## [10.0.2] - 2026-12-29

### Fixed

- Large charts with numeric labels resize faster after the entrance animation. The renderer reuses one hidden SVG to measure the labels in each layout pass.

## [10.0.1] - 2026-12-26

### Added

- PNG, JPG and WebP exports take `backgroundColor`, painted behind the chart, and `colorSpace: 'srgb' | 'display-p3'`. Together they produce an opaque sRGB file for email and newsletters. Output is unchanged when neither is set ([#257](https://github.com/tryopendata/openchart/issues/257)).

### Fixed

- Map legends no longer print `%` or `$` on its own line when the symbol comes from the channel's `format`. The labels already show it. A unit supplied in `fields` still prints ([#258](https://github.com/tryopendata/openchart/issues/258)).
- The table pagination row lines up with the cells above it at every density and in the cards and priority layouts ([#259](https://github.com/tryopendata/openchart/issues/259)).

## [10.0.0] - 2026-12-25

Stable v10 release. Upgrade the OpenChart packages you use together and review [the v10 migration guide](https://github.com/tryopendata/openchart/blob/core-v10.0.0/docs/migrating-v10.md) before upgrading saved figures. This entry includes the changes from all four release candidates since 9.18.1.

### Breaking changes

- Upgrade the OpenChart packages you use together. The [v10 migration guide](https://github.com/tryopendata/openchart/blob/core-v10.0.0/docs/migrating-v10.md) covers the 25 retired root exports, the import audit and the supported layout and geometry APIs.
- Validation now reports unrecognized fields and invalid values at their authored paths. Run `migrateSpecV9` on copies of saved documents and review its proposed repairs.
- Standalone image exports refuse unresolved page colors with `UNRESOLVED_PAINT`. Provide concrete colors or a fallback inside `var()`. Invalid option theme leaves fall back individually and can report diagnostics.
- `validateSpec` returns the original document in `spec` after `valid` succeeds. The `normalized` property is removed. Use `ChartInput`, `LayerInput` and `VizInput` for wrapped rows, inferred types and inherited layers. Family guards on unknown records only identify the discriminator.
- Inline measures now group observations. Sorts use the records left by authored transforms. Check totals, bin edges, category order, and any field consumed after grouping. The compiler rejects ambiguous aggregate bars, unsupported intervals, incompatible scales, and invalid window offsets.
- Scatter fits require `mark.trendline: true` or a configuration object. Bar fill opacity multiplies the existing paint alpha and mark opacity. Channel legends hide independently.
- `registerChartRenderer` accepts reachable keys and returns a disposer. `clearRenderers` clears overrides and retains built-ins. Ordinary warnings recur on the next operation, even when the callback is reused.

### Added

- Publishers can set [CSS variables](https://github.com/tryopendata/openchart/blob/core-v10.0.0/docs/theme-roles.md) on an ancestor and pass the same resolved defaults to headless renders through `hostTheme`. Live instances observe class, style and data changes. Call `refreshTheme()` after changing stylesheet rules.
- React, Vue and Svelte apply theme changes in place and retain the last accepted view through rejected updates. React supports `onInvalidSpec` for editors that handle rejections.
- Aggregates `variancep`, `stdevp`, `sampleVariance` and `sampleStdev` name their divisor. The sample forms are null below two values. `variance` and `stdev` keep their population values ([#225](https://github.com/tryopendata/openchart/issues/225)).
- `timeUnit` takes `week: 'iso' | 'sunday'`, and the channel shorthand accepts `{ unit, week, utc, output }`. Omitting `week` changes nothing ([#226](https://github.com/tryopendata/openchart/issues/226)).
- Layered specs can use `facet`, `row` or `column`. Every layer draws in each panel, and `resolve.scale.x` and `resolve.scale.y` control sharing between panels ([#224](https://github.com/tryopendata/openchart/issues/224)).
- `migrateRaceTiming` moves a saved race's timing options from `race` to `playback` on a copy ([#230](https://github.com/tryopendata/openchart/issues/230)).
- `sizeUnit: 'area'` on point and beeswarm marks and on `encoding.size` takes sizes in px², including Vega-Lite's numbers ([#227](https://github.com/tryopendata/openchart/issues/227)).
- `migrateCircleMarks` rewrites saved `circle` marks as `lollipop` on a copy and adds the axis and legend settings that keep the drawing the same ([#229](https://github.com/tryopendata/openchart/issues/229)).
- `lollipop` accepts `encoding.time`, as `circle` does ([#229](https://github.com/tryopendata/openchart/issues/229)).
- Bars accept `stack: 'group'` and `stack: 'overlay'`. Errors for `xOffset` and `yOffset` give the `stack: 'group'` form, and breakpoint overrides can change `stack` on x and y ([#228](https://github.com/tryopendata/openchart/issues/228)).
- `@opendata-ai/openchart-engine/generation` builds a compact bar and line schema from the host's field names, decodes a model's response, attaches the rows and runs `validateSpec`. Formats for Anthropic and OpenAI follow their published rules; live checks have not been run ([#233](https://github.com/tryopendata/openchart/issues/233)).
- `inspectSpec(input, { width } | { breakpoint })` returns every leaf of a chart or layer with its effective channels, mark, transforms and columns, and a JSON Pointer to the authored source of each value ([#236](https://github.com/tryopendata/openchart/issues/236)).
- Two layers can have separate x axes with `resolve: { scale: { x: 'independent' } }`. The first layer uses the bottom axis and the second the top ([#234](https://github.com/tryopendata/openchart/issues/234)).

### Changed

- The default headline uses Schibsted Grotesk at 700 with Inter and system fallbacks. Subtitles start at 15px and axis labels at 13px. The categorical palettes and blue ramp now have separate light and dark colors.
- Rankings align measured values when space permits. Narrow figures fit labels and axes to the available width. Range labels clear line peaks and keep their displayed position on the first edit.
- Wrapped facet grids with a shared x scale draw the x axis only on the lowest panel in each column, as row facets already did. A panel above an empty slot in a ragged last row keeps its axis. Rows without an axis no longer reserve space for one, so panels sit closer together ([#219](https://github.com/tryopendata/openchart/issues/219)). Set `resolve.scale.x: "independent"` to give every panel its own axis.
- A `column` facet honors `columns` as the number of panels per row. Without it, panels stay in one row until they would fall under the 200px minimum width, then wrap. Validation reports a `columns` value on a `column` facet that isn't a positive integer, as it does for `facet` ([#218](https://github.com/tryopendata/openchart/issues/218)).
- Callouts wrap at 14 em and align their leaders with a line of text or the edge of the block. Top and bottom anchors now align to an edge. Run `migrateSpecV10` once on original v9 documents with saved callout offsets and review the [migration notices](https://github.com/tryopendata/openchart/blob/core-v10.0.0/docs/migrating-v10.md#annotations).
- Callouts pick up the color of a nearby line or area. Scatter rings leave the point visible. Numbered notes keep the marker and repeat the number beside the note.
- Reference lines default to round dots on quantitative scales and solid strokes on other scales. Horizontal labels sit at a clear end. Vertical labels share rows above the plot with narrow range labels. Automatic labels no longer cover the rule with a plate or draw a connector.
- Ranges use a neutral tint and a top-left label. Set `fillPattern: 'hatch'` for diagonal stripes. SVG draws the shading behind gridlines and marks unless the range sets `zIndex`. Canvas charts keep the previous order.
- `legend.orient` is accepted as Vega-Lite's name for `legend.position` on figures and on color and size channels, for `top`, `right` and `bottom`. Other directions, and an `orient` that contradicts `position`, are errors ([#237](https://github.com/tryopendata/openchart/issues/237)).
- Facet panels sort numbers by size, and rows without a facet value sit under a "No value" header.
- Annotations on a later layer warn that they are not drawn.
- Map errors for `points.encoding`, `lines.encoding` and overlay coordinates in `encoding` list the channels to paste onto the layer ([#231](https://github.com/tryopendata/openchart/issues/231)).
- Negative constant point sizes fail validation. They drew nothing before.
- Pages that load charts, tables and maps on demand share less JavaScript between them. In one application, a table's first load fell 25% (gzip), a map's 12% and a chart's 5%. Those loads can request more files, and chunk file names change.

### Deprecated

- The timing options in `race` still work. Write them in `playback` instead ([#230](https://github.com/tryopendata/openchart/issues/230)).

### Fixed

- Legends wrap within their frame. Crowded pie and donut labels stay on the side of their slice, with leaders pointing to the corresponding slice.
- Grouped bar values stay on their own rows. Stacked bar domains account for separate facets and playback periods.
- Waffle and parliament descriptions report the units and seats drawn. Point transitions continue from the current opacity when interrupted.
- Faceted charts no longer leave extra blank space between the bottom row's axis and the source line ([#221](https://github.com/tryopendata/openchart/issues/221)).
- A facet grid that grows to fit its panels grows to exactly the 100px panel minimum. Before this fix, panels could end up a few pixels under the minimum, and a hidden x axis still added height to every row. Auto-height browser mounts no longer add their own estimate on top of the engine's growth ([#220](https://github.com/tryopendata/openchart/issues/220)).
- Searching a paginated table announces the number of matches across all pages, not just the current page ([#216](https://github.com/tryopendata/openchart/issues/216)).
- Annotation edits target the active breakpoint override. Moving a label out of a row preserves its dropped position. Dragging a shaded range moves its label and keeps the interval fixed.
- `compileChart` renders the complete layer. Shared axes align categories, band centers and temporal positions. Prepared observations are reused during measurement, including independent y layouts.
- Validation identifies the original field for inherited and overridden errors. Reference lines require one coordinate. Recommendation inputs are checked before composing charts.
- Chart mounts keep the accepted rows and sequence when an edit fails. Resizing and exporting continue to use those rows. A rejected edit also preserves reader pins.
- Shared quantitative keys use the same values as their marks. Independent facet scales omit the corresponding figure key. Accessibility tables include observations from later layers.
- Playback preserves category ranks and resolves tooltip values and legend toggles against the active frame.
- The calendar color key, sized text marks and the sparkline trend color skip missing values instead of reading them as 0.
- `timeUnit` on a channel in a tooltip list is applied. It was accepted and ignored.
- A table column written with `field` and `title` gets an error that carries the corrected column, with `key` and `label` ([#232](https://github.com/tryopendata/openchart/issues/232)).
- Stack totals in facet tooltips cover one panel instead of all of them.
- Marks removed on an update fade out in their own facet panel.
- Edit mode: a highlight queued during a drag on a sequence-bound chart survives a later theme change, the chart fits a host whose height changed and returned during a drag, and a press after a lost release no longer emits a stale edit.
- The map's accessible table lists point sizes when points have no color field.
- Conditional `encoding.size` draws on point and beeswarm marks, a breakpoint `size.field` replaces a base condition, and beeswarms use `mark.size` and constant sizes.
- Timed `circle` charts play when color is categorical or `encoding.key` differs from the y field. They stayed on the last period.
- Updating a faceted chart moves each panel's marks and labels from their own last position. Panels that shared mark keys could settle on another panel's values.
- Category bars with `stack: 'normalize'` on the category channel show a Total tooltip row, because they stack from zero.
- `stack` on the binned axis of a bar chart no longer stretches that axis.

## [10.0.0-rc.4] - 2026-12-23

### Added

- Aggregates `variancep`, `stdevp`, `sampleVariance` and `sampleStdev` name their divisor. The sample forms are null below two values. `variance` and `stdev` keep their population values ([#225](https://github.com/tryopendata/openchart/issues/225)).
- `timeUnit` takes `week: 'iso' | 'sunday'`, and the channel shorthand accepts `{ unit, week, utc, output }`. Omitting `week` changes nothing ([#226](https://github.com/tryopendata/openchart/issues/226)).
- Layered specs can use `facet`, `row` or `column`. Every layer draws in each panel, and `resolve.scale.x` and `resolve.scale.y` control sharing between panels ([#224](https://github.com/tryopendata/openchart/issues/224)).
- `migrateRaceTiming` moves a saved race's timing options from `race` to `playback` on a copy ([#230](https://github.com/tryopendata/openchart/issues/230)).
- `sizeUnit: 'area'` on point and beeswarm marks and on `encoding.size` takes sizes in px², including Vega-Lite's numbers ([#227](https://github.com/tryopendata/openchart/issues/227)).
- `migrateCircleMarks` rewrites saved `circle` marks as `lollipop` on a copy and adds the axis and legend settings that keep the drawing the same ([#229](https://github.com/tryopendata/openchart/issues/229)).
- `lollipop` accepts `encoding.time`, as `circle` does ([#229](https://github.com/tryopendata/openchart/issues/229)).
- Bars accept `stack: 'group'` and `stack: 'overlay'`. Errors for `xOffset` and `yOffset` give the `stack: 'group'` form, and breakpoint overrides can change `stack` on x and y ([#228](https://github.com/tryopendata/openchart/issues/228)).
- `@opendata-ai/openchart-engine/generation` builds a compact bar and line schema from the host's field names, decodes a model's response, attaches the rows and runs `validateSpec`. Formats for Anthropic and OpenAI follow their published rules; live checks have not been run ([#233](https://github.com/tryopendata/openchart/issues/233)).
- `inspectSpec(input, { width } | { breakpoint })` returns every leaf of a chart or layer with its effective channels, mark, transforms and columns, and a JSON Pointer to the authored source of each value ([#236](https://github.com/tryopendata/openchart/issues/236)).
- Two layers can have separate x axes with `resolve: { scale: { x: 'independent' } }`. The first layer uses the bottom axis and the second the top ([#234](https://github.com/tryopendata/openchart/issues/234)).

### Changed

- `legend.orient` is accepted as Vega-Lite's name for `legend.position` on figures and on color and size channels, for `top`, `right` and `bottom`. Other directions, and an `orient` that contradicts `position`, are errors ([#237](https://github.com/tryopendata/openchart/issues/237)).
- Facet panels sort numbers by size, and rows without a facet value sit under a "No value" header.
- Annotations on a later layer warn that they are not drawn.
- Map errors for `points.encoding`, `lines.encoding` and overlay coordinates in `encoding` list the channels to paste onto the layer ([#231](https://github.com/tryopendata/openchart/issues/231)).
- Negative constant point sizes fail validation. They drew nothing before.
- Pages that load charts, tables and maps on demand share less JavaScript between them. In one application, a table's first load fell 25% (gzip), a map's 12% and a chart's 5%. Those loads can request more files, and chunk file names change.

### Deprecated

- The timing options in `race` still work. Write them in `playback` instead ([#230](https://github.com/tryopendata/openchart/issues/230)).

### Fixed

- The calendar color key, sized text marks and the sparkline trend color skip missing values instead of reading them as 0.
- `timeUnit` on a channel in a tooltip list is applied. It was accepted and ignored.
- A table column written with `field` and `title` gets an error that carries the corrected column, with `key` and `label` ([#232](https://github.com/tryopendata/openchart/issues/232)).
- Stack totals in facet tooltips cover one panel instead of all of them.
- Marks removed on an update fade out in their own facet panel.
- Edit mode: a highlight queued during a drag on a sequence-bound chart survives a later theme change, the chart fits a host whose height changed and returned during a drag, and a press after a lost release no longer emits a stale edit.
- The map's accessible table lists point sizes when points have no color field.
- Conditional `encoding.size` draws on point and beeswarm marks, a breakpoint `size.field` replaces a base condition, and beeswarms use `mark.size` and constant sizes.
- Timed `circle` charts play when color is categorical or `encoding.key` differs from the y field. They stayed on the last period.
- Updating a faceted chart moves each panel's marks and labels from their own last position. Panels that shared mark keys could settle on another panel's values.
- Category bars with `stack: 'normalize'` on the category channel show a Total tooltip row, because they stack from zero.
- `stack` on the binned axis of a bar chart no longer stretches that axis.

See the [v10 migration guide](https://github.com/tryopendata/openchart/blob/core-v10.0.0-rc.4/docs/migrating-v10.md) before upgrading saved figures.

## [10.0.0-rc.3] - 2026-12-21

### Breaking changes

- `validateSpec` returns the original document in `spec` after `valid` succeeds. The `normalized` property is removed. Use `ChartInput`, `LayerInput` and `VizInput` for wrapped rows, inferred types and inherited layers. Family guards on unknown records only identify the discriminator.
- Inline measures now group observations. Sorts use the records left by authored transforms. Check totals, bin edges, category order, and any field consumed after grouping. The compiler rejects ambiguous aggregate bars, unsupported intervals, incompatible scales, invalid window offsets and multi-mark faceted layers.
- Scatter fits require `mark.trendline: true` or a configuration object. Bar fill opacity multiplies the existing paint alpha and mark opacity. Channel legends hide independently.
- `registerChartRenderer` accepts reachable keys and returns a disposer. `clearRenderers` clears overrides and retains built-ins. Ordinary warnings recur on the next operation, even when the callback is reused.

### Changed

- Callouts wrap at 14 em and align their leaders with a line of text or the edge of the block. Top and bottom anchors now align to an edge. Run `migrateSpecV10` once on original v9 documents with saved callout offsets and review the [migration notices](https://github.com/tryopendata/openchart/blob/core-v10.0.0-rc.3/docs/migrating-v10.md#annotations).
- Callouts pick up the color of a nearby line or area. Scatter rings leave the point visible. Numbered notes keep the marker and repeat the number beside the note.
- Reference lines default to round dots on quantitative scales and solid strokes on other scales. Horizontal labels sit at a clear end. Vertical labels share rows above the plot with narrow range labels. Automatic labels no longer cover the rule with a plate or draw a connector.
- Ranges use a neutral tint and a top-left label. Set `fillPattern: 'hatch'` for diagonal stripes. SVG draws the shading behind gridlines and marks unless the range sets `zIndex`. Canvas charts keep the previous order.

### Fixed

- Annotation edits target the active breakpoint override. Moving a label out of a row preserves its dropped position. Dragging a shaded range moves its label and keeps the interval fixed.
- `compileChart` renders the complete layer. Shared axes align categories, band centers and temporal positions. Prepared observations are reused during measurement, including independent y layouts.
- Validation identifies the original field for inherited and overridden errors. Reference lines require one coordinate. Recommendation inputs are checked before composing charts.
- Chart mounts keep the accepted rows and sequence when an edit fails. Resizing and exporting continue to use those rows. A rejected edit also preserves reader pins.
- Shared quantitative keys use the same values as their marks. Independent facet scales omit the corresponding figure key. Accessibility tables include observations from later layers.
- Playback preserves category ranks and resolves tooltip values and legend toggles against the active frame.

See the [v10 migration guide](https://github.com/tryopendata/openchart/blob/core-v10.0.0-rc.3/docs/migrating-v10.md) before upgrading saved figures.

## [10.0.0-rc.2] - 2026-12-19

The second v10 release candidate. Install it with `npm install --save-exact @opendata-ai/openchart-react@10.0.0-rc.2` (or the package you use). The `next` tag tracks prereleases. The `latest` tag stays on v9.

### Changed

- Wrapped facet grids with a shared x scale draw the x axis only on the lowest panel in each column, as row facets already did. A panel above an empty slot in a ragged last row keeps its axis. Rows without an axis no longer reserve space for one, so panels sit closer together ([#219](https://github.com/tryopendata/openchart/issues/219)). Set `resolve.scale.x: "independent"` to give every panel its own axis.
- A `column` facet honors `columns` as the number of panels per row. Without it, panels stay in one row until they would fall under the 200px minimum width, then wrap. Validation reports a `columns` value on a `column` facet that isn't a positive integer, as it does for `facet` ([#218](https://github.com/tryopendata/openchart/issues/218)).

### Fixed

- Faceted charts no longer leave extra blank space between the bottom row's axis and the source line ([#221](https://github.com/tryopendata/openchart/issues/221)).
- A facet grid that grows to fit its panels grows to exactly the 100px panel minimum. Before this fix, panels could end up a few pixels under the minimum, and a hidden x axis still added height to every row. Auto-height browser mounts no longer add their own estimate on top of the engine's growth ([#220](https://github.com/tryopendata/openchart/issues/220)).
- Searching a paginated table announces the number of matches across all pages, not just the current page ([#216](https://github.com/tryopendata/openchart/issues/216)).

## [10.0.0-rc.1] - 2026-12-17

This is the first v10 release candidate. Install the same version of each OpenChart package you use, for example `npm install --save-exact @opendata-ai/openchart-react@10.0.0-rc.1`. The `next` tag tracks prereleases. The `latest` tag stays on v9.

### Breaking changes

- Upgrade the OpenChart packages you use together. The [v10 migration guide](https://github.com/tryopendata/openchart/blob/core-v10.0.0-rc.1/docs/migrating-v10.md) covers the 25 retired root exports, the import audit and the supported layout and geometry APIs.
- Validation now reports unrecognized fields and invalid values at their authored paths. Run `migrateSpecV9` on copies of saved documents and review its proposed repairs.
- Standalone image exports refuse unresolved page colors with `UNRESOLVED_PAINT`. Provide concrete colors or a fallback inside `var()`. Invalid option theme leaves fall back individually and can report diagnostics.

### Added

- Publishers can set [CSS variables](https://github.com/tryopendata/openchart/blob/core-v10.0.0-rc.1/docs/theme-roles.md) on an ancestor and pass the same resolved defaults to headless renders through `hostTheme`. Live instances observe class, style and data changes. Call `refreshTheme()` after changing stylesheet rules.
- React, Vue and Svelte apply theme changes in place and retain the last accepted view through rejected updates. React supports `onInvalidSpec` for editors that handle rejections.

### Changed

- The default headline uses Schibsted Grotesk at 700 with Inter and system fallbacks. Subtitles start at 15px and axis labels at 13px. The categorical palettes and blue ramp now have separate light and dark colors.
- Rankings align measured values when space permits. Narrow figures fit labels and axes to the available width. Range labels clear line peaks and keep their displayed position on the first edit.

### Fixed

- Legends wrap within their frame. Crowded pie and donut labels stay on the side of their slice, with leaders pointing to the corresponding slice.
- Grouped bar values stay on their own rows. Stacked bar domains account for separate facets and playback periods.
- Waffle and parliament descriptions report the units and seats drawn. Point transitions continue from the current opacity when interrupted.

## [9.18.1] - 2026-12-17

### Fixed

- Map descriptions now distinguish the regions drawn from the regions with color data. A map of 51 regions with values for two reports both counts, even when an inset repeats a region ([#212](https://github.com/tryopendata/openchart/issues/212)).
- Tables keep the totals label visible when the first column has a sum. Long labels wrap above the sums in the live table and in SVG and PNG exports ([#213](https://github.com/tryopendata/openchart/issues/213)).
- Clicking a chart mark to place a text annotation keeps the editor focused so you can type immediately ([#214](https://github.com/tryopendata/openchart/issues/214)).

## [9.18.0] - 2026-12-15

### Added

- [Chart sequences](https://openchart.steamfield.io/docs/behavior/sequences/) let readers play, pause, replay and scrub through timed views of an SVG line chart. Use a separate `SequenceSpec` to highlight series, zoom the axes and reveal annotations without changing the base chart. Version 1 supports a single panel with a time axis, a linear y-axis and series identified by color (#210).
- Import `chartSequence` from `@opendata-ai/openchart-vanilla/sequence` to attach a sequence to a chart. React, Vue and Svelte also accept `sequence` and `onSequenceDiagnostic`. Step navigation remains available with reduced motion.
- Validate and prepare sequences without a browser using `sequenceCapability`, `validateSequence` and `prepareSequence`. Export a settled step with `renderSequenceStepSVG` from `@opendata-ai/openchart-vanilla/static`. The core package includes the [sequence JSON schema](https://github.com/tryopendata/openchart/blob/core-v9.18.0/packages/core/schema/sequence.schema.json).
- Maps can [zoom from the world to city districts](https://openchart.steamfield.io/docs/behavior/sequences/#from-the-world-to-austins-council-districts). Set `geo.zoom.maxZoom` above 40 to raise the focus limit. Deep zooms keep the destination in view as the camera moves.

### Fixed

- Map tooltips remain accessible when the pointer crosses a larger region into a district inside it. Returning to the full map works after manual zoom and during a resize. Turning on reduced motion ends an active camera move at its destination.

## [9.17.0] - 2026-12-11

### Added

- Map specs take a `lines` layer for flows between regions or coordinates. Tapered lines show direction, and width can show volume. Add arrowheads, bundle arcs leaving the same place, or label the destinations. Flows draw on at entrance and can morph on update (#192).

### Fixed

- An auto-height chart (no `height` on the spec or the host) keeps growing with its chrome after two quick `update()` calls with explicit heights, as a drag that sets the height every frame makes. Before, a resize delivered 16 ms late could report the height from before the second render, the chart took it for a host resize and drew every later auto-height update at 400px until it was remounted. `observeResize`, which every mount except the race uses, now measures the host's content box when it calls back instead of passing on the observer's saved entry (#209).

## [9.16.1] - 2026-12-10

### Fixed

- A chart host with its own height and a smaller `min-height` (`height: 500px; min-height: 300px`, or a stretched flex or grid item) keeps its full height on `setTheme`, `update` and resize instead of dropping to the `min-height`. A `box-sizing: border-box` host's `min-height` no longer counts its padding and border as chart height. Maps got the same fix in 9.16.0.
- Chart, layer and race specs reject a non-positive or non-finite `width` or `height` with a validation error at `/width` or `/height` (or the layer's own path), as map and tile map specs do. Previously a `width: 0` or `height: -1` compiled silently.
- Graph attribution footers wrap with the same text measurement that sized them, so at narrow widths a multi-line brand no longer overflows its box and clips its last line.

## [9.16.0] - 2026-12-10

### Added

- Map (`type: 'map'`) and tile map (`type: 'tilemap'`) specs take `width`, `height` and `chromeLayout`, the same fields chart specs have. An authored size overrides the host's size in `createChart`, `compileGeoMap`, `compileTileMap`, playback maps and static SVG/PNG export, so a map keeps its height wherever the spec goes. With the default `chromeLayout`, the figure is exactly `height` tall; `'grow'` adds the title, subtitle and source on top. The map projection fits and centres in the box without stretching, and tile maps keep square tiles and pad the extra space. Playback controls sit below the authored height, as they do for charts. A non-positive or non-finite `width` or `height` is a validation error at `/width` or `/height`. Specs without these fields render exactly as before (#208).

### Fixed

- A visualization inside a CSS-transformed ancestor (`transform: scale(…)`, a zoomable canvas, a slide thumbnail) lays out at its host's layout size instead of its on-screen size, so the same host draws the same SVG at every ancestor scale. Every mount (chart, layer, map, tile map, bar list, sankey, table, graph, race) measures its host through one shared helper that keeps fractional pixels, and tables no longer drop to their compact layout under a scaled ancestor. Tooltips, the inline text editor, series search, you-draw-it controls, map zoom controls and pointer hit testing land on their marks at any scale. `TooltipManager.show(x, y)` takes screen-pixel offsets from the container's border box, as it effectively did before at scale 1 (#207).

## [9.15.1] - 2026-12-09

### Fixed

- A map's size key picks its corner by the regions' outlines and the point symbols, not the regions' bounding boxes, so a corner over open water inside a large region counts as clear. When every corner still draws over marks, the key stays on the map at full map size, on an 80% panel instead of the 50% scrim, so the marks under it don't show through its circles. The layout flags this as `pointSizeLegend.overMarks` (#202).

## [9.15.0] - 2026-12-09

### Added

- `createChart` takes an `onWarn` option. Compile warnings from the first render, `update()`, resizes and font reloads go to it instead of the console, as does the advisory when a playback chart asks for `renderer: 'canvas'`. The React, Vue and Svelte `<Chart>` components and `useChart` take the same option. Each sink function dedupes deprecation messages on its own, so a fresh function per mount reports them again.
- `expandSpecSugar` is exported from `@opendata-ai/openchart-engine`, for hosts that validate a spec the way `compileChart` does (expand, then `validateSpec`).
- `points.color` on a geo map takes `{ value: '#c00' }` to paint every point one fixed color, with no point color key (#195).
- `legend: null` on `points.color` or `points.size` hides just that key; the other point keys and the choropleth key stay (#203).
- `scale.nice: false` on a binned map or chart color channel gives equal-interval classes over the data (or explicit) domain, like d3's `scaleQuantize`, instead of breaks on round numbers (#197).

### Changed

- `validateSpec` rejects spec colors and theme font stacks that contain `;`, `{`, `}`, `\`, `<`, `>`, `@`, `/*` or a resource function such as `url(` or `image-set(`, with `INVALID_VALUE` at the field's path. Named, hex, `rgb()`, `hsl()`, `oklch()`, `color-mix()`, `transparent`, `currentColor`, `var()` and same-document paint references such as `url(#my-gradient)` are unaffected. A spec carrying CSS in a color no longer reaches the renderers.
- `validateSpec` rejects theme sizes, weights and spacing (`borderRadius`, chrome `fontSize` and `fontWeight`, `fonts.sizes.*`, `spacing.padding`, `spacing.chromeGap`) that aren't finite numbers, with `INVALID_VALUE` at the field's path. The renderer writes these into CSS text.
- Table image cells accept `https:`, `http:`, `data:image/` and relative URLs. Any other scheme, and protocol-relative `//host` URLs, are validation errors at the row's path.
- Tooltip and graph legend swatches set their color through the element's style object rather than an HTML string, so a value the browser rejects is dropped instead of parsed.

### Fixed

- A TopoJSON map whose geometries carry no `id` now takes each id from the property `geo.idField` names, so rows join their regions and borders draw between them. Geometries that already have an id keep it, and the source object is never modified (#201).
- The `points.opacity` docs and schema give the real default, 0.85 (#196).
- A binned color scale with an authored `scale.range` draws one class per listed color. When round-number breaks can't produce that count, the classes fall back to equal intervals, so no color is dropped. Ranges from `scheme` keep their round breaks (#197).
- A map row whose key appears more than once is reported only as a duplicate (`DUPLICATE_DATA_KEYS`), not also as an unmatched key or feature (#205).
- A map's region color classes come only from rows that join a region. A row whose key matches nothing no longer moves the class breaks or the legend, in static and playback maps (#206).
- A points map with no region color no longer needs `encoding.key`, and no longer warns that every region is unmatched (#194).
- Map alt text counts the regions drawn, so features the projection drops are left out and a region repeated in an inset counts once (#204).
- Clicking a map region fires `onMarkClick`. Hover re-raised the region on every pointer event, so the press and release landed on different nodes and no click was dispatched (#200).
- A map drawn with insets, `objectKey`, `sourcePlane` or detail layers plays its entrance animation, one sweep across every view, with declarative focus dimming included (#198).
- Empty or whitespace-only chrome text (`title: ''`, `subtitle: '   '`, `{ text: '' }`, and the same for every slot) is treated as absent and reserves no space. A table with a blank title gets the generic `Data table with N rows` caption. `brand: ''` now shows the default watermark, as an absent `brand` does (#199).

## [9.14.1] - 2026-12-08

### Changed

- A point chart with a nominal or ordinal x or y (a dot plot) no longer draws the default trend line, which fit the sort order of the categories rather than a relation in the data. `trendline: true` or a trendline config still draws it (#180).
- A map too short for its authored `geo.insets` no longer throws `GEO_INSET_SPACE`. Insets shrink to fit, down to 32px wide, as long as the main map keeps at least half the map's height, and any that still don't fit are dropped. The compile result reports each with a `GEO_INSET_SCALED` or `GEO_INSET_DROPPED` warning, and a dropped inset's regions and points are not drawn. Specs that are invalid at any size still throw (#184).

### Fixed

- `responsive.preserveEnd` no longer removes category labels from a band x axis whose labels are already rotated to fit (#179).
- A point chart with a nominal y labels every category when the labels fit the axis height, instead of every few. They thin only when they would collide (#181).
- With `responsive.preserveEnd`, the end tick label no longer runs into the previous label once it is pulled inside the chart edge at narrow widths. The previous label is dropped instead (#183).
- End-of-line series labels that stack taller than the plot no longer overlap. They drop to names only, then fall back to the legend or the series summary, and as a last resort drop the labels that don't fit (#182).

## [9.14.0] - 2026-12-08

### Added

- Geo map projections: `geo.projection` accepts `conicEqualArea`, `conicConformal`, `azimuthalEqualArea` and `naturalEarth1` beside the existing names, and an object form `{ type, center?, rotate?, parallels? }`. Insets take the same.
- GeoJSON boundaries: `geo.features` accepts a `FeatureCollection`, `Feature` or geometry as well as TopoJSON. Polygon winding in geographic coordinates is repaired by default (`geo.rewind: false` turns it off, `WINDING_REPAIRED` reports it). `toMapTopology(geojson, options)` converts once at load time and is exported from the engine and every rendering package.
- Continuous map color: `scale.type` of `linear`, `log`, `sqrt` or `pow` (with `scale.exponent`) on `encoding.color` and `points.color` draws an unclassed ramp with a gradient key. `scale.domainMin` and `scale.domainMax` fix either end.
- `scale.domainMid` centers a diverging map color scale on a chosen value, for continuous ramps and for classed scales, where it becomes a class break.
- `points.feature` places each point on the region its row names, matched through `geo.idField`, with no coordinates. Points follow their region into an inset.
- `points.shape` draws map points as `circle`, `square`, `diamond`, `triangle` or `spike`, as one name or a nominal channel that gives each category a shape. A spike's height carries the size value on a linear scale from zero.
- A Mercator inset for Puerto Rico under `albersUsa` draws and colors the territory without a dropped-feature warning.

### Changed

- With no `geo.projection`, a regional boundary file outside the United States now infers `conicEqualArea` and draws; it previously inferred `albersUsa` and drew nothing. Files inside the US envelope and files spanning more than 200 degrees of longitude infer what they did before.
- A map color channel that already set `scale.type: 'linear'`, `'sqrt'` or `'pow'` was classed and now draws a continuous ramp. `scale.type: 'log'` over a zero or negative value or bound is a validation error.
- `quantize` map color scales read `scale.domainMin` and `scale.domainMax`, which they ignored. A bound that cannot apply is skipped with a `SCALE_BOUND_IGNORED` or `SCALE_DOMAIN_EXCLUDES_DATA` warning.
- A quantitative `points.color` with an authored `quantize` or `threshold` scale now uses it; it was always classed by quantile.
- A map color scale type that maps cannot draw (such as `ordinal`) falls back to the default classing with a `SCALE_TYPE_IGNORED` warning, and `scale.clamp` on map color reports `SCALE_CLAMP_IGNORED` in dev mode.
- Types: `GeoMapPointsLayer.longitude` and `latitude` are optional (one of coordinates or `feature` is required), and `geo.projection` is typed `GeoMapProjectionSpec`, a name or the object form.

### Fixed

- A coordinate point that the main projection drops and an inset draws through `pointIds` no longer warns `POINT_NULL_PROJECTION`, and it is counted in the alt text and listed in the data table.

## [9.13.0] - 2026-12-06

### Added

- `select(ref, { focus: false })` selects a chart element without moving focus, on the vanilla chart and the React, Vue and Svelte handles. Controlled `selectedElement` updates in the adapters use it, so they no longer take focus from the host page (#177).

### Fixed

- Under a color highlight, the responsive series summary now lists only the highlighted series; muted series stay identified by the legend. The summary reserves only the space its rows use, returning unused height to the plot (#176).
- Programmatic `chart.select(ref)` focuses the chart without scrolling the page (#177).
- Inline y-axis tick labels keep their 6px gridline offset through animated updates, including entering and exiting ticks (#178).

## [9.12.0] - 2026-12-05

### Added

- `encoding.order` sets area stack order with `{ field, type?, sort? }`. Direct use on other marks fails validation at `/encoding/order`; an order inherited by a non-area layer child is ignored. `migrateSpecV8` still strips it.
- With no explicit `encoding.order`, `color.highlight` puts highlighted stacked-area series first at the baseline in first-seen order, except for `stack: 'center'`. Highlight and order changes crossfade the stack.
- The `area.stacked-flat` design diagnostic warns when every series and the total vary by less than 10% of the y-axis extent.
- Live charts announce edit-mode selections through a polite live region, including “Selected Title” and “Selection cleared”, and mark the selected element with `data-selected="true"`, as table cells already are (#157).
- WebP export: `chart.export('webp')` on chart, bar list, geo map, sankey and tile map instances, and a standalone `exportWEBP`. It keeps transparency like PNG and takes `quality` from 0 to 1 (default 0.92). In browsers whose canvas cannot encode WebP, such as Safari, it rejects with the exported `ExportFormatUnsupportedError` (`format`, `received`) instead of returning a PNG labeled as WebP; PNG and JPG export check the returned type the same way. `LossyExportOptions` holds the `quality` option that `JPGExportOptions` and `WEBPExportOptions` now alias.
- `theme.colors.defaultSequential` selects a named ramp from the merged sequential palettes for chart scales and legends, geo map choropleths and legends, tile map colors and legends, graph colors and table heatmaps. Unknown names fall back to the first ramp; dark mode keeps the selected key.

### Changed

- Multi-series stacked areas label bands by name at the last x by default, falling back to a legend when the label column is too wide or tall. Highlighted stacks label only highlighted series. Set `endpointLabels: false` to opt out; migrated v8 specs also get the new default (#171).
- Overlapping areas (`stack: false` or `null`, without `y2`) draw lines only for three or more series, a flat 0.12 fill for two and a gradient for one. With highlights, muted series have no fill, one highlighted series keeps a gradient and two or more get flat 0.12 fills. Per-series overlap gradients are gone; set `markDef.fill` or `markDef.fillOpacity` to override the defaults. `y2` interval bands are unchanged.
- SVG roots use an unlabeled `role="group"` and an artwork group, `.oc-graphic[role="img"][aria-label]`, with links and interactive controls outside it. Tests querying the root SVG with `getByRole('img')` should target `.oc-graphic` (#172).
- When `timeUnit.utc` is unset, it defaults to UTC if every usable field value is date-only ISO text such as `2024`, `2024-03` or `2024-03-15`, matching the axis. Datetimes, Date objects and numbers stay local. Set `utc: false` to use local time (#164, #174).
- Unset refline and text annotation `opacity` no longer resolves to 0.8 and 1 respectively. Authored opacity applies once to the whole annotation (#173).
- Chart chrome uses proportional figures (`font-variant-numeric: normal`); numeric text such as ticks, value labels, legends, table cells and metric values keeps tabular figures. Custom `MeasureTextFn` implementations can accept an optional fifth numeric-variant argument (#167).
- Live tables use `border-collapse: separate`, so row rules fade and slide with their rows during entrance animation.
- `checkPaletteDistinguishability` now measures simulated colors with CIE76 Delta E in Lab and defaults to 15, a screening heuristic for small categorical marks. Explicitly passing `30`, the old `minDistance` default, produces a much stricter check. The library's own palettes now fail combinations that previously passed; callers must retune explicit sRGB-distance thresholds (#162).
- At the default threshold, light strokes pass deuteranopia and dark strokes pass tritanopia; the remaining array/deficiency combinations fail. Palette colors are unchanged. See the [nearest pairs and calibration evidence](docs/design-system.md#categorical-palette).

### Fixed

- Refline and text annotations honor authored `opacity` (#173).
- SVG graphics contain no focusable elements, including after keyboard navigation is wired on charts, races, tables, sankeys, maps, tile maps and bar lists (#172).
- Clicking the table column shown as sorted flips its direction. With a default sort, the cycle returns to “Default order” without an unsorted state, and announcements use the column label (#170).
- Integer year columns whose name or label matches `/year/i` render `2015` instead of `2,015` (#168).
- Editable charts emit no `<style>` element or inline `style` attributes (#169).
- Static SVG tables match live tables within 1px on WebKit, including totals rows; cards with totals draw one rule (#155).
- Static PNGs draw Inter hyphens in titles at proportional width and measure numeric text as drawn (#167).
- Stacked-area endpoint labels stay inside the viewBox (#171).
- Color-blindness simulation uses the Machado, Oliveira & Fernandes (2009) severity-1.0 matrices in linear RGB, correcting red/green simulations. Invalid colors return unchanged; palette checks reject unresolvable colors and unsupported types (#162).
- The `wire` and `terminal` presets use 12px axis ticks and pass the library's `type.small-axis` diagnostic (#163).
- Supplied export fonts accept variable-font weight ranges such as `'100 900'`, embed each used face once with its range, and cover every used weight inside it. Matching single weights take precedence, then narrower overlapping ranges. CSS rules emit widest ranges first and single weights last. Invalid weights fall back to 400.

## [9.11.0] - 2026-12-04

### Added

- `timeUnit` transforms take `utc: true` to read offset-less ISO text as UTC and take components with UTC getters, so a date like `2024-01-01` no longer shifts a period in negative-offset time zones (#174). `output: 'start'` returns the period's first day as ISO date text for truncating units, and the new units `yearquarter` and `yearweek` group by quarter and by week. Defaults are unchanged.
- A `downsample` transform (`{ downsample: { points, x, y, groupby? } }`) thins each series to `points` rows with Largest-Triangle-Three-Buckets, keeping the first, last and peak points, per group and per `y` field, in input order.
- The `window` transform takes `frame: [before, after]` (rows; `null` is unbounded; default `[null, 0]`) and the frame aggregates `mean`, `sum`, `min`, `max` and `count`.

### Fixed

- Window transforms parse sort keys once per row and look up rank ties in a map, so a 20,000-row partitioned window runs in about 19 ms instead of 185 ms, with identical output.

## [9.10.0] - 2026-12-02

### Added

- Browser-free `renderStaticPNG` and font-backed `createFontMeasure` in the opt-in `@opendata-ai/openchart-vanilla/static-png` entry, using supplied WOFF2, WOFF, TTF or OTF bytes, including variable weights. Install its optional peers for WASM PNG rendering of charts, tables and geo maps; the SVG-only `./static` entry needs none of them. Missing peers produce typed errors with install commands.

## [9.7.1] - 2026-12-01

Fixes for pie mark data, priority-table disclosures and reader pins, plus review fixes for the 9.7.0 theme work.

### Changed

- The chrome alignment field is now `align` (`theme.chrome.<element>.align`), and the type is `ChromeAlign`. `textAlign` and `ChromeTextAlign`, added in 9.7.0, are removed with no alias; an authored `textAlign` is ignored. Rename it to `align`.
- An explicit `ThemeLogo.width` is used as authored, with the image letterboxed inside `width` by `height`. Before, a PNG or SVG source's intrinsic aspect ratio overrode it. Without `width`, the aspect ratio still sets it.
- Sparkline end labels of 1,000 or more format through the library's locale number format, so they match table cells: negatives use the minus sign `−` in every locale.
- The single-import budget for `createGraph` is raised for the chrome measurement and font watch the graph mount now uses.

### Fixed

- Pie and donut arc marks carry the slice they draw in `mark.data`: a category spread over several rows gets its summed value, and the pooled Other slice gets an `Other` row and key, where before both held the first source row (#160).
- An open "More" disclosure in a priority (mobile) table stays open when opening it grows the container, and reopens on the same row after a width change re-renders the table, including after the table widens out of priority mode and narrows again. A reader's close is kept too, and a focused "More" summary keeps focus through the re-render (#158).
- Reader pins on a folded or multi-series line now identify their series, so pinning the same x on two series makes two pins instead of one. Point overlays and isolated area observations are qualified the same way (#152).
- Malformed `colors.sequential` and `colors.diverging` ramps (not an array, or a stop that is neither a color nor a `{ light, dark }` pair) no longer throw: specs report a validation error at the stop's path, including inside layers, and mount-option themes drop the bad input with a warning. Valid stops in a ramp are kept; a ramp with none left falls back to the default ramp of that name.
- `locale` and `theme.locale` inside layer leaves are validated, with `/layer/<i>` paths.
- `formatRawNumber()` uses the locale's minus sign outside en-US.
- Chrome-only webfonts (a title font the body never uses) are requested with `document.fonts.load`, so charts re-lay out when they arrive instead of keeping fallback-font line breaks. Readiness is checked per weight, so a loaded regular face no longer hides an unloaded bold title face, and a face that fails to load is reported with `console.warn` before the re-layout.
- Table and graph headers measure chrome text in the font they draw, and re-lay out when a chrome font loads, so a top logo's header is sized for the real line count.
- Map `setTheme` keeps an open tooltip and hover on features and symbol points, along with keyboard focus and the zoomed camera.
- Table `update()` measures chrome text with the updated spec's font family.
- React and Vue `Chart`, `DataTable` and `GeoMap` compare themes structurally, so an inline theme object re-created on every render no longer calls `setTheme` each time.

## [9.7.0] - 2026-12-01

Themes can set the chrome title font, alignment, a source prefix and a logo, format numbers and dates in nine locales, pair continuous ramps for dark mode, and change in place with `setTheme`.

### Added

- `ThemeConfig.locale` and `spec.locale` (on every spec type, overriding the theme) format numbers and dates in `en-US`, `en-GB`, `de-DE`, `fr-FR`, `es-ES`, `pt-BR`, `pt-PT`, `it-IT` or `nl-NL`. Axes, tooltips, data labels, tables, legends, endpoint labels, readers, maps, map playback, races, sankeys and graphs use it, and label fitting measures the localized text. A locale swaps symbols, never precision: output is the en-US output with the locale's separators. Alt text stays English. An unsupported or empty locale falls back to en-US and reports a warning through `onWarn`.
- `SUPPORTED_LOCALES`, `SupportedLocale`, `isSupportedLocale()` and `matchLocale()` (which also accepts bare languages such as `de`), and `formatRawNumber()` for full-precision values in a locale.
- Chrome elements accept `fontFamily`, `textAlign` (`left`, `center` or `right`) and, for the source, a display `prefix` that leaves the authored text unchanged. Every renderer, static output and export paints them; chrome measures in the family it paints.
- `ThemeConfig.logo` places a `ThemeLogo` (`src` as a PNG or SVG data URL, `height`, optional `width`, `position` and `alt`) in a corner of charts, tables, maps and graphs; `null` clears an inherited logo and a spec's `chrome.logo: false` hides it. A logo with any other source, or a non-positive height, is a validation error. `isSafeLogoSource()` checks a source.
- Sequential and diverging palettes accept `{ light, dark }` stop pairs, resolved for the current mode like categorical pairs.
- Chart, table and map instances gain `setTheme({ theme, darkMode })`, which restyles in place without replaying the entrance and keeps selection, focus, open tooltips, drags and table search. React, Vue and Svelte components use it when `theme` or `darkMode` changes instead of recreating the chart.
- Mounts re-lay out once when a chrome font family (a title font, for example) finishes loading, as they already did for the body font.

### Changed

- Single-import bundle budgets for `createTable`, `createSankey`, `createBarList` and the React and Vue Sankey and DataTable wrappers are raised for the locale definitions and chrome code those entries use.

## [9.6.1] - 2026-11-30

### Fixed

- `replayEntrance()` under reduced motion now matches a first entrance: the root keeps `oc-animate`, nothing animates, and it settles at once (#156).

## [9.6.0] - 2026-11-30

Charts can play their entrance again on demand, and endpoint labels select their series.

### Added

- `ChartInstance.replayEntrance()` replays the current chart's entrance in any interaction mode, keeping selection and the armed placement tool. Disabled entrances and playback specs are unchanged; reduced motion settles immediately.
- Line and area endpoint labels select their series in select and edit modes, including muted series.

## [9.5.0] - 2026-11-30

Charts can select axes and series, switch interaction modes in place, and place annotations with a mouse, touch or keyboard. Categorical y axes now read top to bottom.

### Added

- In `interaction: 'select'` or `'edit'`, clicking an axis or data mark selects its axis or series through `onSelect`. `ElementRef` gains `axis` and `series` variants, with `elementRef.axis()` and `elementRef.series()` constructors; `select()` accepts both. Reader tooltips, crosshairs and legend toggles still work.
- `ChartInstance.setInteraction(mode)` switches between read, select and edit without remounting or replaying the entrance, keeping reader visibility and highlight state. `getInteraction()` returns the current mode.
- `selectionColor` sets the selection outline color in select and edit modes, defaulting to the theme's first categorical color.
- `setPlacementTool(tool)` arms a one-shot `AnnotationPlacementTool` (`text`, `range` or `refline`) in edit mode; `getPlacementTool()` returns it. Click, drag or tap to place, or use arrow keys and Enter; Shift moves five steps and Escape cancels. A committed placement emits one `add` through `onEdit`. `onPlacementToolChange` reports completion, Escape disarming and leaving edit mode, so tool buttons can follow the armed state.
- Annotations accept `responsive: 'hide'` to omit the note, marker and footnote below 400px. Above that width it follows the default responsive behavior; `responsive: false` still keeps a note visible.
- `ChromeText.href` links chrome text such as the source to an absolute `http:`, `https:` or `mailto:` URL, opening in a new tab. In select and edit modes, clicking chart chrome selects it instead of navigating. SVG exports retain the link.
- `a11y.description` on `TableSpec` and `GeoMapSpec` accepts an author-written description through `A11yDescriptionConfig`. Tables expose it to screen readers and use it as the SVG export label; maps use it instead of generated alt text.

### Changed

- React, Vue and Svelte `Chart` components switch `interaction` in place instead of recreating the chart. Adding or removing edit or selection handlers also updates the inferred mode in place when `interaction` is omitted.
- A categorical (band or point) `y` axis now draws its first domain value at the top, matching Vega-Lite (#154). Data order reads top to bottom and `sort: '-x'` puts the largest bar first; heatmap rows, dot plots, dumbbells, beeswarm lanes and mirrored bars follow. Specs that used `sort: 'x'` to put the largest bar on top now need `sort: '-x'`, and an explicit order array lists rows top first (a population pyramid lists the oldest group first). `scale.reverse: true` restores bottom-to-top. Range annotations on a categorical y cover both named rows in either `y1`/`y2` order.
- With `encoding.color.highlight`, endpoint labels on line and area charts name every series. Muted series use the theme's axis ink, are placed after the highlighted labels and are dropped first when the column is crowded. `labels.highlightedOnly: true` restores highlighted-only naming. Legend visibility and the `endpointLabels.maxSeries` cutoff are unchanged.

## [9.4.0] - 2026-11-30

Axes can fix one end of their domain and space their ticks by a step, highlight gets its own muted color, and exports can embed fonts the page loaded from anywhere.

### Added

- `scale.domainMin` and `scale.domainMax` fix one end of a quantitative scale while the other end still fits the data. Validation rejects either one together with `domain`.
- `axis.tickStep` spaces ticks by a distance: a number in data units on a quantitative axis, or `{ interval, step }` on a temporal axis (`interval` is one of `year`, `quarter`, `month`, `week`, `day`, `hour`, `minute`). `values` wins over `tickStep`, which wins over `tickCount`. `TimeTickInterval` and `TimeTickStep` are exported.
- `axis.labelPrefix` puts text before every tick label, and `labelPrefix` and `labelSuffix` now also wrap that channel's values in tooltips.
- `theme.colors.muted` sets the color highlight gives to values it mutes (light default `#d4d4d8`). An explicit `scale.range` palette is now honored together with `highlight`.
- `labels.highlightedOnly` on bars and columns labels only the values named in `encoding.color.highlight`. Endpoint labels already skip muted series.
- A partial color `domain` is completed with the categories found in the data, in data order, so the legend and colors cover every series.
- `labels.prefix` and `labels.suffix` apply to arc (pie and donut) labels, and endpoint label values take their own `prefix` and `suffix`.
- `ChartLayout.unplacedAnnotations` lists the spec indices of annotations whose anchor does not resolve on the chart's scales. Two design diagnostics report authoring problems: `annotations.unplaced` for those annotations and `data.outside-domain` for observations outside a fixed domain.
- Exports take `fonts: ExportFont[]` (family, weight, style and the font bytes), used for SVG and PNG; a supplied face wins over one found in the page. `onFontWarning` is called once per font the export uses but cannot embed, with a reason of `no-source`, `fetch-failed` or `unsupported-source`. `embedFonts` is exported. ([#147](https://github.com/tryopendata/openchart/issues/147))

### Fixed

- `mark.innerRadius` is honored: a value below 1 is a fraction of the outer radius and 1 or more is pixels. Any value above 0 used to give a 0.6 hole. ([#146](https://github.com/tryopendata/openchart/issues/146))
- Pie and donut labels reserve their own width on each side, so left-hand labels are no longer offset by their width and a half-sweep donut no longer clips them. When the labels would leave the pie too small, they are dropped and the legend returns. ([#151](https://github.com/tryopendata/openchart/issues/151))
- A donut's center label fits its hole: the value shrinks down to 11px, the subtitle is dropped when it does not fit, and the label is omitted when the value still does not fit.
- Font embedding reads any `@font-face` source, including `blob:` and `data:` URLs and any `url()` declared as `format('woff')` or `format('woff2')`, and no longer swallows fetch failures. ([#147](https://github.com/tryopendata/openchart/issues/147))
- The embedded `@font-face` rule escapes the family name and quotes the source URL, so a quote or parenthesis cannot break the exported SVG. ([#148](https://github.com/tryopendata/openchart/issues/148))
- `validateSpec` accepts `encoding.color: { value }`, which the types and `compileChart` already accepted, and rejects a non-string value. ([#153](https://github.com/tryopendata/openchart/issues/153))

## [9.3.0] - 2026-11-29

Tables can now be exported as images and selected column by column. `renderStaticSVG` draws a table spec with no browser, and a mounted table's `export('svg')` and `export('png')` give an image of what the reader sees, images included.

### Added

- `renderStaticSVG` accepts a `TableSpec`. The table is compiled at `width` and drawn as plain SVG with the live table's density and phone layout: the priority and cards layouts draw the priority 1 columns, and text wider than its cell ends in an ellipsis. `StaticRenderOptions.table` picks the `sort`, `search` and `page` to draw; the default is the spec's sort and the first page. `renderTableSVG` and `resolveTablePresentation` are exported for custom rendering.
- `TableInstance.export('svg' | 'png', options)` draws the table's current view, or the initial one with `state: 'initial'`, at the container's width. Images are fetched with CORS and inlined; an image that fails to load is drawn as its placeholder and never fails the export. The static renderer loads on the first export, so tables that never export an image do not pay for it.
- `interaction: 'select'` on `createTable` turns each header label into a button that selects its column. `onSelect` receives `{ type: 'column', key, index, path }`, Escape calls `onDeselect`, and `selectedElement` (at mount, or through `update(spec, { selectedElement })`) sets the selection. The header's sort button still sorts, and `'edit'` behaves as `'select'`, so one `InteractionMode` can be passed to every mount. The selection is drawn in `selectionColor`, falling back to the theme's text color. `ElementRef` has a new `column` member.
- A temporal column's `format` now applies to `Date` values and ISO date strings, so `format: '%b %Y'` turns `'2024-03-15'` into "Mar 2024".
- An image cell whose link fails to load shows a placeholder the image's size, holding its alt text unless that text is the link itself.

### Fixed

- `update(spec)` with a changed `spec.sort` draws the new sort even after the reader sorted by a header. With the same `spec.sort` the reader's sort is kept, as before.
- Table date formatting is done in UTC, so a date reads the same in every time zone. Date-times without an offset are read as UTC, and impossible dates such as `'2024-02-31'` are printed as typed instead of rolling over.

## [9.2.3] - 2026-11-29

### Fixed

- `compileChart`, `compileLayer` and every render no longer write into the spec they are given. Line, point, beeswarm, range and text marks, an area over a quantitative x, and a binned bar's x used to gain `scale: { zero: false }` on the caller's encoding, so a spec rendered and then saved came back with config the author never wrote. The default still applies to the compiled chart. ([#140](https://github.com/tryopendata/openchart/issues/140))
- Text annotations added by double-click or moved by dragging their anchor on a temporal axis no longer disappear on the next compile. The edit API now writes the anchor as an ISO date string, the form a spec uses, instead of epoch ms. Annotations whose anchor is already an epoch-ms number (saved from those edits) are placed again; a four-digit number such as `2024` still means that year. ([#141](https://github.com/tryopendata/openchart/issues/141))
- Small maps draw their geography instead of an empty frame. A world choropleth at 128 × 80 used to render nothing, labelled "Empty map", because its color legend took the whole frame. The map now gives way the way charts do: the legend band drops when it would leave the map under 40px, then chrome steps down (full, compact, hidden), and under 200px tall the default watermark hides and the default title shrinks. A map that still cannot be drawn describes its data in the alt text. Hosts receive `MAP_LEGEND_DROPPED` and `MAP_CHROME_REDUCED` diagnostics through `onDiagnostic`. ([#142](https://github.com/tryopendata/openchart/issues/142))

## [9.2.2] - 2026-11-27

Importing one visualization type now ships only that type. A React app that imports `Sankey` gets 178 kB minified (60 kB gzip) of OpenChart, down from 1,237 kB (413 kB gzip); the same holds for tables, bar lists, races, graphs and maps, in every package. See the [bundle size guide](https://openchart.steamfield.io/docs/get-started/bundle-size/) for what each import costs.

### Fixed

- Every package entry is now free of import-time side effects. Chart renderers used to register themselves when the engine loaded, and many module-level constants were built by calls a bundler could not prove pure, so any import kept nearly the whole library. `@opendata-ai/openchart-engine` now declares `"sideEffects": false`.
- `compileSankey`, `compileTableLayout`, `compileGraph`, `compileBarList`, `compileTileMap`, `compileGeoMap` and the race compile each validate through their own type's rules. They used to share one validator that referenced every type.
- `@opendata-ai/openchart-engine` now lists `d3-time-format` as a dependency. It was bundled into the engine's build, so an app that also used it shipped two copies.

### Behaviour changes

- A spec of the wrong type passed to a typed compile function (a chart spec given to `compileSankey`, say) always throws that function's wrong-type message. If the spec was also invalid for its own type, it used to report those validation errors instead.
- The typed compile functions and the mounts built on them read `spec.type` only. A Sankey, table, graph, bar list or map spec with a stray `mark` or `layer` key is compiled as its declared type.

## [9.2.1] - 2026-11-25

### Fixed

- Faceted charts now share one size scale and one colour scale across panels, so a bubble size or colour means the same value in every panel and matches the legend. Before, each panel fit its own, and a category missing from one panel shifted the colours of the others. Set `resolve: { scale: { size: 'independent' } }` or `color: 'independent'` to fit each panel on its own.
- X tick labels in the second and later facet columns sat to the left of their ticks. They now line up.

## [9.2.0] - 2026-11-25

Charts and maps can now play through time. Add `encoding.time` to a point, circle or bar chart, a geo map or a tile map, and it animates period by period with the same playback controls as race charts. See the [playback docs](https://openchart.steamfield.io/docs/change-over-time/playback/).

### Behaviour changes

- A race whose ordinal time field sets `sort: 'descending'` now plays its periods in reverse. It used to ignore the sort and play in first-seen order.
- `encoding.key` on a bar chart now warns that it is ignored. Bars are matched by colour and category.

### Added

- `encoding.time` on point, circle and bar charts. Each distinct value is one period. Temporal and quantitative periods sort by value, and ordinal periods follow `sort` or first-seen order. Points and circles are matched across periods by `encoding.key`, and bars by colour and category. Values are interpolated between periods. Axes are sized once over every period, so they hold still while the marks move.
- A top-level `playback` block for those charts: `duration`, `step`, `gaps` (`interpolate`, `hold` or `drop`), `holdEnd`, `loop`, `autoplay` (default `'visible'`), `controls`, and `period`, the large period label, with its own `format` and `position` (`false` hides it). Point charts also take `labels`, a list of keys whose name label moves with the point, and `trails`, which draws each key's past positions as a line (`true` for every key, or a list of keys), as in a Gapminder-style bubble chart.
- Mirrored bars, `mark: { type: 'bar', mirror: true }`: two series drawn back to back from a shared category axis, as in a population pyramid. The sides come from the colour domain, category labels sit in the centre gutter, and both value axes read outward from zero. Hovering a half label highlights that half, and the crosshair is off. With `encoding.time` the pyramid plays through the years.
- Bars sorted by value (`sort: '-x'` and similar) keep one category order, ranked over every period's rows, for the whole run, and warn through `onWarn` that `type: 'race'` is the way to get bars that re-rank.
- Time-lapse geo maps and tile maps. `encoding.time` recolours the features or tiles each period, and `points.time` moves a map's points layer. The colour scale covers the whole run, so a colour means the same value in every period.
- `chart.playback` on chart and map instances, with `play()`, `pause()`, `seek()`, `setSpeed()`, `getState()` and a `period` event. It is `null` for specs without a time channel. The React, Vue and Svelte wrappers expose the same controller and re-export the `PlaybackController`, `PlaybackPeriod` and `PlaybackState` types.
- `export('gif')` on a playback chart renders the whole run frame by frame, including trails and the period label.
- `renderStaticSVG(spec, { t })` draws a playback chart at a period index (0 is the first period; a fraction draws the frame between two periods). It defaults to the final period.
- Races accept the same `playback` block for timing and controls. Setting a field in both `race` and `playback` is a validation error, and `labels` and `trails` are rejected on races.
- Docs pages for playback, the animated bubble chart, time-lapse maps and population pyramids.

### Fixed

- Geo map point tooltips formatted size, colour and tooltip values with the region colour format, so a choropleth formatted as a percentage showed city populations as percentages. Each point channel now uses its own `format`.

## [9.1.0] - 2026-11-24

Motion is on by default for every visualization type. Graphs keep their own defaults (500ms enter, 300ms update and exit). See the "Motion on by default" section of [the v9 migration guide](https://github.com/tryopendata/openchart/blob/main/docs/migrating-v9.md) for opt-outs.

### Behaviour changes

- Animation is on by default for every type (charts, sparklines, tables, bar lists, tile maps, sankeys, geo maps, graphs). Omitting `animation` now resolves to the same defaults as `true`, including in `resolveAnimation(undefined)`. Set `animation: false` to opt out.
- Entrances play when the chart scrolls into view (`animation.enter.trigger: 'visible'`, the default). A chart in a hidden (zero-size) container waits until it has size and is seen. Use `trigger: 'mount'` for the old play-at-mount behaviour, for example in screenshot tests.
- Entrances use new choreography: 800ms enter, 80ms stagger clamped so the whole stagger spans at most 450ms, 500ms update. Annotations start after the last mark reaches 90%. Stacked bars reveal as one shape per stack on the author's curve (the stack segment duration is accepted and ignored). Value labels stay hidden until their bar or stack has landed, then fade in place. Line points pop in left to right once their own line has drawn, and the line's endpoint label waits for its last dot. Heatmap, waffle and calendar cells pop in on scattered start times instead of the bar wipe. Pie and donut slices grow from the centre, and their labels follow. Line endpoint labels and area interior labels fade in as their own series reaches the end, instead of showing before the line draws.
- The default curve is now `glide` (`cubic-bezier(0.2, 0, 0, 1)`: a gentle start and a long deceleration), still named `smooth`. `gentle` is the previous `smooth`, and `snappy` is redefined as a non-overshooting curve.
- Exits are a fast 120ms fade. When an update removes marks, surviving marks, chrome and entering marks wait for the exit to clear, so updates that remove marks start 120ms later.
- An `.update()` that arrives while the entrance is still waiting to be seen re-arms the entrance on the new data, for every type including graphs. An update during a playing entrance snaps. A render with nothing to draw does not arm the entrance. Edit mode skips the entrance.
- Resize no longer tweens, and a resize during an update tween snaps it.
- Reduced motion opens no entrance window, so resizes and updates are not deferred.
- `createChartStory` resolves an omitted `animation` to `{ enter: false }` (updates kept), since scroll drives the reveal. Because ten more marks now transition (see Added), story steps on those marks morph instead of crossfading.
- Graph `animation.enter.stagger` as an object is deprecated and ignored; it warns through `onWarn` instead of failing validation. Use `stagger: true | false`.
- GIF frames follow the real entrance keyframes, curves and timing, so exported frames change: labels, text, rules and annotations animate on their own schedule, `snappy` and spring curves are honoured, and the capture window is the entrance end plus 300ms.
- Non-GIF exports (SVG, PNG, JPG) carry no animation stamps.
- Sankey labels move onto the flow at narrow widths (typically under about 700px). When the outside label gutters would leave the flow under half the plot width and `nodeLabelAlign` is `'auto'`, first and middle column labels sit just right of their node and last column labels just left of it, with the value on its own line, a halo in the background colour, and labels in a crowded column nudged apart. The nodes then use the full width. Wider sankeys keep outside labels exactly as before. If a crowded column cannot hold every label with its value line, the value lines drop first (the tooltip keeps them).
- A chart with text annotations no longer grows by an empty note band. With `chromeLayout` omitted or `'grow'`, the figure used to reserve room below the plot for every callout that might fold into a numbered note, even when none did (an empty 17 to 440px band, depending on the callouts). It now grows only by the notes it draws, so most annotated charts keep their authored height. Edit mode keeps the full reserve on screen so a gesture never resizes the figure (series search turns it off with the edit gestures), and its exports leave the reserve out. Other hosts can ask for the reserve with the new `stableNoteBand` compile option. `chromeLayout: 'subtract'` is unchanged.
- A chart in a `min-height` host follows a change to that min-height while its own taller SVG holds the host open, instead of compiling against the old value.
- Sankey label gutters are sized with the host's text measure when it provides one, instead of the built-in estimate. A first- or last-column value that would run past the frame once a gutter reaches its 35% cap is left off the label; the tooltip still shows it.

### Added

- Race charts (`type: 'race'`): an animated top-N leaderboard over time, the "bar chart race" seen on social media. Encode `time`, `key` and `value`, pick the mark with `mark: 'bar' | 'line' | 'table'`, and the same data plays as racing bars, a line chart whose leaders are labelled at the line ends, or a table whose rows slide between ranks. `race` sets the playback: `top`, `duration` (defaults to 700ms per period, kept between 8 and 90 seconds), `step`, `swap`, `rescale`, `gaps`, `holdEnd`, `loop`, `autoplay` (default `'visible'`), `controls`, `period` and `summary`. Values are interpolated between periods and ranks swap smoothly; colours stay with their entity, including across `update()`.
  - Mount with `createRace(container, spec, options)` in vanilla, or `<Race />` in React, Vue and Svelte. The instance exposes `play()`, `pause()`, `seek()`, `setSpeed()`, `update()`, `setTheme()`, `getState()` and a `period` event.
  - Built-in playback controls: play/pause, a scrubber and a period readout, with keyboard stepping (arrow keys step a period, Space plays and pauses). A live region announces the standings on pause, step and scrub, and stays quiet during playback. Under reduced motion, play steps one period at a time.
  - `export('gif')` renders the whole race as an animated GIF.
  - `renderRaceStaticSVG(spec, options)` from `@opendata-ai/openchart-vanilla/static` renders the final period without a browser, and `renderStaticSVG` accepts race specs.
  - Docs page at `/docs/change-over-time/race/`, gallery entries, and LLM reference coverage.

- Sankey `overrides`: `overrides.compact` (under 400px) and `overrides.medium` (400 to 700px) change `chrome` (merged with the top-level chrome), `other`, `nodeSort`, `nodeLabelAlign` and `nodePadding` at that breakpoint, for example to fold small flows into "Other" only on phones.

- Update tweens for chart marks that used to swap instantly: rect/heatmap, waffle, calendar, parliament, range, errorbar, tick, circle, lollipop and text. This widens `canTransitionSpecShape`.
- Update tweens for non-chart types, all following `update.ease` and `update.spring`:
  - Bar lists: rows slide to their slot, bar width and fill tween, new rows fade in and removed rows leave a fading ghost.
  - Tile maps: tile fill, fill-opacity and label colour.
  - Sankeys: nodes move and resize, links morph including their gradients, labels slide, new nodes and links fade in, removed ones fade out.
  - Geo maps: feature fills and points tween, entering points fade in, removed points leave ghosts. Tables still snap on update (entrance only).
- `export('gif')` for bar lists, tile maps, sankeys and geo maps, with their real entrance motion: map fill colour sweep and point scale-up, bar list row slide, and focus dim respected. Tables and graphs have no GIF export.
- Graph `animation.enter.trigger` (`'visible'` or `'mount'`) and `spring` on every graph phase, for 2D and 3D. Graph instances expose `entrancePlayed`, and the React, Vue and Svelte wrappers suppress the entrance on a theme or dimension remount only if it already played.
- `BarListRowMark.key` and `RectMark.cell` layout metadata.

### Fixed

- GIF and JPG exports came out with a black background when the SVG had no root background rect or used a transparent, `currentColor` or `url()` paint. `getSVGBackgroundColor` now reads only the root background rect and falls back to white.
- Canvas entrance cleanup now ends when the tween completes, instead of on a mount-time timer.

## [9.0.0] - 2026-10-28

Stable v9 release. Upgrade all six packages together and review [the v9 migration guide](https://github.com/tryopendata/openchart/blob/core-v9.0.0/docs/migrating-v9.md). This entry includes the changes introduced in both release candidates since 8.9.1.

### Static rendering and statistics

- Render standalone chart, layer, barlist, tilemap and geomap SVG without a browser,
  `happy-dom`, global document mutation or a shared render lock. Use per-call factories,
  ID scopes, theme and text metrics; validate `idPrefix` and `precision` (0–15 or null).
- Inline chart, layer and barlist role styles as attributes; stamp root theme and scoped
  root IDs, serialize geometry at three decimals by default, preserve literal nonbreaking
  spaces, and declare the xlink namespace when needed. Map theme styles remain scoped.
- Add `encoding.description` for authored mark text and stable shape identity attributes.
  Static marks receive titles without per-mark ARIA labels; live descriptions remain
  keyboard accessible. Warn and omit varying descriptions on series paths; use a point layer
  for observation text. Decorative geometry does not duplicate mark identity.
- Add horizontal and vertical `errorbar` marks with optional caps for caller-computed
  bounds. Preserve isolated observations as points and isolated area intervals as rules
  spanning both bounds. Reserve layered sparkline padding for point radii and caps, and
  honor explicit nominal domains, including empty rows.
- Include both area interval bounds in automatic y domains so isolated bands remain
  visible and inspectable; explicit domains remain authoritative.
- Keep layered marks and axes on the same resolved domains and plot insets, including
  interval bounds, transformed values and normalized stacks.
- Add fixed horizontal `frame` margins for aligned figures and temporal columns with
  explicit calendar or millisecond intervals, inferred interval diagnostics and shared
  date reference positions. Fixed margins take precedence over automatic label reserves.
- Add grouped bar lists, retained input ordering with `sort: null`, explicit value domains,
  x reference lines and label affixes. Fit nominal ticks, honor explicit legend
  suppression, and compose category/series names and values in labels.
- Measure range end labels with the host text metrics (`measureText`) when provided.
- Add `onMarkFocus` with a dedicated `MarkFocusEvent` carrying the resolved accessible
  label, including authored descriptions, across vanilla and framework Chart wrappers.
  Keep connected and isolated observations inspectable together, including interval bands.
- Allow hosts to suppress generated live tables with `a11y.table: false`, remove static
  control roles and tab stops, preserve live root theme identity, and respect reduced motion.
- Retune cyan, ochre and violet light strokes, plus cyan, ochre, green and violet
  light fills, for contrast.
  Accept light/dark color pairs in categorical palette slots so default v8 migration
  preserves both released palettes; `styling: 'v9'` adopts the new defaults.
- Add consuming-site contracts, light/dark SVG goldens, interval/label/gap gallery coverage,
  Node-only static tests and a two-theme page budget report with an 80,000-byte gzip guard.
  Document host-owned tables, two-theme embedding and the shared-frame recipe in
  [static rendering](https://github.com/tryopendata/openchart/blob/core-v9.0.0/docs/static-rendering.md).

### Animation

- Animate layered specs on update when every flattened leaf keeps the previous
  leaf's mark and identity shape. Layer-level `animation` now reaches the
  compiled chart, and `flattenLayers` is exported from the engine.
- Transition `rule` marks on update, keyed by `encoding.key` when present and by
  position otherwise.

### Responsive specs

- Breakpoint overrides can patch `axis` and `scale` on existing `x`, `y`, `color`
  and `size` channels; nested properties merge with the base. Overrides for
  channels the base spec does not define are ignored, and `scheme` and `reverse`
  cannot be overridden.

### Chart and map design

- Lower map legend backdrop opacity from 0.9 to 0.5 so geography stays visible
  beneath floating keys.

- Keep the two endpoint date labels readable when a slope chart has a narrow plot,
  without moving the data anchors or overriding explicit tick values.

- Add optional detail geography with zoom thresholds and explicit topology-object
  selection, preserving the primary fitted projection. Validate decoded source
  planes for identity maps before updates mutate the figure.
- Add explicitly covered, independently labeled geographic insets with scoped
  cameras, callouts and mark events across vanilla and all wrappers. Share place
  identity and scale semantics across views; export all current view cameras.

- Add opt-in date-slice A/B comparison and geographic reader controllers, with
  host-placed readouts, local place search/ranking, keyboard inspection and explicit
  Show on map actions. Missing observations remain distinct from zero; controlled
  selection updates are silent in vanilla and React/Vue/Svelte.
- Add optional active-value and distribution map keys without changing authored
  scale domains or class boundaries. Size side gutters to their content, use compact
  quantitative range lists, and remove unnecessary backgrounds from reserved keys.
- Measure source, byline, footer and branding together across chart, map, bar list,
  Sankey, tile map, table and graph. Stack long attribution when it fits better,
  preserve custom brands, and use a consistent 12px default watermark. This can
  change footer wrapping and available plot space in migrated documents.
- Add opt-in geographic `text`/`textPriority` channels and keyed `callouts`, with
  polygon-interior anchors, bounded collision placement, fixed note capacity and
  constant-screen-size labels through camera movement.
- Preserve every authored place name and callout in an accessible inventory; add
  a host-placed `labelInventory` disclosure in vanilla and all GeoMap wrappers.
- Include settled geographic labels and full inventory descriptions in SVG export
  and GeoMap static rendering; add stable `idPrefix` for multiple static figures.

- Add measured bar value placement (`adaptive`, `inside`, `outside`, `column`),
  including shared value columns in facets and diagnostics when labels cannot fit.
- Add opt-in `rowHover` across vanilla and all Chart wrappers: quiet full-row
  inspection for simple horizontal bars, shared with keyboard focus and passive
  around annotations, legends and editing.
- Add horizontal y-axis unit headers through `titleAngle: 0` and `titleAnchor: 'end'`.
- Align endpoint precision across a displayed column, preserve source values and
  missing observations, and measure formatted labels with the host font metrics.
- Budget both endpoint columns, gaps and date context against the measured axes;
  automatic layouts retain a usable plot, while impossible authored fits diagnose.
- Default stacked-area endpoints to their band midpoint; retain explicit boundary
  anchors and opt-in fit-tested interior series names. Hover geometry is unchanged.
- Preserve complete series names and band leaders in independent-scale layers;
  resolve stacked domains from accumulated bands and separate clipped endpoint anchors.
- Measure the complete independent-layer legend before placing either axis, so
  wrapped rows and side keys reserve space for every eligible series.
- Honor the resolved label font on bars, columns, dots and ranges; determine
  column label direction from the source number instead of its formatted text.
- Add useful endpoint typography/spacing and map ink theme controls. Keep current
  bar proportions and endpoint spacing; use quieter ordinary gridlines and stronger
  existing zero rules in SVG and canvas without changing scale domains.
- Adopt quieter map borders while retaining the current no-data hatch. Measure
  static map key titles/units/context before fitting geography, and place size keys
  using their full bounds and geographic obstacles.
- Preserve expressible v8 grid, band-anchor and border styling in migration; report
  the unavoidable new map-key layout behavior.
- Keep enlarged bar labels within available space, and keep enlarged rotated
  axis titles inside the viewport.
- Place top point-color keys in their reserved band; reserve wrapped category
  rows accurately and avoid double-counting mixed bottom key heights.
- Honor right and bottom-right map legends with measured gutters, narrow-layout
  fallback diagnostics, and camera clipping that keeps geography out of the key.
- Describe actual map scale intervals in accessible legend text and accept the
  built-in diverging palettes for quantitative geographic color encodings.

### Annotation and figure defaults

- Adopt 12px small/axis/source/byline/footer text and 16px/12px chrome spacing.
  Background stays transparent; default axis and eyebrow colors are unchanged.
- Default callouts to measured wrapping, regular primary text, 12/13 subtitle
  sizing, and curves without implied arrows. Explicit author settings still win.
- Default reference labels to automatic placement and reference/range labels to
  theme small text. Process automatic annotations by priority then source order,
  and score connector crossings when selecting placements.
- Keep one eligible inline callout at compact widths by default. Per-annotation
  `responsive: false` stays pinned; existing chart-level responsive opt-outs retain
  their compact behavior. Null still disables count and wrap limits.
- Grow omitted `chromeLayout` by the note band only. Explicit `subtract` keeps an
  exact outer budget; `grow` grows by all chrome. Resolved heights avoid double
  counting in mounts and exports, including layered and faceted figures.
- Render complete wrapped rich-text notes with source-order numbering. Number
  gaps are intentional and facet instances share source identity. Notes and
  markers support transient linked focus/click/tap emphasis.
- Retune default reference-rule and range ink; derive marker and plate fills from
  the resolved neutral surface while preserving authored colors.

### Breaking API and authoring changes

- Make `onEdit(EditTransaction)` the sole durable editing callback. Remove
  `ElementEdit`, `onEditTransaction`, `onAnnotationEdit`, and `onTextEdit`; use
  `applyEditTransaction` for atomic application, stale-target rejection, and undo.
- In edit mode, arrows nudge 1px, Shift+arrows nudge 10px, and Tab/Shift+Tab cycle
  selection. Native text editing keeps its normal keyboard behavior.
- Remove the inert `onDataPointClick`, graph `updateVisuals()`, and the Chart
  mount/wrapper `responsive` resize alias. Use `onMarkClick`, `update()`, and
  `autoResize`, respectively; spec `responsive` is unchanged.
- Enforce the discriminated `MarkDef` union and reject inapplicable authored mark
  options before sugar expansion, with matching TypeScript/schema/runtime checks.
- Reject retired table `compact`, Sankey/map/barlist `valueFormat`, annotation
  `rule`, spec `darkMode`, theme chrome color strings, arc-family `encoding.y`
  aliases, dead encoding channels, `mark.render`, and explicit `legacy` animation
  presets. Tilemap `valueFormat` and ordinary chrome text shorthand remain valid.
- Remove legacy line-end series labels, manual series-label offsets/dragging, and
  series-label element refs. Use the endpoint column; warn when both identifiers
  are explicitly disabled on a multi-series line chart.
- Remove `footnoteBandHeight` helpers and narrow-breakpoint constant aliases.
  Read `layout.chrome.noteBandHeight` and use `NARROW_VIEWPORT_MAX`.
- Unify builder/compiler field inference: sample up to 50 rows, require more than
  80% agreement, and recognize numeric strings before dates. Explicit field types
  remain authoritative.
- Label normalized stacked bar and column segments with their share of the stack,
  formatted `.0%` unless `labels.format` is set, whether or not `labels.content` is
  given. rc.2 printed the raw field value.
- Draw both leaves of an independent-y dual-axis layer into one plot rectangle, so
  series share x positions and temporal columns stay inside the plot.

### Themes and migration

- Deep-merge spec/provider/host themes; leaf themes override parent themes and
  mount/compile options have highest precedence. Arrays and color pairs replace
  atomically; partial rules inherit and `rule: null` clears a preset rule.
- Prefer authored chrome font sizes over general font propagation. Remove public
  `Theme` and the empty `editorial` preset; use `ThemeConfig` / `ResolvedTheme` and
  omit the preset. Deprecate `clarity`, retaining its remaining color choices.
- Stamp only authored CSS theme overrides through one renderer helper. Host CSS
  can override omitted tokens; dark defaults include all registered tokens and
  SVG/raster exports retain live CSS token values.
- Keep layer font measurement and font-load updates aligned with the primary
  leaf theme; keep hidden annotation notes out of keyboard navigation.
- Normalize breakpoint annotations and apply endpoint-label patches consistently
  with root specs, including migrated legacy labels.
- Extend `migrateSpecV8` with `{ styling: 'v9' }` for alias-only migration. Default
  migration materializes former v8 styling, including annotation colors/spacing,
  and reports repairs without mutating input. Layout pixel parity is not promised.
- Add [the v9 migration guide](https://github.com/tryopendata/openchart/blob/core-v9.0.0/docs/migrating-v9.md), including persistence handler,
  exact-height embed, theme, CSS, and mark-union changes.

## [9.0.0-rc.2] - 2026-10-22

Second v9 release candidate. Published under npm `next`; the stable `latest` release remains 8.9.1.

### Animation

- Animate layered specs on update when every flattened leaf keeps the previous
  leaf's mark and identity shape. Layer-level `animation` now reaches the
  compiled chart, and `flattenLayers` is exported from the engine.
- Transition `rule` marks on update, keyed by `encoding.key` when present and by
  position otherwise.

### Responsive specs

- Breakpoint overrides can patch `axis` and `scale` on existing `x`, `y`, `color`
  and `size` channels; nested properties merge with the base. Overrides for
  channels the base spec does not define are ignored, and `scheme` and `reverse`
  cannot be overridden.

### Chart and map design

- Lower map legend backdrop opacity from 0.9 to 0.5 so geography stays visible
  beneath floating keys.

## [9.0.0-rc.1] - 2026-10-19

First v9 release candidate. Published under npm `next`; the stable `latest` release remains 8.9.1. See [the v9 migration guide](https://github.com/tryopendata/openchart/blob/core-v9.0.0-rc.1/docs/migrating-v9.md) before upgrading.

### Chart and map design

- Keep the two endpoint date labels readable when a slope chart has a narrow plot,
  without moving the data anchors or overriding explicit tick values.

- Add optional detail geography with zoom thresholds and explicit topology-object
  selection, preserving the primary fitted projection. Validate decoded source
  planes for identity maps before updates mutate the figure.
- Add explicitly covered, independently labeled geographic insets with scoped
  cameras, callouts and mark events across vanilla and all wrappers. Share place
  identity and scale semantics across views; export all current view cameras.

- Add opt-in date-slice A/B comparison and geographic reader controllers, with
  host-placed readouts, local place search/ranking, keyboard inspection and explicit
  Show on map actions. Missing observations remain distinct from zero; controlled
  selection updates are silent in vanilla and React/Vue/Svelte.
- Add optional active-value and distribution map keys without changing authored
  scale domains or class boundaries. Size side gutters to their content, use compact
  quantitative range lists, and remove unnecessary backgrounds from reserved keys.
- Measure source, byline, footer and branding together across chart, map, bar list,
  Sankey, tile map, table and graph. Stack long attribution when it fits better,
  preserve custom brands, and use a consistent 12px default watermark. This can
  change footer wrapping and available plot space in migrated documents.
- Add opt-in geographic `text`/`textPriority` channels and keyed `callouts`, with
  polygon-interior anchors, bounded collision placement, fixed note capacity and
  constant-screen-size labels through camera movement.
- Preserve every authored place name and callout in an accessible inventory; add
  a host-placed `labelInventory` disclosure in vanilla and all GeoMap wrappers.
- Include settled geographic labels and full inventory descriptions in SVG export
  and GeoMap static rendering; add stable `idPrefix` for multiple static figures.

- Add measured bar value placement (`adaptive`, `inside`, `outside`, `column`),
  including shared value columns in facets and diagnostics when labels cannot fit.
- Add opt-in `rowHover` across vanilla and all Chart wrappers: quiet full-row
  inspection for simple horizontal bars, shared with keyboard focus and passive
  around annotations, legends and editing.
- Add horizontal y-axis unit headers through `titleAngle: 0` and `titleAnchor: 'end'`.
- Align endpoint precision across a displayed column, preserve source values and
  missing observations, and measure formatted labels with the host font metrics.
- Budget both endpoint columns, gaps and date context against the measured axes;
  automatic layouts retain a usable plot, while impossible authored fits diagnose.
- Default stacked-area endpoints to their band midpoint; retain explicit boundary
  anchors and opt-in fit-tested interior series names. Hover geometry is unchanged.
- Preserve complete series names and band leaders in independent-scale layers;
  resolve stacked domains from accumulated bands and separate clipped endpoint anchors.
- Measure the complete independent-layer legend before placing either axis, so
  wrapped rows and side keys reserve space for every eligible series.
- Honor the resolved label font on bars, columns, dots and ranges; determine
  column label direction from the source number instead of its formatted text.
- Add useful endpoint typography/spacing and map ink theme controls. Keep current
  bar proportions and endpoint spacing; use quieter ordinary gridlines and stronger
  existing zero rules in SVG and canvas without changing scale domains.
- Adopt quieter map borders while retaining the current no-data hatch. Measure
  static map key titles/units/context before fitting geography, and place size keys
  using their full bounds and geographic obstacles.
- Preserve expressible v8 grid, band-anchor and border styling in migration; report
  the unavoidable new map-key layout behavior.
- Keep enlarged bar labels within available space, and keep enlarged rotated
  axis titles inside the viewport.
- Place top point-color keys in their reserved band; reserve wrapped category
  rows accurately and avoid double-counting mixed bottom key heights.
- Honor right and bottom-right map legends with measured gutters, narrow-layout
  fallback diagnostics, and camera clipping that keeps geography out of the key.
- Describe actual map scale intervals in accessible legend text and accept the
  built-in diverging palettes for quantitative geographic color encodings.

### Annotation and figure defaults

- Adopt 12px small/axis/source/byline/footer text and 16px/12px chrome spacing.
  Background stays transparent; default axis and eyebrow colors are unchanged.
- Default callouts to measured wrapping, regular primary text, 12/13 subtitle
  sizing, and curves without implied arrows. Explicit author settings still win.
- Default reference labels to automatic placement and reference/range labels to
  theme small text. Process automatic annotations by priority then source order,
  and score connector crossings when selecting placements.
- Keep one eligible inline callout at compact widths by default. Per-annotation
  `responsive: false` stays pinned; existing chart-level responsive opt-outs retain
  their compact behavior. Null still disables count and wrap limits.
- Grow omitted `chromeLayout` by the note band only. Explicit `subtract` keeps an
  exact outer budget; `grow` grows by all chrome. Resolved heights avoid double
  counting in mounts and exports, including layered and faceted figures.
- Render complete wrapped rich-text notes with source-order numbering. Number
  gaps are intentional and facet instances share source identity. Notes and
  markers support transient linked focus/click/tap emphasis.
- Retune default reference-rule and range ink; derive marker and plate fills from
  the resolved neutral surface while preserving authored colors.

### Breaking API and authoring changes

- Make `onEdit(EditTransaction)` the sole durable editing callback. Remove
  `ElementEdit`, `onEditTransaction`, `onAnnotationEdit`, and `onTextEdit`; use
  `applyEditTransaction` for atomic application, stale-target rejection, and undo.
- In edit mode, arrows nudge 1px, Shift+arrows nudge 10px, and Tab/Shift+Tab cycle
  selection. Native text editing keeps its normal keyboard behavior.
- Remove the inert `onDataPointClick`, graph `updateVisuals()`, and the Chart
  mount/wrapper `responsive` resize alias. Use `onMarkClick`, `update()`, and
  `autoResize`, respectively; spec `responsive` is unchanged.
- Enforce the discriminated `MarkDef` union and reject inapplicable authored mark
  options before sugar expansion, with matching TypeScript/schema/runtime checks.
- Reject retired table `compact`, Sankey/map/barlist `valueFormat`, annotation
  `rule`, spec `darkMode`, theme chrome color strings, arc-family `encoding.y`
  aliases, dead encoding channels, `mark.render`, and explicit `legacy` animation
  presets. Tilemap `valueFormat` and ordinary chrome text shorthand remain valid.
- Remove legacy line-end series labels, manual series-label offsets/dragging, and
  series-label element refs. Use the endpoint column; warn when both identifiers
  are explicitly disabled on a multi-series line chart.
- Remove `footnoteBandHeight` helpers and narrow-breakpoint constant aliases.
  Read `layout.chrome.noteBandHeight` and use `NARROW_VIEWPORT_MAX`.
- Unify builder/compiler field inference: sample up to 50 rows, require more than
  80% agreement, and recognize numeric strings before dates. Explicit field types
  remain authoritative.

### Themes and migration

- Deep-merge spec/provider/host themes; leaf themes override parent themes and
  mount/compile options have highest precedence. Arrays and color pairs replace
  atomically; partial rules inherit and `rule: null` clears a preset rule.
- Prefer authored chrome font sizes over general font propagation. Remove public
  `Theme` and the empty `editorial` preset; use `ThemeConfig` / `ResolvedTheme` and
  omit the preset. Deprecate `clarity`, retaining its remaining color choices.
- Stamp only authored CSS theme overrides through one renderer helper. Host CSS
  can override omitted tokens; dark defaults include all registered tokens and
  SVG/raster exports retain live CSS token values.
- Keep layer font measurement and font-load updates aligned with the primary
  leaf theme; keep hidden annotation notes out of keyboard navigation.
- Normalize breakpoint annotations and apply endpoint-label patches consistently
  with root specs, including migrated legacy labels.
- Extend `migrateSpecV8` with `{ styling: 'v9' }` for alias-only migration. Default
  migration materializes former v8 styling, including annotation colors/spacing,
  and reports repairs without mutating input. Layout pixel parity is not promised.
- Add [the v9 migration guide](https://github.com/tryopendata/openchart/blob/core-v9.0.0-rc.1/docs/migrating-v9.md), including persistence handler,
  exact-height embed, theme, CSS, and mark-union changes.

## [8.9.1] - 2026-10-17

### Annotation layout and theme options

- Add opt-in rich callout wrapping (`maxWidth`), `subtitleFontSize`, and compact
  callout limits. Omitted fields retain existing output; null disables limits.
- Add reference-label placement at line ends, automatic contained placement, and
  reserved outside lanes with wrapping and connectors, including facets and
  independent-axis layers.
- Add seven annotation theme color tokens with light/dark authoring support;
  explicit annotation ink remains authoritative. Rule/range tokens preserve the
  existing compiled colors in both modes.
- Support facet `chromeLayout: 'grow'` and report engine-added height so auto-height
  mounts and export count chrome, notes and facet growth once.
- Deprecate both `footnoteBandHeight` helpers in favor of resolved
  `layout.chrome.noteBandHeight`, preserving their 8.x compatibility signatures.
- Materialize omitted 8.x defaults in `migrateSpecV8` while preserving authored
  theme, responsive and layer ownership. Warn about inapplicable mark options
  before shorthand expansion, with exact authored paths and repair guidance.

### Annotation geometry and gestures

- Add optional connector `bend` in `[-1, 1]` and engine-resolved curve control
  points. Omitted/zero bend retains the existing curve; other connector types
  warn and ignore bend.
- Export frozen annotation editing contexts, move/bend previews, and inverse
  label placement from the engine.
- Keep authored zero offsets pinned so a committed placement is not nudged on release.

- Convert the first label drag to an explicit anchor/offset and `responsive: false`
  atomically, keeping the data point fixed. Remove placement-dependent right
  margin reservation so the plot does not shift when the drag commits.
- Reserve note space from source annotation text, including subtitles and pinned
  callouts, so dragging cannot resize the plot or figure. Auto-thinned charts may
  retain unused note space. Expose the reserved height as `chrome.noteBandHeight`
  so rendering, footer placement and export agree. Exhausted fixed-height budgets
  report an actionable `layout.note-capacity` diagnostic.
- Add Alt+arrow (1px) and Alt+Shift+arrow (10px) annotation nudges, batched into
  one transaction. Escape, pointer/touch cancellation, width changes and document
  replacement cancel active drags without emitting edits.
- Animate label and data-anchor positions independently, rebuilding connectors
  from engine geometry while preserving annotation enter fades.
- Make drop-line label and connector offsets round-trip through edit previews.
- Place right-side legends after endpoint labels in the gutter already reserved
  for them, preventing column overlap in regular and layered charts.

### Editing transactions and compatibility

- Add atomic `EditTransaction` operations, pure `applyEditTransaction` with undo,
  optional revisions, and `onEditTransaction` in vanilla and all three wrappers.
- Preserve annotation source identity through filtering, facets, and first-leaf
  layers; click callbacks now include the source reference as a third argument.
- Include annotation subtitles in numbered notes and wrap long notes within the figure,
  reserving the full band above source and footer text.
- Export pure, idempotent `migrateSpecV8` with per-change repairs. Legacy series
  labels migrate to endpoint labels; their positions change and offsets are lost.
  Dual-axis charts retain secondary-series endpoint labels outside the right axis.
- Add mount `autoResize`, table-builder `density`, and compatibility warnings for
  legacy APIs. Existing 8.x callbacks and optional-field defaults remain supported.
- Centralize shallow theme merging and remove unused internal compatibility paths.

### Fixed

- **maps:** automatically sized maps grow around wrapped headings and source notes, preserving room for geography on phones. Explicitly sized hosts keep their height budget. Map headings, legends and sources now share the same responsive gutter.
- **tooltips:** binned bars respect explicit tooltip fields without adding a numeric range that can contradict an authored, open-ended bin label.
- **formatting:** the semantic `percent` format distinguishes tiny nonzero values from zero with a threshold label. Explicit d3 percentage formats retain their requested precision.

## [8.9.0] - 2026-10-14

### Added

- **authoring APIs:** field metadata, structured design diagnostics, deterministic composition suggestions, guarded spec patches, observation comparisons and explicit dataset bindings.
- **reader:** a framework-independent reader controller with preview/pins and sampled geometry, plus persistent observation identities.
- **motion:** opt-in `fluid`, `subtle` and `legacy` timing presets; bounded spring motion; compatible SVG scene retention and coordinated label transitions.
- **responsive:** final-tick preservation, wrapped endpoint summaries, growing chrome and priority-column mobile tables. Added the opt-in `clarity` theme and `legacyEditorial` preset.

### Fixed

- **library:** rejected updates preserve the last valid chart/table; animated maps, tile maps and tables resume resizing after entrance completion. Sankey updates no longer replay entrances, and disabling tooltips no longer disables callbacks.
- **inspection:** layered charts retain each leaf's tooltip formatting, observation identity and crosshair evidence even when series names repeat or paint order changes. Reader pins reconcile filter visibility without requiring data replacement; unsupported layered pinning clears with an announcement.
- **keyboard:** maps, tile maps, bar lists and Sankey share keyboard inspection/activation; graph Tab no longer traps focus. Tables preserve logical focus, cancel pending search on Escape, distinguish typed/ambiguous row keys and preserve native mobile disclosure controls.
- **data:** missing, blank, boolean and nonfinite measurements no longer fabricate zero-valued marks, coordinates or differences. Sankey rejects undrawable flows with diagnostics. Line/area gaps remain intact during interrupted animation.
- **export:** specialized SVG/raster exports render settled geometry without transient hover effects; maps preserve the current camera and clipping. Font embedding respects inline typography and inherited span fonts. Table CSV includes every filtered/sorted row across pagination.
- **typography:** bar lists and Sankey use shared chrome wrapping and measured font styles, keeping headings inside narrow containers.

- **rendering:** retained canvas charts keep axes and annotations above the canvas after updates and resizing; donut labels follow their slice when the center moves.
- **reader:** initial Left/Up navigation starts at the final observation; group links accept ordinary labels such as `constructor`.
- **scales:** continuous legends, layered domains and map point palettes now agree with the measurements and classes used to draw marks. Window/density grouping preserves typed keys, and cumulative sums skip booleans.
- **diagnostics:** `onDiagnostic` accepts inline `data.values` and transformed fields while keeping fixes guarded against the authored document.
- **motion:** physically equivalent spring parameters remain finite even at very large or small scales.

### Changed

- **Studio:** the standalone authoring app moved to [OpenStudio](https://github.com/tryopendata/openstudio). OpenChart ships the reusable visualization library and public authoring APIs; Studio UI, dependencies, persistence and hosting live in their own repository.
- **tooling:** development uses Node.js 24, TypeScript 7 and Vitest 5, with the TypeScript 6 compatibility API retained for build tooling. React and optional Three.js development dependencies were updated. Published package runtime requirements are unchanged.

## [8.8.0] - 2026-09-28

### Added

- **map:** `geo.zoom` lets readers zoom and pan a GeoMap. Opt-in (`zoom: true`, or `{ maxZoom?: number, controls?: boolean }`), so existing maps are unchanged. Ctrl/cmd + wheel and trackpad pinch zoom around the cursor while a plain wheel still scrolls the page (with a brief hint), drag pans, double-click zooms, two-finger pinch zooms on touch (one finger pans only once zoomed in), and `+`/`-`/arrows/`0` work when the map has focus. On-screen zoom in / zoom out / reset buttons follow the theme in light and dark. Zoom is clamped to 1x..`maxZoom` (default 12), panning can't leave the frame, points keep their screen size, and gestures share one camera with `zoomTo`/`setCamera`/focus. New `onCameraChange` mount option (and `<GeoMap onCameraChange>` / `camera-change` / `oncamerachange` in React, Vue, Svelte).
- **docs:** Built for Agents examples and walkthrough.

Releases 8.1.1 through 8.7.0 are recorded in the [package changelog](packages/core/CHANGELOG.md).

## [8.1.0] - 2026-08-15

### Changed

- **graph!:** `highlight()` now layers over the sticky category filter instead of replacing it. In v8.0 the two shared one slot and the last writer won, so hovering a custom legend row threw away the filter the reader had just clicked. The effective emphasis is now the intersection of filter and highlight, except that a highlight disjoint from the filter previews on its own and a highlight matching no nodes is a no-op layer. Two consequences: `clearHighlight()` releases only the transient highlight and returns to the filtered view (clearing the filter is `setActiveCategories([])`), and `onHighlightChange` reports the effective set, so it can fire with an array where it previously fired `null`. Legend `active` flags now track the filter alone. See [migration guide](docs/migrating-v8.md#24-graph-highlight-layers-over-the-category-filter-81).

### Added

- **graph:** `seedNode` on `GraphSpec` — name the graph's seed/root node (`seedNode: 'id'`, or `{ id, style }`) and it gets a ring in the theme text color, a 2px stroke, and an always-on label, plus exemption from focus dimming (highlight, legend filter, hover, and selection; search still dims it). Only the seed is exempt; its neighbors dim normally, so a hub seed doesn't light half the graph. Radius stays with the `nodeSize` encoding unless `style.radius` is set. `style` layers under any `nodeOverrides` entry for the same id, and an id matching no node warns rather than throwing. Unrelated to `layout.seed`.
- **graph:** `legend: false` set on the spec (rather than as a mount option) now actually suppresses the built-in legend. The field was typed and documented but only the mount option was read, so a spec-only host got two legends. The mount option still wins when both are set.
- **graph:** `onWarn` mount option routes compiler advisories (unknown `seedNode` id, deprecations) somewhere other than `console.warn`. Each distinct message is emitted at most once per instance, so a standing warning doesn't repeat on every `update()`.

## [8.0.0] - 2026-07-25

### Breaking Changes

- **validate!:** point-mark sizes above 50 now fail validation. Openchart point sizes are radii in px (`mark.size` default 5; `encoding.size` range default [3, 30]), but Vega-Lite defines point `size` as an area in px², so VL-habit values (60-900) rendered as chart-swallowing discs and were, in practice, always a units mistake. The error carries the conversion (r = sqrt(area/pi), e.g. VL 110 → `size: 6`) on `mark.size`, `encoding.size.value`, and `encoding.size.scale.range`. Intentional radii up to 50 stay valid; `MarkDef.size` and the `size` channel docs now state the units per mark type.

- **bar/area!:** multi-series bar and area charts now default to stacked (`stack: 'zero'`) when a `color` encoding is present, matching Vega-Lite. Pass `stack: null` on the value channel to keep the old grouped (bar) or overlap (area) behavior. See [migration guide](docs/migrating-v8.md#1-multi-series-bararea-charts-default-to-stacked).
- **arc!:** `encoding.theta` is now the canonical value channel for arc, waffle, and parliament marks. `encoding.y` still works at runtime (sugar rewrites it to theta with a deprecation warning) but is removed from the TypeScript type.
- **encoding!:** dead channels `shape`, `radius`, `href`, and `order` removed from the `Encoding` interface and `MARK_ENCODING_RULES`. They were never implemented. Runtime strips them with a warning for backward compat.
- **annotations!:** `RefLineAnnotation.type` narrowed from `'refline' | 'rule'` to `'refline'`. Runtime rewrites `'rule'` to `'refline'` with a deprecation warning.
- **sankey/tilemap/barlist!:** top-level `valueFormat` deprecated in favor of `encoding.value.format`. Both work; encoding-level takes precedence.
- **core!:** `ChartType` and `CHART_TYPES` exports removed. Use `MarkType` and `MARK_TYPES`.
- **labels!:** `labels.offsets` marked `@deprecated`. The collision system handles label positioning automatically now.
- **line!:** line charts now default to `scale.zero: false` so the y-axis domain fits the data range instead of anchoring at zero. This produces tighter, more readable line charts but changes the visual appearance of existing specs. Set `encoding.y.scale.zero: true` to restore the v7 behavior. See [migration guide](docs/migrating-v8.md#15-line-charts-default-to-zeroscale-false).
- **line/area!:** an `ordinal`/`nominal` positional encoding on a line or area mark now resolves to a point scale with `paddingOuter: 0` (previously it always built a bar-sized band scale via `scale.type: 'ordinal'`, or a point scale with the scatter default of 0.5 outer padding via type inference). The first and last categories now sit flush against the plot edges instead of floating with a bar- or scatter-sized margin on each side — a trend line reads as running edge-to-edge, like a time scale, rather than like a strip of bars. Other point-scale marks (plain point/circle scatters) are unaffected and keep the 0.5 default. Set `scale.padding` (or `scale.paddingOuter`) explicitly on the positional channel to restore the old margin.
- **css!:** stylesheet now uses [cascade layers](https://developer.mozilla.org/en-US/docs/Web/CSS/@layer) (`@layer oc.tokens, oc.base, oc.components, oc.animation, oc.reduced-motion`). Un-layered consumer CSS now beats all openchart rules regardless of specificity. See [migration guide](docs/migrating-v8.md#14-stylesheet-uses-cascade-layers-oc).
- **css!:** removed unused CSS custom properties `--oc-space-1`, `--oc-space-3`, `--oc-space-6`, `--oc-space-8`, `--oc-text-subtle`. Added `--oc-focus-ring`, `--oc-focus-ring-strong`, `--oc-editable-hover`. See [migration guide](docs/migrating-v8.md#13-removed-css-custom-properties).
- **annotations!:** text-annotation callouts redesigned. Multi-line text is left-aligned instead of centered; the default label setback goes 8px → 28px and connectors shorter than 8px are suppressed, so a plain `{type:'text'}` annotation now draws a real leader with no `offset` authoring; non-arrowed connectors (including drop-lines) get a default open-ring marker on the data point (`dot: false` plus `connector: false` restores a bare label); dot defaults change (radius 5 → 4, strokeWidth 2 → 1.5, stroke follows the connector ink instead of the theme text color); default font goes 12px → 13px and uses `theme.fonts.family` instead of a hardcoded Inter stack; a `subtitle` promotes the primary text to weight 700 unless `fontWeight` is set; `**bold**` spans now parse in `text` and `subtitle`. Curves are a single quadratic and arrowheads are a stroked open-V `<polyline>` (`computeArrowheadPoints` defaults: length 8 → 7, halfWidth 4 → 3.5). See [migration guide](docs/migrating-v8.md#11-text-annotation-redesign).
- **graph!:** animation is default-ON for graphs (entrance choreography: staggered node reveal + camera fit flight). Charts stay opt-in; graphs opt OUT with `animation: false`. `prefers-reduced-motion` always gets an instant fit. See [migration guide](docs/migrating-v8.md#18-graph-animation-interaction-and-api-changes).
- **graph!:** graphs warm up off-screen before first paint (up to 100 ticks / 250ms budget), so the first frame shows a mostly-settled layout instead of the explosive initial ticks. Runs even with `animation: false`. Opt out with `layout: { warmup: false }`, or pass a tick count.
- **graph!:** encoding channel `sort` defaults to `'ascending'` on graph channels (deterministic legend/category/edge-style order). Charts unchanged. Restore data order with `sort: null`; an explicit `scale.domain` still wins.
- **graph!:** the built-in legend is interactive by default — rows are buttons that toggle category emphasis, with per-category counts. `legend: { interactive: false }` for static swatches, `legend: false` if you render your own (then read `getLegend()`).
- **graph!:** `zoomToFit()` and `zoomToNode()` animate by default (geodesic camera flight). Pass `{ duration: 0 }` to snap like before.
- **graph!:** `update(spec)` is unified: it diffs prev vs next and picks position-preserving refresh or local reheat itself. The camera no longer resets on update, selection persists for surviving ids, and `updateVisuals()` is now a deprecated alias of `update()`. See [migration guide](docs/migrating-v8.md#18-graph-animation-interaction-and-api-changes).
- **graph!:** transparent-background graphs resolve dark mode from the theme's `isDark` flag instead of inferring it from text luminance — transparent + dark mode now renders dark-mode labels/halos without a manual text-color override.
- **legend!:** the responsive default is now `'top'` at every breakpoint. Charts wider than 700px previously defaulted to a right-hand legend, which surrendered a column of plotting width and, on charts with more than a couple of series, truncated to "+N more" — the election-results bar in the visual suite was labelling one of its two series. Compact and medium breakpoints already defaulted to `'top'`, so this only changes wide charts, and it makes the position uniform rather than width-dependent. Set `legend: { position: 'right' }` per spec to restore the old placement. Visual baselines that include a wide legend will shift.
- **legend!:** pie/donut charts no longer render a categorical legend by default. The slices already carry leader-line labels naming every category, so the legend restated them one-for-one — the same redundancy rule bar/lollipop/beeswarm already applied when `color.field` matched the category axis. The legend still renders whenever the labels don't name every slice: `labels: { density: 'none' }` (no labels) or `'endpoints'` (first and last only), a slice count high enough that leader-line labels start dropping to collisions (>21), or any explicit `legend` config. Waffle and parliament are unaffected; they attach no per-mark labels, so their legend is the only identifier.

### Bug Fixes

- **renderer:** faceted charts never resolved a rendering backend at all, so `renderer: 'canvas'` on a facet grid was ignored with no warning (every other refused shape reported it). The facet compile path now runs the same resolution and reports the refusal.
- **renderer:** a chart dense enough to want the canvas layer but shaped so canvas is refused (faceted, layered, sparkline, non-point) now warns once instead of silently painting a DOM node per point. Fires above 5,000 point marks, well clear of the 1,000-point `'auto'` promotion threshold so ordinary facet/layer charts stay quiet. Hosts can reroute or silence it through `onWarn` like any other advisory warning.
- **arc:** pie/donut slice labels were assigned to marks by array position, but the label array is both density-filtered and re-sorted by collision priority, so the text could land on the wrong wedge. With `labels: { density: 'endpoints' }` on a 5-slice pie, the second wedge (Bravo) was captioned "Echo". Labels now carry their source index and are assigned by it; leader-line connectors were drawn by the same broken zip and are fixed with them.
- **graph:** spec validation checks encoding fields against the union of keys across ALL nodes/edges instead of only the first row — a field present on some nodes/edges no longer hard-fails validation. `edgeStyle` is accepted as an edge channel, and `sort` on a quantitative field warns instead of erroring.
- **graph:** node/edge tooltip race eliminated — hovering from an edge onto a node can no longer leave a stale edge tooltip; edge-hover state always clears before the node hover fires.
- **legend:** rows missing the color field no longer manufacture a phantom `undefined` legend entry. In a layered spec every layer's rows flatten into the color-legend source, so a sibling layer (e.g. a diagonal reference-line) that doesn't carry the color field was seeding `String(undefined)` as a category — and with an explicit `scale.domain` it appended past the authored entries, breaking domain authority.
- **layout:** restore bottom margin base padding dropped in v7.1.0 — bottom-aligned legends were rendering outside the SVG viewport because `padding + bottomHeight + xAxisHeight` was incorrectly simplified to `bottomHeight + xAxisHeight`.

### Features

- **graph:** animated camera API — `flyTo(target)`, `centerAt(x, y)`, `getCamera()`, `selectNode(id, { fly })`, plus animated `zoomToFit`/`zoomToNode` with `'auto'` durations derived from zoom distance. `zoomToNode` tracks a still-settling node during the flight and keeps following it afterward until the sim quiets. User pan/zoom cancels any flight. New mount options: `fitOnLoad: false` (skip the initial fit, e.g. when restoring a saved camera) and rAF-coalesced `onCameraChange` (fires for flights AND user gestures — camera persistence without polling).
- **graph:** highlight API — `highlight({ nodeIds } | { category: { field, value } } | { neighborsOf })`, `clearHighlight()`, `getHighlight()`, and an `onHighlightChange` event. Emphasis renders through an eased focus crossfade with zero recompilation (replaces the recompile-with-`nodeOverrides` dimming pattern). Highlight and search compose by intersection; legend toggles write the same single highlight slot.
- **graph:** headless `getLegend()` returns the resolved legend model (field, per-category label/color/count/active, edge-legend entries) for custom legend UIs, with `onLegendHover`/`onLegendToggle` events on the built-in one. Nominal `edgeColor` with >1 category now also produces edge legend rows (non-interactive line swatches).
- **graph:** tooltip formatter — `tooltip: { formatter: (item, defaults) => TooltipContent | string | HTMLElement | null }`. Strings/TooltipContent are escaped by the library, an `HTMLElement` is trusted (host owns sanitization), `null` suppresses the tooltip. Hover callback ordering is guaranteed: edge state clears (`onEdgeHover(null)`) before `onNodeHover(node)` fires, so hosts can drop their hand-written race guards.
- **graph:** data-update transitions — entering nodes spawn at a surviving neighbor (deterministic jitter) and fade in; exiting nodes/edges fade out as non-interactive ghosts; the new sim reheats proportionally to churn with the center force suppressed, so surviving nodes barely move.
- **graph:** deterministic layouts — `layout.seed` hashes node ids (not indices) into initial positions, so adding a node no longer shifts every other node's start. Plain-language physics presets: `energy: 'gentle' | 'balanced' | 'energetic'` and `settle: 'quick' | 'balanced' | 'thorough'`; raw force fields still win when set.
- **graph:** encoding upgrades — new `nodeOpacity` channel (quantitative → [0.25, 1], `scale.range` overrides); `sort` and `highlight` on graph channels (`nodeColor.highlight` pre-dims to the listed categories at mount); `nodeSize` honors `scale.type: 'linear' | 'sqrt'`, `scale.domain`, and `scale.range`; legend entries carry `count`.
- **graph:** opt-in physics feel — `interaction: { springyDrag: true }` (dragged node pulls its neighborhood, ≤5000 nodes) and `interaction: { cursorRepulsion: true }` (nodes drift away from the pointer, ≤2000 nodes, disabled under `prefers-reduced-motion`). Both off by default.
- **graph:** hover behavior config — `interaction: { hover: { mode: 'neighbors' | 'category' | 'node' | 'none', dimOpacity } }` and `select: { flyTo: true }` to fly the camera on selection.
- **graph:** React/Vue/Svelte wrappers thread the full new API + events. Function-valued options (tooltip formatter, camera/legend/highlight callbacks) ride stable refs, so per-render closures never recreate the graph; theme/darkMode-only remounts suppress the entrance replay, while React StrictMode dev remounts still play it.
- **scatter:** add `mark.trendline` to opt out of the auto regression line (`mark: { type: 'point', trendline: false }`). It defaulted to always-on and competed with author-drawn reference lines — a manual x=y diagonal in a separate layer produced two diagonals. Default behavior is unchanged.
- **scatter:** bubble size scale now honors `encoding.size.scale.domain` and `encoding.size.scale.range`. An explicit domain wider than the data keeps the largest datum below the max radius (so dense clusters stop blobbing together) and an explicit range caps the radii outright. The scale also clamps, so an author-narrowed domain never produces out-of-range radii.
- **endpoint-labels:** right-side per-series label column for multi-series line/area charts. Renders a chip+bar swatch (matching the redesigned legend), the colored series name, and a muted formatted value below. Auto-takes over from the traditional legend on ≥2-series line/area charts unless the user forces `legend: { show: true }`. Bidirectional collision sweep keeps labels stacked without overlap. Optional open-ring marker terminates the line at the chart's right edge; decorative point marks at the same coordinate are auto-suppressed to avoid double-circles.
- **legend:** redesigned categorical swatch as a rounded chip with a colored bar through its midline. Shared between the traditional legend and the endpoint-labels column so a chart never shows two swatch idioms.
- **annotations:** add `dot` and `subtitle` fields to `TextAnnotation` for editorial pull-quote callouts (open-ring marker at the data point + muted second-tone supporting text).
- **chrome:** editorial chrome system — eyebrow (with leading accent dot), brand watermark with accent dot positioned via real text width, and a metric bar that renders below the chrome row.
- **theme:** generalized light-mode line stroke darkening — hue/saturation-aware so achromatic palettes (grays) pass through unchanged while saturated colors get a perceptual lightness reduction for AA contrast on white backgrounds.
- **palette:** new OKLCH-based cyan-led categorical palette tuned for adjacency contrast (cyan and teal no longer neighbor each other).
- **vanilla:** snap-to-data-point crosshair on multi-series line/area charts with merged tooltip and per-series snap dots.
- **theme:** design token system — `ThemeConfig` now exposes every design-decision field: semantic colors (`positive`, `negative`, `annotationFill`, `annotationText`), `fonts.weights`, all spacing tokens (`chromeToChart`, `chartToFooter`, `axisMargin`), and per-element chrome typography overrides (`fontSize`, `fontWeight`, `lineHeight`, `color` on each chrome element). See the [theming tokens guide](docs/theming-tokens.md#theming-design-tokens) for details and examples.
- **theme:** `TokenValue` type (`string | { light: string; dark: string }`) for explicit light/dark color pairs. When a pair is given, `adaptTheme()` uses the explicit dark value instead of algorithmic adaptation. Works on all color fields in `ThemeConfig` and on chrome element colors.
- **theme:** `seriesStrategy` field controls how categorical colors are assigned based on series count. Default `'palette'` preserves current behavior. `'accent-neutral'` enables editorial conventions where 1-series charts use the accent color, 2-4 series use accent + neutral grays (surface-aware: darkest-first on light backgrounds, brightest-first on dark), and 5+ series use the full palette.
- **theme:** 3 named presets exported from core: `editorial` (current default), `essay` (serif, warm, generous spacing), `wire` (monospace, dense, tight chrome). Import as `import { essay, wire } from '@opendata-ai/openchart-core'` and pass as the `theme` prop.
- **theme:** CSS custom properties (`--oc-*`) now generated from the resolved JS theme at mount time, stamped per-container via `setProperty`. The static values in `tokens.css`/`dark.css` remain as SSR fallback defaults. Two charts with different themes on the same page each get correct custom property values.
- **map:** add choropleth map visualization with world (Equal Earth, Mercator) and US (states, counties) projections. Supports `color` encoding with sequential/diverging scales, continuous legend, entrance animation (shuffled stagger for organic pop-in, bulk fade for >200 features), dark mode, tooltips, and responsive resizing. Camera system with `zoomTo`/`panTo`/`fitBounds`/`resetView` API and declarative `geo.focus` for zoom-to-feature. Integrates with the story layer for scrollytelling narratives. `MapInstance` returned from `createChart()` when spec type is `'map'`.
- **facet:** add faceted charts via `encoding.facet` channel. Splits data into small-multiple panels by a nominal field. Y-axis gridlines shown on all panels, tick labels on leftmost only. X-axis labels on every panel. Panel height auto-grows when too short (with recursion guard).
- **core:** CSS token codegen from single source of truth (`token-definitions.ts`). `tokens.css` and `dark.css` are now generated files; CI drift detection via `check:generated`. New public exports: `CSS_TOKENS`, `CSS_TOKEN_ROOT_SELECTORS`, `cssTokenDefault()`.
- **core:** CSS sourcemaps (`styles.css.map`) now ship in all 5 packages for dev-tools debugging.

### Bug Fixes

- **legend toggle:** y-axis now rebalances to the visible series when a legend item is clicked (previously the dimmed series's domain stayed reserved). Recompiles on toggle so per-series UI (endpoint markers, labels, series-bound chrome) hides and restores cleanly.
- **legend toggle:** color scale stays locked to the unfiltered series list when items are toggled off — visible lines no longer shift palette indices and mismatch their legend swatches.
- **legend toggle:** annotations are suppressed while any series is runtime-hidden. They were authored against the full dataset; the rebalanced scale would otherwise drift their anchors. Restoring all series restores the authored state.
- **legend toggle:** clicking the last visible series is a no-op rather than producing an empty chart with a fully dimmed legend.
- **endpoint-labels:** track lines instead of uniform stacking — labels stay anchored near their series's actual y-position when there's room, and only stack when collisions force it.
- **endpoint-labels:** open-ring marker cx is now offset by its own radius so the line terminates at the circle edge rather than piercing through the center.
- **endpoint-labels:** bidirectional sweep caps each pass so the tail clamp propagates back through the stack instead of stranding mid-stack overlaps.
- **layout:** clamp `margins.top` rollback when metrics rolls back so the chart area never shifts up on retry.
- **layout:** push bottom chrome (source/byline/footer/brand) below bottom legends so they don't overlap.
- **column-labels:** value labels now render in a separate overlay group above all bars (fixes z-order on grouped charts where tall bars obscured labels from shorter neighbors); label y-position corrected to `mark.y - offset - textHeight` with `dominant-baseline: hanging` so the AABB collision box matches the visible glyph top.
- **axes:** y-axis title position is now computed dynamically from the widest tick label width rather than a fixed 45px offset, preventing title/label overlap on charts with wide currency or large-number tick formatting.
- **axes:** x-axis tick thinning threshold reduced so charts with 3–5 categories no longer drop labels on typical container widths.
- **layout:** bottom margin formula no longer double-counts chrome height, eliminating dead space between the x-axis and the footer/watermark row.
- **theme:** chart background defaults to `transparent` so charts inherit the host container's surface color instead of painting an opaque white rect (breaking change — update visual regression baselines if pinning screenshots).
- **areas:** stacked area gradient in light mode fades cleanly to transparent at the base instead of bottoming out at 35% opacity, which was creating a visible colored wash where bands overlapped.
- **renderer:** font smoothing (`-webkit-font-smoothing: antialiased`, `-moz-osx-font-smoothing: grayscale`) applied to all chart text for crisper rendering on macOS and iOS.
- **map:** exclude Antarctica from mercator `fitSize` to prevent polar inflation distorting the viewport.
- **map:** legend positioned directly in `compile-map` to avoid cartesian-specific placement colliding with map subtitles.
- **facet:** y-axis gridlines now render on all panels (previously only the leftmost panel had gridlines).
- **facet:** x-axis labels now render on every panel instead of only the bottom row.

### Internal

- **engine:** unified suppression truth table (`legend/suppression.ts`) consulted by the legend, endpoint-labels, and end-of-line label compute paths so the three stay in sync.
- **engine:** factored `formatEndpointValue` so width prediction (before scales) uses the same formatter the renderer eventually applies.
- **engine:** added bidirectional-sweep fuzz test (200 deterministic trials) asserting stack invariants.
- **css:** adopt cascade layers (`@layer oc.*`) across all 15 CSS partials. Reduced-motion rewritten as a single catch-all in the last-declared layer, replacing the 53-line hand-maintained selector mirror.
- **css:** enable Biome CSS linting (formatter was already active; linter rules are new).
- **vanilla:** deduplicate `EASE_VAR_MAP` and animation-var stamping into shared `animation-vars.ts` (was copy-pasted in 6 renderers). Extract `applySrOnlyStyles` helper into `dom-helpers.ts`.
- **vanilla:** replace hardcoded token fallback strings in `static.ts` and `theme-tokens.ts` with `cssTokenDefault()` imports from core.
- **examples:** rename 43 gallery-defined `--oc-*` CSS custom properties to `--gx-*` to eliminate namespace collision with runtime tokens.

### Features (carryover from prior unreleased work)

- **barlist:** add `BarList` chart type — ranked horizontal bar list with proportional fill bars, color encoding, subtitle fields, value formatting, dark mode, animation, and tooltip support across all framework packages (React, Vue, Svelte, vanilla)
- **tilemap:** add entrance animations with deterministic shuffled stagger for organic tile pop-in
- **tilemap:** expand grid to 12 columns, move ME to its own row for more accurate geography
- **tilemap:** add `oc-tilemap-root` CSS class for token and tooltip scoping
- **tilemap:** add `teal` sequential palette
- **engine:** add window transform for year-over-year, period-over-period, and delta calculations
- **engine:** add relative-time filter ("last N units from max date") for timeseries range toggles
- **vanilla:** add crosshair snap-to-nearest tooltip for timeseries charts
- **engine:** add compound axis labels for multi-level temporal formatting
- **marks:** add `size` prop to `MarkDef` for fixed bar/column thickness in pixels
- **marks:** add `'pill'` value for `cornerRadius` to fully round bar/column ends
- **marks:** add `'endpoints'` value for `point` to show only first/last point per series (hollow circles)
- **marks:** add `color` prop to `LabelConfig` for a fixed label color override
- **encoding:** allow `axis: false` on x/y channels to suppress axis entirely (no space reserved)
- **scales:** tighten `nice()` domain when `scale.zero: false` to avoid over-rounding below data range
- **areas:** auto-generate top-to-bottom fade gradient when no explicit fill is set on area marks
- **renderer:** expand SVG clip-path vertically to accommodate point mark radius so endpoints aren't clipped

### Bug Fixes

- **tilemap:** remove tile stroke (cleaner look at small sizes)
- **tilemap:** fix dark mode class management on mount/destroy lifecycle
- **barlist:** fix resize feedback loop by adding `width: 100%; height: 100%` to `oc-barlist-root` and rendering SVG with `viewBox` + CSS width instead of absolute pixel attributes

## [6.25.4] - 2026-04-24

### Features

- **labels:** add boolean shorthand for labels spec

## [6.25.3] - 2026-04-23

### Bug Fixes

- **axes:** restore all y-axis labels on horizontal bar charts and improve x-axis band label thinning

## [6.25.2] - 2026-04-23

### Features

- **layer:** add zIndex to ChartSpec for controlling layer render order

## [6.25.1] - 2026-04-23

### Features

- centralize responsive layout metrics and fix mobile chart alignment

## [6.25.0] - 2026-04-22

### Features

- dual-axis combo charts with independent y-scales

## [6.24.2] - 2026-04-22

### Features

- **annotations:** add halo prop to text annotations

## [6.24.1] - 2026-04-22

### Features

- area y2 bands, annotation responsiveness, bar label improvements

## [6.24.0] - 2026-04-19

### Features

- responsive layout improvements for narrow viewports

### Bug Fixes

- **sankey:** thread measureText through sankey pipeline for accurate text wrapping

## [6.23.1] - 2026-04-14

### Bug Fixes

- **engine:** declare builtin.ts as side-effectful to prevent tree-shaking

## [6.23.0] - 2026-04-14

_No user-facing changes (release pipeline fix)._

## [6.22.0] - 2026-04-14

_No user-facing changes (release pipeline fix)._

## [6.21.0] - 2026-04-14

### Refactor

- **engine:** split axes.ts into ticks and thinning modules
- **engine:** extract pure helpers from compile.ts into compile/ subfolder
- **engine:** extract density filter from bar/column/dot/pie labels
- **vanilla:** extract renderMarks, renderAxes, renderAnnotations, renderLegend, renderChrome, renderBrand into dedicated renderer modules
- **vanilla:** extract svg-dom helpers from svg-renderer

### Bug Fixes

- **engine:** fix continuous axis tick collapse using step-down re-request
- **engine:** strip temporal axes from snapshot to fix macOS/Linux divergence

### Tests

- **engine:** add compile-snapshot integration test as Step 7 oracle

## [6.20.0] - 2026-04-13

### Refactor

- **engine:** extract `formatLabelValue` shared helper for bar/column/dot, remove four duplicate copies
- **core:** extract `wrapText` helper from vanilla renderers (now a public export); sankey keeps heuristic-only wrapping
- **engine:** extract `measureLegendWrap` helper so legend and sankey share one row-wrap implementation
- **vanilla:** remove vestigial 100ms resize delay; chart and sankey mount timing now match
- **vanilla:** unify gradient and clip-path ID generation via `nextSvgId` (gradient IDs stay `oc-grad-N`; clip-path IDs move from random hex to `oc-clip-N`)
- **engine:** de-duplicate legend geometry constants (`SWATCH_SIZE`, `SWATCH_GAP`, `ENTRY_GAP`) into a single export

### Tests

- Add characterization tests pinning v6.14-v6.19 shipped behaviors: horizontal bar gradient orientation, multi-chart gradient ID uniqueness, sankey node-label wrap at narrow widths, sankey `nodeSort`, text-measure 0.57 ratio, top-legend 4px spacing
- Add Playwright visual regression harness with 8 baseline scenarios (bar, gradient bar, multi-series line, stacked column, sankey, pie with legend, annotations, watermark)

## [6.19.3] - 2026-04-11

### Bug Fixes

- **engine:** use vertical overlap detection for y-axis tick thinning
- chrome maxWidth 5px safety buffer to prevent title overflow on mobile

## [6.19.2] - 2026-04-10

### Bug Fixes

- text width ratio, brand reserve, top legend spacing, and breakpoint annotations

## [6.19.1] - 2026-04-10

### Bug Fixes

- auto-orient gradients for horizontal bars and improve validation suggestion
- explicit color ranges, loose filter equality, gradient ID collisions, and dark mode category colors

## [6.19.0] - 2026-04-10

### Features

- **sankey:** add `nodeSort` prop for explicit node ordering
- **sankey:** add maxWidth-based text wrapping for node labels
- selective `categoryColors`, legend auto-suppression, tick defaults, and docs

## [6.18.0] - 2026-04-10

### Features

- **engine:** refactor annotations and compile into focused modules

## [6.17.0] - 2026-04-10

### Bug Fixes

- create release tags via GitHub API for verified signatures

## [6.16.0] - 2026-04-09

### Bug Fixes

- replace release-please with manual release script
- graph viewport improvements and annotation text halos

## [6.15.1] - 2026-04-08

### Bug Fixes

- negative value bar handling

## [6.15.0] - 2026-04-08

### Features

- consolidate table stories, add gradient fills, and fix temporal scale defaults

## [6.14.0] - 2026-04-07

### Features

- **engine:** refactor annotations and compile into focused modules
- **spec:** Vega-Lite spec alignment and release readiness (#64)
- **core:** add configurable watermark opt-out
- **chart:** add gradient fill support for chart marks (#60)
- **chart:** add grouped/dodged bar and column charts via stack encoding
- **sankey:** sankey label positions spec

### Bug Fixes

- consolidate table stories, add gradient fills, and fix temporal scale defaults
- scale domain, sort defaults, stacked area lines, and tooltip series fields
- several issues found in the core engine (title calculation, formatting, etc)
- negative value bar handling
- add ${version} to group PR title pattern

## [6.13.1] - 2026-04-06

### Bug Fixes

- several issues found in the core engine (title calculation, formatting, etc)

## [6.13.0] - 2026-04-05

### Features

- Vega-Lite spec alignment and release readiness (#64)

## [6.12.0] - 2026-04-05

### Features

- add configurable watermark opt-out

## [6.11.0] - 2026-04-02

### Features

- add gradient fill support for chart marks (#60)

## [6.10.0] - 2026-04-01

### Features

- add grouped/dodged bar and column charts via stack encoding

## [6.9.0] - 2026-04-01

### Features

- sankey label positions spec

## [6.8.0] - 2026-03-31

### Features

- **sankey:** add linkOpacity spec option for user control
- **sankey:** add valueFormat for tooltip and ARIA label formatting

### Bug Fixes

- address 6 editorial feedback issues
- **sankey:** address code review findings

## [6.7.1] - 2026-03-30

### Documentation

- add gentle OpenData references as a data source

## [6.7.0] - 2026-03-30

### Features

- add label prefix option and update brand watermark to tryOpenData.ai

## [6.6.0] - 2026-03-29

### Features

- add sankey diagram visualization type (#52)

### Bug Fixes

- sankey link rendering, animation, watermark, and legend layout

## [6.5.2] - 2026-03-26

### Bug Fixes

- skip annotation margin at compact breakpoints, remove caret connector, improve animation resize handling

## [6.5.1] - 2026-03-26

### Bug Fixes

- correct AnimationStagger.delay default in JSDoc (30 -> 80)

## [6.5.0] - 2026-03-26

### Features

- add CSS entrance animations and modularize styles

## [6.4.1] - 2026-03-26

### Bug Fixes

- move ignoreDeprecations to package tsconfigs

## [6.4.0] - 2026-03-26

### Features

- add rich chart editing with selection, deletion, and inline text editing

## [6.3.0] - 2026-03-26

### Features

- address all FEATURE-REQUESTS.md bugs and feature requests

## [6.2.1] - 2026-03-23

### Bug Fixes

- match temporal tick formatting to scale timezone

## [6.2.0] - 2026-03-23

### Features

- **graph:** add scale config to graph encoding channels and fix color precedence

## [6.1.5] - 2026-03-23

### Bug Fixes

- use UTC methods for temporal granularity and support custom axis/tooltip date formats

## [6.1.2] - 2026-03-23

### Bug Fixes

- improve chart margin computation for labels and annotations
- reserve bottom space for brand watermark in chrome layout
- y-axis title margin and default padding

## [6.0.0] - 2026-03-21

### Breaking Changes

- `createChart` and `ChartInstance.update()` now accept `ChartSpec | GraphSpec` instead of `VizSpec`. Passing a `TableSpec` to `createChart` was always a runtime error, this makes it a compile error.

### Features

- add hiddenSeries filtering, graph edge hover/styles, JPG export, and simulation config
- add label format support to column charts and extract shared formatter
- add responsive overrides, legend hiding, and chrome text wrapping
- add SeriesStyle type for per-series visual overrides
- **core:** add areaChart, donutChart, and dotChart builder functions
- implement seriesStyles in line chart compute pipeline
- **layout:** prevent annotation/label/brand overlap with improved obstacle detection
- narrow createChart types, fix remount bugs, add Visualization component
- rename packages from @opendata-ai/* to @opendata-ai/openchart-*
- **responsive:** height-aware layout, chrome compression, and legend overflow
- space-aware axis tick density and rotated label support
- unified chart element editing system

### Bug Fixes

- **css:** remove height:100% from chart container to fix iOS clipping
- dark-mode theme preservation, graph visual tuning, and tooltip/legend toggle
- **graph:** support viz-dark class on wrapper element in CSS selectors
- move bun-symlink-resolver to scripts/ so it's not gitignored
- **svg:** prevent chart title clipping on iOS Safari

## [2.11.0] - 2026-03-14

### Features

- **layout:** prevent annotation/label/brand overlap with improved obstacle detection
- **axes:** text-aware tick density prevents label overlap

## [2.10.0] - 2026-03-12

### Features

- **responsive:** height-aware layout, chrome compression, and legend overflow
- **graph:** use fit-content to collapse container after canvas shrink

## [2.9.1] - 2026-03-12

### Bug Fixes

- **graph:** top-align fitBounds to eliminate dead space on mobile

## [2.9.0] - 2026-03-12

### Features

- **annotations:** interpolate positions for out-of-domain values on categorical scales

## [2.8.1] - 2026-03-12

### Bug Fixes

- **graph:** support viz-dark class on wrapper element in CSS selectors
- **graph:** apply theme colors and dark mode class to graph wrapper

## [2.8.0] - 2026-03-09

### Features

- Add responsive overrides, legend hiding, and chrome text wrapping

### Bug Fixes

- Move bun-symlink-resolver to scripts/ so it's not gitignored

## [2.7.0] - 2026-03-09

### Features

- Add label format support to column charts and extract shared formatter

## [2.6.0] - 2026-03-09

### Features

- Add format strings, label anchors, series styles, and dark mode docs

### Bug Fixes

- Resolve lint warnings in bar labels formatter

## [2.5.0] - 2026-03-09

### Features

- Add SeriesStyle type for per-series visual overrides
- Implement seriesStyles in line chart compute pipeline
- Export styles.css from all framework packages

### Bug Fixes

- Consolidate brand watermark into single tspan-based text element

## [2.4.0] - 2026-03-08

### Features

- Space-aware axis tick density and rotated label support

## [2.3.5] - 2026-03-06

### Bug Fixes

- Extract brand constants in table renderer

## [2.3.4] - 2026-03-06

### Bug Fixes

- Align canvas brand watermark opacity with SVG and table renderers

## [2.3.3] - 2026-03-06

### Bug Fixes

- Extract brand min-width constant in canvas renderer

## [2.3.2] - 2026-03-06

### Bug Fixes

- Add missing font-weight to table brand watermark

## [2.3.1] - 2026-03-06

### Bug Fixes

- Increase bottom padding on graph watermark to match right padding

## [2.3.0] - 2026-03-06

### Features

- Export core and engine dependencies from client libs so consumers only need a single dependency

## [2.2.1] - 2026-03-06

### Bug Fixes

- Preserve user-provided colors when theme is already dark
- Support transparent backgrounds in dark-mode adapter
- Add tooltip and legend toggle props to Graph components
- Reduce max node radius, label font sizes, and glow intensity

## [2.1.0] - 2026-03-04

### Features

- Visual QA audit fixes and documentation improvements
- Auto-sort line and area chart data by x-axis

### Bug Fixes

- Make publish workflow idempotent for re-runs

## [2.0.0] - 2026-03-03

### Breaking Changes

- `createChart` and `ChartInstance.update()` now accept `ChartSpec | GraphSpec` instead of `VizSpec`. Passing a `TableSpec` to `createChart` was always a runtime error - this makes it a compile error. The same narrowing applies to `<Chart>` component props and `useChart` hooks across React, Vue, and Svelte.

### Features

- Add areaChart, donutChart, and dotChart builder functions
- Narrow createChart types, fix remount bugs, add Visualization component
- Rename packages from @opendata-ai/* to @opendata-ai/openchart-*

## [1.1.0] - 2026-03-02

### Features

- CodeRabbit and npm publish
- Unified chart element editing system
- New visualize-data skill marketplace plugin

### Bug Fixes

- Replace as any with proper types in engine tests, tone down Claude hook

## [1.0.0] - 2026-02-28

### Added

- Initial release of `@opendata-ai/openchart-core`, `@opendata-ai/openchart-engine`, `@opendata-ai/openchart-vanilla`, `@opendata-ai/openchart-react`, `@opendata-ai/openchart-vue`, `@opendata-ai/openchart-svelte`
- Chart types: line, area, bar, column, scatter, dot, pie, donut
- Data tables with sort, search, pagination, heatmap, sparklines, inline bars, category colors
- Force-directed graph visualization with canvas rendering
- Declarative annotation system (reference lines, ranges, text callouts)
- Dark mode support (auto, force, off)
- Deep-mergeable theme system
- Auto-generated accessibility (alt text, ARIA labels, keyboard navigation)
- Responsive breakpoint-aware layout
- Export to SVG, PNG, CSV
