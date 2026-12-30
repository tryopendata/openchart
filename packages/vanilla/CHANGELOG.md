# Changelog

## [10.1.1](https://github.com/tryopendata/openchart/compare/core-v10.1.0...core-v10.1.1) (2026-12-30)

The packages have no code changes since 10.1.0. This release covers the repository's test tooling, contributor instructions and website.

## [10.1.0](https://github.com/tryopendata/openchart/compare/core-v10.0.2...core-v10.1.0) (2026-12-30)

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

## [10.0.2](https://github.com/tryopendata/openchart/compare/core-v10.0.1...core-v10.0.2) (2026-12-29)

### Fixed

- Large charts with numeric labels resize faster after the entrance animation. The renderer reuses one hidden SVG to measure the labels in each layout pass.

## [10.0.1](https://github.com/tryopendata/openchart/compare/core-v10.0.0...core-v10.0.1) (2026-12-26)

### Added

- PNG, JPG and WebP exports take `backgroundColor`, painted behind the chart, and `colorSpace: 'srgb' | 'display-p3'`. Together they produce an opaque sRGB file for email and newsletters. Output is unchanged when neither is set ([#257](https://github.com/tryopendata/openchart/issues/257)).

### Fixed

- Map legends no longer print `%` or `$` on its own line when the symbol comes from the channel's `format`. The labels already show it. A unit supplied in `fields` still prints ([#258](https://github.com/tryopendata/openchart/issues/258)).
- The table pagination row lines up with the cells above it at every density and in the cards and priority layouts ([#259](https://github.com/tryopendata/openchart/issues/259)).

## [10.0.0](https://github.com/tryopendata/openchart/compare/core-v10.0.0-rc.4...core-v10.0.0) (2026-12-25)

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

## [10.0.0-rc.4](https://github.com/tryopendata/openchart/compare/core-v10.0.0-rc.3...core-v10.0.0-rc.4) (2026-12-24)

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

## [10.0.0-rc.3](https://github.com/tryopendata/openchart/compare/core-v10.0.0-rc.2...core-v10.0.0-rc.3) (2026-12-21)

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

## [10.0.0-rc.2](https://github.com/tryopendata/openchart/compare/core-v10.0.0-rc.1...core-v10.0.0-rc.2) (2026-12-20)

The second v10 release candidate. Install it with `npm install --save-exact @opendata-ai/openchart-react@10.0.0-rc.2` (or the package you use). The `next` tag tracks prereleases. The `latest` tag stays on v9.

### Changed

- Wrapped facet grids with a shared x scale draw the x axis only on the lowest panel in each column, as row facets already did. A panel above an empty slot in a ragged last row keeps its axis. Rows without an axis no longer reserve space for one, so panels sit closer together ([#219](https://github.com/tryopendata/openchart/issues/219)). Set `resolve.scale.x: "independent"` to give every panel its own axis.
- A `column` facet honors `columns` as the number of panels per row. Without it, panels stay in one row until they would fall under the 200px minimum width, then wrap. Validation reports a `columns` value on a `column` facet that isn't a positive integer, as it does for `facet` ([#218](https://github.com/tryopendata/openchart/issues/218)).

### Fixed

- Faceted charts no longer leave extra blank space between the bottom row's axis and the source line ([#221](https://github.com/tryopendata/openchart/issues/221)).
- A facet grid that grows to fit its panels grows to exactly the 100px panel minimum. Before this fix, panels could end up a few pixels under the minimum, and a hidden x axis still added height to every row. Auto-height browser mounts no longer add their own estimate on top of the engine's growth ([#220](https://github.com/tryopendata/openchart/issues/220)).
- Searching a paginated table announces the number of matches across all pages, not just the current page ([#216](https://github.com/tryopendata/openchart/issues/216)).

## [10.0.0-rc.1](https://github.com/tryopendata/openchart/compare/core-v9.18.1...core-v10.0.0-rc.1) (2026-12-17)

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

## [9.18.1](https://github.com/tryopendata/openchart/compare/core-v9.18.0...core-v9.18.1) (2026-12-17)

### Fixed

- Map descriptions now distinguish the regions drawn from the regions with color data. A map of 51 regions with values for two reports both counts, even when an inset repeats a region ([#212](https://github.com/tryopendata/openchart/issues/212)).
- Tables keep the totals label visible when the first column has a sum. Long labels wrap above the sums in the live table and in SVG and PNG exports ([#213](https://github.com/tryopendata/openchart/issues/213)).
- Clicking a chart mark to place a text annotation keeps the editor focused so you can type immediately ([#214](https://github.com/tryopendata/openchart/issues/214)).

## [9.18.0](https://github.com/tryopendata/openchart/compare/core-v9.17.0...core-v9.18.0) (2026-12-15)

### Added

- [Chart sequences](https://openchart.steamfield.io/docs/behavior/sequences/) let readers play, pause, replay and scrub through timed views of an SVG line chart. Use a separate `SequenceSpec` to highlight series, zoom the axes and reveal annotations without changing the base chart. Version 1 supports a single panel with a time axis, a linear y-axis and series identified by color (#210).
- Import `chartSequence` from `@opendata-ai/openchart-vanilla/sequence` to attach a sequence to a chart. React, Vue and Svelte also accept `sequence` and `onSequenceDiagnostic`. Step navigation remains available with reduced motion.
- Validate and prepare sequences without a browser using `sequenceCapability`, `validateSequence` and `prepareSequence`. Export a settled step with `renderSequenceStepSVG` from `@opendata-ai/openchart-vanilla/static`. The core package includes the [sequence JSON schema](https://github.com/tryopendata/openchart/blob/core-v9.18.0/packages/core/schema/sequence.schema.json).
- Maps can [zoom from the world to city districts](https://openchart.steamfield.io/docs/behavior/sequences/#from-the-world-to-austins-council-districts). Set `geo.zoom.maxZoom` above 40 to raise the focus limit. Deep zooms keep the destination in view as the camera moves.

### Fixed

- Map tooltips remain accessible when the pointer crosses a larger region into a district inside it. Returning to the full map works after manual zoom and during a resize. Turning on reduced motion ends an active camera move at its destination.

## [9.17.0](https://github.com/tryopendata/openchart/compare/core-v9.16.1...core-v9.17.0) (2026-12-11)


### Features

* track GitHub repo clicks and blog install copies ([82bdcda](https://github.com/tryopendata/openchart/commit/82bdcda))
* tween map flow lines on update (#192) ([94f9a6c](https://github.com/tryopendata/openchart/commit/94f9a6c))
* render map flow lines as tapered filled shapes (#192) ([802d97b](https://github.com/tryopendata/openchart/commit/802d97b))
* flow labels and size keys avoid the filled flow shapes (#192) ([c2c04ba](https://github.com/tryopendata/openchart/commit/c2c04ba))
* flow shape contract for zoom and tweens ([5a3948e](https://github.com/tryopendata/openchart/commit/5a3948e))
* tapered filled flow shapes for map flow lines (#192) ([a72ec6e](https://github.com/tryopendata/openchart/commit/a72ec6e))
* bundle map flow lines that share an origin or destination (#192) ([ca086e0](https://github.com/tryopendata/openchart/commit/ca086e0))
* direct value labels on map flow lines (#192) ([4630152](https://github.com/tryopendata/openchart/commit/4630152))
* width and color keys for map flow lines (#192) ([2a2b36d](https://github.com/tryopendata/openchart/commit/2a2b36d))
* fade flow lines from origin to destination (#192) ([13e9fcf](https://github.com/tryopendata/openchart/commit/13e9fcf))
* hover, click and keyboard for map flow lines (#192) ([46fd136](https://github.com/tryopendata/openchart/commit/46fd136))
* draw the map line width key and line color keys (#192) ([3ea8380](https://github.com/tryopendata/openchart/commit/3ea8380))
* keep flow line strokes at screen width under map zoom (#192) ([86982c8](https://github.com/tryopendata/openchart/commit/86982c8))
* compile map flow lines (#192) ([03003c4](https://github.com/tryopendata/openchart/commit/03003c4))
* validate the map lines layer (#192) ([30f3352](https://github.com/tryopendata/openchart/commit/30f3352))
* draw map flow line marks (#192) ([e322df4](https://github.com/tryopendata/openchart/commit/e322df4))


### Bug Fixes

* measure the host when a debounced resize fires (#209) ([6db899f](https://github.com/tryopendata/openchart/commit/6db899f))
* main CI after the flow-lines merge ([7ed60d7](https://github.com/tryopendata/openchart/commit/7ed60d7))
* final review fixes for map flow lines (#192) ([693a486](https://github.com/tryopendata/openchart/commit/693a486))
* neutral width-key samples for data-colored flows; spec comment fixes ([182a51d](https://github.com/tryopendata/openchart/commit/182a51d))
* flow line key placement and label obstacles (#192) ([481ee80](https://github.com/tryopendata/openchart/commit/481ee80))
* flow labels hug their arrowheads; bundling is fan-out only (#192) ([a7a4488](https://github.com/tryopendata/openchart/commit/a7a4488))
* point and line color keys no longer dim the regions on hover ([131ea40](https://github.com/tryopendata/openchart/commit/131ea40))


### Refactoring

* drop legacy flow stroke fields; phase 5 review fixes (#192) ([f4ce124](https://github.com/tryopendata/openchart/commit/f4ce124))
* extract line hover restoration ([455d785](https://github.com/tryopendata/openchart/commit/455d785))

## [9.16.1](https://github.com/tryopendata/openchart/compare/core-v9.16.0...core-v9.16.1) (2026-12-10)

### Fixed

- A chart host with its own height and a smaller `min-height` (`height: 500px; min-height: 300px`, or a stretched flex or grid item) keeps its full height on `setTheme`, `update` and resize instead of dropping to the `min-height`. A `box-sizing: border-box` host's `min-height` no longer counts its padding and border as chart height. Maps got the same fix in 9.16.0.
- Chart, layer and race specs reject a non-positive or non-finite `width` or `height` with a validation error at `/width` or `/height` (or the layer's own path), as map and tile map specs do. Previously a `width: 0` or `height: -1` compiled silently.
- Graph attribution footers wrap with the same text measurement that sized them, so at narrow widths a multi-line brand no longer overflows its box and clips its last line.

## [9.16.0](https://github.com/tryopendata/openchart/compare/core-v9.15.1...core-v9.16.0) (2026-12-10)

### Added

- Map (`type: 'map'`) and tile map (`type: 'tilemap'`) specs take `width`, `height` and `chromeLayout`, the same fields chart specs have. An authored size overrides the host's size in `createChart`, `compileGeoMap`, `compileTileMap`, playback maps and static SVG/PNG export, so a map keeps its height wherever the spec goes. With the default `chromeLayout`, the figure is exactly `height` tall; `'grow'` adds the title, subtitle and source on top. The map projection fits and centres in the box without stretching, and tile maps keep square tiles and pad the extra space. Playback controls sit below the authored height, as they do for charts. A non-positive or non-finite `width` or `height` is a validation error at `/width` or `/height`. Specs without these fields render exactly as before (#208).

### Fixed

- A visualization inside a CSS-transformed ancestor (`transform: scale(…)`, a zoomable canvas, a slide thumbnail) lays out at its host's layout size instead of its on-screen size, so the same host draws the same SVG at every ancestor scale. Every mount (chart, layer, map, tile map, bar list, sankey, table, graph, race) measures its host through one shared helper that keeps fractional pixels, and tables no longer drop to their compact layout under a scaled ancestor. Tooltips, the inline text editor, series search, you-draw-it controls, map zoom controls and pointer hit testing land on their marks at any scale. `TooltipManager.show(x, y)` takes screen-pixel offsets from the container's border box, as it effectively did before at scale 1 (#207).

## [9.15.1](https://github.com/tryopendata/openchart/compare/core-v9.15.0...core-v9.15.1) (2026-12-09)

### Fixed

- A map's size key picks its corner by the regions' outlines and the point symbols, not the regions' bounding boxes, so a corner over open water inside a large region counts as clear. When every corner still draws over marks, the key stays on the map at full map size, on an 80% panel instead of the 50% scrim, so the marks under it don't show through its circles. The layout flags this as `pointSizeLegend.overMarks` (#202).

## [9.15.0](https://github.com/tryopendata/openchart/compare/core-v9.14.1...core-v9.15.0) (2026-12-09)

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

## [9.14.1](https://github.com/tryopendata/openchart/compare/core-v9.14.0...core-v9.14.1) (2026-12-09)

### Changed

- A point chart with a nominal or ordinal x or y (a dot plot) no longer draws the default trend line, which fit the sort order of the categories rather than a relation in the data. `trendline: true` or a trendline config still draws it (#180).
- A map too short for its authored `geo.insets` no longer throws `GEO_INSET_SPACE`. Insets shrink to fit, down to 32px wide, as long as the main map keeps at least half the map's height, and any that still don't fit are dropped. The compile result reports each with a `GEO_INSET_SCALED` or `GEO_INSET_DROPPED` warning, and a dropped inset's regions and points are not drawn. Specs that are invalid at any size still throw (#184).

### Fixed

- `responsive.preserveEnd` no longer removes category labels from a band x axis whose labels are already rotated to fit (#179).
- A point chart with a nominal y labels every category when the labels fit the axis height, instead of every few. They thin only when they would collide (#181).
- With `responsive.preserveEnd`, the end tick label no longer runs into the previous label once it is pulled inside the chart edge at narrow widths. The previous label is dropped instead (#183).
- End-of-line series labels that stack taller than the plot no longer overlap. They drop to names only, then fall back to the legend or the series summary, and as a last resort drop the labels that don't fit (#182).

## [9.14.0](https://github.com/tryopendata/openchart/compare/core-v9.13.0...core-v9.14.0) (2026-12-08)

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

## [9.13.0](https://github.com/tryopendata/openchart/compare/core-v9.12.0...core-v9.13.0) (2026-12-06)

### Added

- `select(ref, { focus: false })` selects a chart element without moving focus, on the vanilla chart and the React, Vue and Svelte handles. Controlled `selectedElement` updates in the adapters use it, so they no longer take focus from the host page (#177).

### Fixed

- Under a color highlight, the responsive series summary now lists only the highlighted series; muted series stay identified by the legend. The summary reserves only the space its rows use, returning unused height to the plot (#176).
- Programmatic `chart.select(ref)` focuses the chart without scrolling the page (#177).
- Inline y-axis tick labels keep their 6px gridline offset through animated updates, including entering and exiting ticks (#178).

## [9.12.0](https://github.com/tryopendata/openchart/compare/core-v9.11.0...core-v9.12.0) (2026-12-05)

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

## [9.11.0](https://github.com/tryopendata/openchart/compare/core-v9.10.0...core-v9.11.0) (2026-12-05)

### Added

- `timeUnit` transforms take `utc: true` to read offset-less ISO text as UTC and take components with UTC getters, so a date like `2024-01-01` no longer shifts a period in negative-offset time zones (#174). `output: 'start'` returns the period's first day as ISO date text for truncating units, and the new units `yearquarter` and `yearweek` group by quarter and by week. Defaults are unchanged.
- A `downsample` transform (`{ downsample: { points, x, y, groupby? } }`) thins each series to `points` rows with Largest-Triangle-Three-Buckets, keeping the first, last and peak points, per group and per `y` field, in input order.
- The `window` transform takes `frame: [before, after]` (rows; `null` is unbounded; default `[null, 0]`) and the frame aggregates `mean`, `sum`, `min`, `max` and `count`.

### Fixed

- Window transforms parse sort keys once per row and look up rank ties in a map, so a 20,000-row partitioned window runs in about 19 ms instead of 185 ms, with identical output.

## [9.10.0](https://github.com/tryopendata/openchart/compare/core-v9.9.0...core-v9.10.0) (2026-12-02)

### Added

- Browser-free `renderStaticPNG` and font-backed `createFontMeasure` in the opt-in `@opendata-ai/openchart-vanilla/static-png` entry, using supplied WOFF2, WOFF, TTF or OTF bytes, including variable weights. Install its optional peers for WASM PNG rendering of charts, tables and geo maps; the SVG-only `./static` entry needs none of them. Missing peers produce typed errors with install commands.

## [9.9.0](https://github.com/tryopendata/openchart/compare/core-v9.8.1...core-v9.9.0) (2026-12-02)


### Features

* add the GitHub star button to the nav and footer (#165) ([7606ec7](https://github.com/tryopendata/openchart/commit/7606ec7))

## [9.8.1](https://github.com/tryopendata/openchart/compare/core-v9.8.0...core-v9.8.1) (2026-12-01)


### Features

* colors.defaultSequential picks the default sequential ramp; supplied export fonts accept weight ranges ([c8fe63c](https://github.com/tryopendata/openchart/commit/c8fe63c))
* rename chrome textAlign to align, honor explicit ThemeLogo.width ([4912daf](https://github.com/tryopendata/openchart/commit/4912daf))
* spec locale in maps, map playback, races, sankey and graphs ([5e30e9e](https://github.com/tryopendata/openchart/commit/5e30e9e))
* reload when a chrome font family finishes loading ([1ceb47c](https://github.com/tryopendata/openchart/commit/1ceb47c))
* continuous ramp light/dark pairs and in-place setTheme for chart, table and map ([e660da7](https://github.com/tryopendata/openchart/commit/e660da7))
* built-in locale definitions for number, date and alt-text formatting, with unsupported-locale warnings ([dc5d014](https://github.com/tryopendata/openchart/commit/dc5d014))
* theme title font, header and footer alignment, source prefix and logo placement ([6cff5cf](https://github.com/tryopendata/openchart/commit/6cff5cf))


### Bug Fixes

* chrome.logo: false hides the theme logo in charts (#166) ([df369e2](https://github.com/tryopendata/openchart/commit/df369e2))
* Machado 2009 colorblind simulation and CIE76 distinguishability (#162); 12px ticks in wire and terminal (#163) ([9a38a02](https://github.com/tryopendata/openchart/commit/9a38a02))
* check font readiness per weight and warn on rejected loads ([9acbfaa](https://github.com/tryopendata/openchart/commit/9acbfaa))
* qualify point overlay reader keys with the series (#152) ([41dad4f](https://github.com/tryopendata/openchart/commit/41dad4f))
* track the hovered map point instead of reading its inline filter ([c87feb8](https://github.com/tryopendata/openchart/commit/c87feb8))
* keep symbol point hover and tooltip across map setTheme ([4825d58](https://github.com/tryopendata/openchart/commit/4825d58))
* keep table row disclosures, summary focus and update font measuring correct ([b108067](https://github.com/tryopendata/openchart/commit/b108067))
* sparkline thousands keep every digit and round halves away from zero; docs review fixes ([24510ba](https://github.com/tryopendata/openchart/commit/24510ba))
* measure table and graph chrome and re-lay out when fonts load ([32e98c4](https://github.com/tryopendata/openchart/commit/32e98c4))
* request chrome-only webfonts with fonts.load before re-laying out ([51609ee](https://github.com/tryopendata/openchart/commit/51609ee))
* compare theme structurally before calling setTheme ([3081e8c](https://github.com/tryopendata/openchart/commit/3081e8c))
* keep the open map tooltip through setTheme ([48d0b88](https://github.com/tryopendata/openchart/commit/48d0b88))
* locale minus in raw numbers, library formatter in sparkline labels, bounded tag cache ([ad4af54](https://github.com/tryopendata/openchart/commit/ad4af54))
* degrade malformed color ramps and validate ramps and layer locales ([d2ffb0a](https://github.com/tryopendata/openchart/commit/d2ffb0a))
* arc mark data carries the slice aggregate for repeated categories and Other (#160) ([1bf22f5](https://github.com/tryopendata/openchart/commit/1bf22f5))
* include the series in aggregate reader identities for line points (#152) ([7dfef5c](https://github.com/tryopendata/openchart/commit/7dfef5c))
* keep open table row disclosures across resizes and re-renders (#158) ([987a735](https://github.com/tryopendata/openchart/commit/987a735))
* font watch from compiled chrome, one shared watcher per mount, table reports without rebuilding ([d019c3d](https://github.com/tryopendata/openchart/commit/d019c3d))
* review fixes for heading inheritance, body-family measurement, graph logo band, logo-only footers, xlink, eyebrow and race prefix ([bb0b4f8](https://github.com/tryopendata/openchart/commit/bb0b4f8))
* paint resolved logo boxes in table and graph headers, center beside a top-right logo, keep host font measurement ([36c1da2](https://github.com/tryopendata/openchart/commit/36c1da2))
* setTheme keeps waiting entrances, focus, tooltips, drag and search state; themed schemes after normalization; docs ([73ce025](https://github.com/tryopendata/openchart/commit/73ce025))
* keep en-US precision in localized accessibility text, guard malformed locales, widen locale tests ([3359f95](https://github.com/tryopendata/openchart/commit/3359f95))
* cap logo size, guard malformed logo and prefix input, and tighten validation and sweep checks ([1ade2c6](https://github.com/tryopendata/openchart/commit/1ade2c6))

## [9.8.0](https://github.com/tryopendata/openchart/compare/core-v9.7.1...core-v9.8.0) (2026-12-01)


### Features

* colors.defaultSequential picks the default sequential ramp; supplied export fonts accept weight ranges ([c8fe63c](https://github.com/tryopendata/openchart/commit/c8fe63c))
* rename chrome textAlign to align, honor explicit ThemeLogo.width ([4912daf](https://github.com/tryopendata/openchart/commit/4912daf))
* spec locale in maps, map playback, races, sankey and graphs ([5e30e9e](https://github.com/tryopendata/openchart/commit/5e30e9e))
* reload when a chrome font family finishes loading ([1ceb47c](https://github.com/tryopendata/openchart/commit/1ceb47c))
* continuous ramp light/dark pairs and in-place setTheme for chart, table and map ([e660da7](https://github.com/tryopendata/openchart/commit/e660da7))
* built-in locale definitions for number, date and alt-text formatting, with unsupported-locale warnings ([dc5d014](https://github.com/tryopendata/openchart/commit/dc5d014))
* theme title font, header and footer alignment, source prefix and logo placement ([6cff5cf](https://github.com/tryopendata/openchart/commit/6cff5cf))


### Bug Fixes

* Machado 2009 colorblind simulation and CIE76 distinguishability (#162); 12px ticks in wire and terminal (#163) ([9a38a02](https://github.com/tryopendata/openchart/commit/9a38a02))
* check font readiness per weight and warn on rejected loads ([9acbfaa](https://github.com/tryopendata/openchart/commit/9acbfaa))
* qualify point overlay reader keys with the series (#152) ([41dad4f](https://github.com/tryopendata/openchart/commit/41dad4f))
* track the hovered map point instead of reading its inline filter ([c87feb8](https://github.com/tryopendata/openchart/commit/c87feb8))
* keep symbol point hover and tooltip across map setTheme ([4825d58](https://github.com/tryopendata/openchart/commit/4825d58))
* keep table row disclosures, summary focus and update font measuring correct ([b108067](https://github.com/tryopendata/openchart/commit/b108067))
* sparkline thousands keep every digit and round halves away from zero; docs review fixes ([24510ba](https://github.com/tryopendata/openchart/commit/24510ba))
* measure table and graph chrome and re-lay out when fonts load ([32e98c4](https://github.com/tryopendata/openchart/commit/32e98c4))
* request chrome-only webfonts with fonts.load before re-laying out ([51609ee](https://github.com/tryopendata/openchart/commit/51609ee))
* compare theme structurally before calling setTheme ([3081e8c](https://github.com/tryopendata/openchart/commit/3081e8c))
* keep the open map tooltip through setTheme ([48d0b88](https://github.com/tryopendata/openchart/commit/48d0b88))
* locale minus in raw numbers, library formatter in sparkline labels, bounded tag cache ([ad4af54](https://github.com/tryopendata/openchart/commit/ad4af54))
* degrade malformed color ramps and validate ramps and layer locales ([d2ffb0a](https://github.com/tryopendata/openchart/commit/d2ffb0a))
* arc mark data carries the slice aggregate for repeated categories and Other (#160) ([1bf22f5](https://github.com/tryopendata/openchart/commit/1bf22f5))
* include the series in aggregate reader identities for line points (#152) ([7dfef5c](https://github.com/tryopendata/openchart/commit/7dfef5c))
* keep open table row disclosures across resizes and re-renders (#158) ([987a735](https://github.com/tryopendata/openchart/commit/987a735))
* font watch from compiled chrome, one shared watcher per mount, table reports without rebuilding ([d019c3d](https://github.com/tryopendata/openchart/commit/d019c3d))
* review fixes for heading inheritance, body-family measurement, graph logo band, logo-only footers, xlink, eyebrow and race prefix ([bb0b4f8](https://github.com/tryopendata/openchart/commit/bb0b4f8))
* paint resolved logo boxes in table and graph headers, center beside a top-right logo, keep host font measurement ([36c1da2](https://github.com/tryopendata/openchart/commit/36c1da2))
* setTheme keeps waiting entrances, focus, tooltips, drag and search state; themed schemes after normalization; docs ([73ce025](https://github.com/tryopendata/openchart/commit/73ce025))
* keep en-US precision in localized accessibility text, guard malformed locales, widen locale tests ([3359f95](https://github.com/tryopendata/openchart/commit/3359f95))
* cap logo size, guard malformed logo and prefix input, and tighten validation and sweep checks ([1ade2c6](https://github.com/tryopendata/openchart/commit/1ade2c6))

## [9.7.1](https://github.com/tryopendata/openchart/compare/core-v9.7.0...core-v9.7.1) (2026-12-01)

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

## [9.7.0](https://github.com/tryopendata/openchart/compare/core-v9.6.1...core-v9.7.0) (2026-12-01)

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

## [9.6.1](https://github.com/tryopendata/openchart/compare/core-v9.6.0...core-v9.6.1) (2026-11-30)

### Fixed

- `replayEntrance()` under reduced motion now matches a first entrance: the root keeps `oc-animate`, nothing animates, and it settles at once (#156).

## [9.6.0](https://github.com/tryopendata/openchart/compare/core-v9.5.0...core-v9.6.0) (2026-11-30)

Charts can play their entrance again on demand, and endpoint labels select their series.

### Added

- `ChartInstance.replayEntrance()` replays the current chart's entrance in any interaction mode, keeping selection and the armed placement tool. Disabled entrances and playback specs are unchanged; reduced motion settles immediately.
- Line and area endpoint labels select their series in select and edit modes, including muted series.

## [9.5.0](https://github.com/tryopendata/openchart/compare/core-v9.4.0...core-v9.5.0) (2026-11-30)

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

## [9.4.0](https://github.com/tryopendata/openchart/compare/core-v9.3.0...core-v9.4.0) (2026-11-30)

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

## [9.3.0](https://github.com/tryopendata/openchart/compare/core-v9.2.3...core-v9.3.0) (2026-11-29)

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

## [9.2.3](https://github.com/tryopendata/openchart/compare/core-v9.2.2...core-v9.2.3) (2026-11-29)

### Fixed

- `compileChart`, `compileLayer` and every render no longer write into the spec they are given. Line, point, beeswarm, range and text marks, an area over a quantitative x, and a binned bar's x used to gain `scale: { zero: false }` on the caller's encoding, so a spec rendered and then saved came back with config the author never wrote. The default still applies to the compiled chart. ([#140](https://github.com/tryopendata/openchart/issues/140))
- Text annotations added by double-click or moved by dragging their anchor on a temporal axis no longer disappear on the next compile. The edit API now writes the anchor as an ISO date string, the form a spec uses, instead of epoch ms. Annotations whose anchor is already an epoch-ms number (saved from those edits) are placed again; a four-digit number such as `2024` still means that year. ([#141](https://github.com/tryopendata/openchart/issues/141))
- Small maps draw their geography instead of an empty frame. A world choropleth at 128 × 80 used to render nothing, labelled "Empty map", because its color legend took the whole frame. The map now gives way the way charts do: the legend band drops when it would leave the map under 40px, then chrome steps down (full, compact, hidden), and under 200px tall the default watermark hides and the default title shrinks. A map that still cannot be drawn describes its data in the alt text. Hosts receive `MAP_LEGEND_DROPPED` and `MAP_CHROME_REDUCED` diagnostics through `onDiagnostic`. ([#142](https://github.com/tryopendata/openchart/issues/142))

## [9.2.2](https://github.com/tryopendata/openchart/compare/core-v9.2.1...core-v9.2.2) (2026-11-27)

Importing one visualization type now ships only that type. A React app that imports `Sankey` gets 178 kB minified (60 kB gzip) of OpenChart, down from 1,237 kB (413 kB gzip); the same holds for tables, bar lists, races, graphs and maps, in every package. See the [bundle size guide](https://openchart.steamfield.io/docs/get-started/bundle-size/) for what each import costs.

### Fixed

- Every package entry is now free of import-time side effects. Chart renderers used to register themselves when the engine loaded, and many module-level constants were built by calls a bundler could not prove pure, so any import kept nearly the whole library. `@opendata-ai/openchart-engine` now declares `"sideEffects": false`.
- `compileSankey`, `compileTableLayout`, `compileGraph`, `compileBarList`, `compileTileMap`, `compileGeoMap` and the race compile each validate through their own type's rules. They used to share one validator that referenced every type.
- `@opendata-ai/openchart-engine` now lists `d3-time-format` as a dependency. It was bundled into the engine's build, so an app that also used it shipped two copies.

### Behaviour changes

- A spec of the wrong type passed to a typed compile function (a chart spec given to `compileSankey`, say) always throws that function's wrong-type message. If the spec was also invalid for its own type, it used to report those validation errors instead.
- The typed compile functions and the mounts built on them read `spec.type` only. A Sankey, table, graph, bar list or map spec with a stray `mark` or `layer` key is compiled as its declared type.

## [9.2.1](https://github.com/tryopendata/openchart/compare/core-v9.2.0...core-v9.2.1) (2026-11-25)

### Fixed

- Faceted charts now share one size scale and one colour scale across panels, so a bubble size or colour means the same value in every panel and matches the legend. Before, each panel fit its own, and a category missing from one panel shifted the colours of the others. Set `resolve: { scale: { size: 'independent' } }` or `color: 'independent'` to fit each panel on its own.
- X tick labels in the second and later facet columns sat to the left of their ticks. They now line up.

## [9.2.0](https://github.com/tryopendata/openchart/compare/core-v9.1.0...core-v9.2.0) (2026-11-25)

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

## [9.1.0](https://github.com/tryopendata/openchart/compare/core-v9.0.0...core-v9.1.0) (2026-11-24)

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

## [9.0.0](https://github.com/tryopendata/openchart/compare/core-v9.0.0-rc.2...core-v9.0.0) (2026-10-28)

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

## [9.0.0-rc.2](https://github.com/tryopendata/openchart/compare/core-v9.0.0-rc.1...core-v9.0.0-rc.2) (2026-10-22)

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

## [9.0.0-rc.1](https://github.com/tryopendata/openchart/compare/core-v8.9.1...core-v9.0.0-rc.1) (2026-10-19)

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

## [8.9.1](https://github.com/tryopendata/openchart/compare/core-v8.9.0...core-v8.9.1) (2026-10-17)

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

## [8.9.0](https://github.com/tryopendata/openchart/compare/core-v8.8.0...core-v8.9.0) (2026-10-14)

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

## [8.8.0](https://github.com/tryopendata/openchart/compare/core-v8.7.0...core-v8.8.0) (2026-09-28)


### Features

* reader zoom and pan via geo.zoom ([7731b7c](https://github.com/tryopendata/openchart/commit/7731b7c))
* add Built for Agents page ([9112b2f](https://github.com/tryopendata/openchart/commit/9112b2f))

## [8.7.0](https://github.com/tryopendata/openchart/compare/core-v8.6.4...core-v8.7.0) (2026-09-23)


### Features

* continuous pen-stroke drawing and a Clear button (#126) ([4a300aa](https://github.com/tryopendata/openchart/commit/4a300aa))

## [8.6.4](https://github.com/tryopendata/openchart/compare/core-v8.6.3...core-v8.6.4) (2026-09-23)


### Bug Fixes

* glide the 3D settle-phase camera and add initialZoom ([c74ec7c](https://github.com/tryopendata/openchart/commit/c74ec7c))

## [8.6.3](https://github.com/tryopendata/openchart/compare/core-v8.6.2...core-v8.6.3) (2026-09-13)


### Features

* log-spaced histogram binning ([e85456a](https://github.com/tryopendata/openchart/commit/e85456a))
* histogram and density marks (#122) ([31fce42](https://github.com/tryopendata/openchart/commit/31fce42))
* entrance choreography, 2000-node gate, toggle and over-gate stories, invariants ([e9ec03a](https://github.com/tryopendata/openchart/commit/e9ec03a))
* 3D renderer scaffold via 3d-force-graph (RFC 27 phases 1-2) ([1ae803c](https://github.com/tryopendata/openchart/commit/1ae803c))


### Bug Fixes

* treat empty-data + points specs as basemap-only mode ([6cd31a7](https://github.com/tryopendata/openchart/commit/6cd31a7))
* use near-background neutral for dark-mode geo basemap fills ([6d7c0a7](https://github.com/tryopendata/openchart/commit/6d7c0a7))
* animate structural update() instead of snapping ([8771a97](https://github.com/tryopendata/openchart/commit/8771a97))
* declare the graph-3d subpath as side-effectful so bundlers keep it ([ed6573a](https://github.com/tryopendata/openchart/commit/ed6573a))
* address CodeRabbit findings on #118 ([508a417](https://github.com/tryopendata/openchart/commit/508a417))
* address re-review findings ([0957388](https://github.com/tryopendata/openchart/commit/0957388))
* address review findings ([44691eb](https://github.com/tryopendata/openchart/commit/44691eb))
* address RFC 26 re-review findings ([d06e5a5](https://github.com/tryopendata/openchart/commit/d06e5a5))
* address RFC 26 review findings ([c632e7e](https://github.com/tryopendata/openchart/commit/c632e7e))

## [8.6.2](https://github.com/tryopendata/openchart/compare/core-v8.6.1...core-v8.6.2) (2026-09-13)


### Features

* log-spaced histogram binning ([e85456a](https://github.com/tryopendata/openchart/commit/e85456a))
* histogram and density marks (#122) ([31fce42](https://github.com/tryopendata/openchart/commit/31fce42))
* entrance choreography, 2000-node gate, toggle and over-gate stories, invariants ([e9ec03a](https://github.com/tryopendata/openchart/commit/e9ec03a))
* 3D renderer scaffold via 3d-force-graph (RFC 27 phases 1-2) ([1ae803c](https://github.com/tryopendata/openchart/commit/1ae803c))


### Bug Fixes

* use near-background neutral for dark-mode geo basemap fills ([6d7c0a7](https://github.com/tryopendata/openchart/commit/6d7c0a7))
* animate structural update() instead of snapping ([8771a97](https://github.com/tryopendata/openchart/commit/8771a97))
* declare the graph-3d subpath as side-effectful so bundlers keep it ([ed6573a](https://github.com/tryopendata/openchart/commit/ed6573a))
* address CodeRabbit findings on #118 ([508a417](https://github.com/tryopendata/openchart/commit/508a417))
* address re-review findings ([0957388](https://github.com/tryopendata/openchart/commit/0957388))
* address review findings ([44691eb](https://github.com/tryopendata/openchart/commit/44691eb))
* address RFC 26 re-review findings ([d06e5a5](https://github.com/tryopendata/openchart/commit/d06e5a5))
* address RFC 26 review findings ([c632e7e](https://github.com/tryopendata/openchart/commit/c632e7e))

## [8.6.1](https://github.com/tryopendata/openchart/compare/core-v8.6.0...core-v8.6.1) (2026-09-12)


### Features

* log-spaced histogram binning ([e85456a](https://github.com/tryopendata/openchart/commit/e85456a))

## [8.6.0](https://github.com/tryopendata/openchart/compare/core-v8.5.2...core-v8.6.0) (2026-09-12)


### Features

* histogram and density marks (#122) ([31fce42](https://github.com/tryopendata/openchart/commit/31fce42))

## [8.5.2](https://github.com/tryopendata/openchart/compare/core-v8.5.1...core-v8.5.2) (2026-09-07)


### Bug Fixes

* animate structural update() instead of snapping ([8771a97](https://github.com/tryopendata/openchart/commit/8771a97))

## [8.5.1](https://github.com/tryopendata/openchart/compare/core-v8.5.0...core-v8.5.1) (2026-09-07)


### Features

* entrance choreography, 2000-node gate, toggle and over-gate stories, invariants ([e9ec03a](https://github.com/tryopendata/openchart/commit/e9ec03a))
* 3D renderer scaffold via 3d-force-graph (RFC 27 phases 1-2) ([1ae803c](https://github.com/tryopendata/openchart/commit/1ae803c))
* hatch no-data map features so they read apart from a ramp's middle class ([a0c6e46](https://github.com/tryopendata/openchart/commit/a0c6e46))


### Bug Fixes

* declare the graph-3d subpath as side-effectful so bundlers keep it ([ed6573a](https://github.com/tryopendata/openchart/commit/ed6573a))
* address CodeRabbit findings on #118 ([508a417](https://github.com/tryopendata/openchart/commit/508a417))
* address re-review findings ([0957388](https://github.com/tryopendata/openchart/commit/0957388))
* address review findings ([44691eb](https://github.com/tryopendata/openchart/commit/44691eb))
* address RFC 26 re-review findings ([d06e5a5](https://github.com/tryopendata/openchart/commit/d06e5a5))
* address RFC 26 review findings ([c632e7e](https://github.com/tryopendata/openchart/commit/c632e7e))
* keep the title on 100-199px dashboard tiles ([096aac1](https://github.com/tryopendata/openchart/commit/096aac1))
* draw annotations under the data-label overlay ([aa9f1a3](https://github.com/tryopendata/openchart/commit/aa9f1a3))
* paint the knockout halo and keep callouts out of chrome ([2f3c0fa](https://github.com/tryopendata/openchart/commit/2f3c0fa))
* per-column total opt-out and correct explicit column widths ([8dffbc5](https://github.com/tryopendata/openchart/commit/8dffbc5))
* controlled sort survives wrapper mount sync; svg style block uses neutral.surface ([55dbd22](https://github.com/tryopendata/openchart/commit/55dbd22))

## [8.5.0](https://github.com/tryopendata/openchart/compare/core-v8.4.1...core-v8.5.0) (2026-09-07)


### Features

* entrance choreography, 2000-node gate, toggle and over-gate stories, invariants ([e9ec03a](https://github.com/tryopendata/openchart/commit/e9ec03a))
* 3D renderer scaffold via 3d-force-graph (RFC 27 phases 1-2) ([1ae803c](https://github.com/tryopendata/openchart/commit/1ae803c))


### Bug Fixes

* address CodeRabbit findings on #118 ([508a417](https://github.com/tryopendata/openchart/commit/508a417))
* address re-review findings ([0957388](https://github.com/tryopendata/openchart/commit/0957388))
* address review findings ([44691eb](https://github.com/tryopendata/openchart/commit/44691eb))

## [8.4.1](https://github.com/tryopendata/openchart/compare/core-v8.4.0...core-v8.4.1) (2026-09-06)


### Features

* hatch no-data map features so they read apart from a ramp's middle class ([a0c6e46](https://github.com/tryopendata/openchart/commit/a0c6e46))


### Bug Fixes

* address RFC 26 re-review findings ([d06e5a5](https://github.com/tryopendata/openchart/commit/d06e5a5))
* address RFC 26 review findings ([c632e7e](https://github.com/tryopendata/openchart/commit/c632e7e))
* keep the title on 100-199px dashboard tiles ([096aac1](https://github.com/tryopendata/openchart/commit/096aac1))
* draw annotations under the data-label overlay ([aa9f1a3](https://github.com/tryopendata/openchart/commit/aa9f1a3))
* paint the knockout halo and keep callouts out of chrome ([2f3c0fa](https://github.com/tryopendata/openchart/commit/2f3c0fa))
* per-column total opt-out and correct explicit column widths ([8dffbc5](https://github.com/tryopendata/openchart/commit/8dffbc5))

## [8.4.0](https://github.com/tryopendata/openchart/compare/core-v8.3.1...core-v8.4.0) (2026-09-05)


### Features

* design refresh phase 9 - motion timings, fixtures, invariants, docs ([52883e5](https://github.com/tryopendata/openchart/commit/52883e5))
* render table categoryColors cells as chips ([420de90](https://github.com/tryopendata/openchart/commit/420de90))
* design refresh phase 8: broadsheet and terminal presets, rule chrome surface, six gallery house styles ([be41cf0](https://github.com/tryopendata/openchart/commit/be41cf0))
* design refresh phases 6-7: graph/sankey hover, dashboards, chrome economy, long-tail marks ([af73755](https://github.com/tryopendata/openchart/commit/af73755))
* design refresh phases 4-5: table design system, map and tilemap anatomy ([c3e6768](https://github.com/tryopendata/openchart/commit/c3e6768))
* design refresh phases 2-3: hover language, legend buttons, tooltip totals, refline collision ([be8ae37](https://github.com/tryopendata/openchart/commit/be8ae37))
* design refresh phase 1: mark defaults and baseline regeneration ([e1d6e1d](https://github.com/tryopendata/openchart/commit/e1d6e1d))
* design refresh phase 0: six-hue editorial palette, neutral ramp, token contract ([1e2e925](https://github.com/tryopendata/openchart/commit/1e2e925))


### Bug Fixes

* controlled sort survives wrapper mount sync; svg style block uses neutral.surface ([55dbd22](https://github.com/tryopendata/openchart/commit/55dbd22))
* address design refresh code review findings ([5deec30](https://github.com/tryopendata/openchart/commit/5deec30))
* round max value before estimating right-axis tick width ([0ccf610](https://github.com/tryopendata/openchart/commit/0ccf610))
* tighten right y-axis title gap and bar label clamping ([1c54319](https://github.com/tryopendata/openchart/commit/1c54319))

## [8.3.1](https://github.com/tryopendata/openchart/compare/core-v8.3.0...core-v8.3.1) (2026-09-05)


### Features

* rebrand default watermark to "OpenData" and remove brand accent dot ([6045d08](https://github.com/tryopendata/openchart/commit/6045d08))
* live-simulated dashboards, incident intelligence layout, container-query gallery ([df754ef](https://github.com/tryopendata/openchart/commit/df754ef))
* arc data-update transitions, sparkline updates, barlist label truncation ([ac78ae8](https://github.com/tryopendata/openchart/commit/ac78ae8))


### Bug Fixes

* right y-axis title no longer overlaps tick labels ([ceca5f2](https://github.com/tryopendata/openchart/commit/ceca5f2))
* preserve spec-declared focus padding through resize cycles ([9d7837d](https://github.com/tryopendata/openchart/commit/9d7837d))
* crosshair tooltip picks wrong field from explicit tooltip encoding ([0a6c7d4](https://github.com/tryopendata/openchart/commit/0a6c7d4))
* hide the screen-reader data table on a wrapper div ([fcbfc2b](https://github.com/tryopendata/openchart/commit/fcbfc2b))
* load the gallery webfont relative to the deploy base ([c34eca7](https://github.com/tryopendata/openchart/commit/c34eca7))


### Performance

* dedupe renders and hoist per-element scans ([ea5421d](https://github.com/tryopendata/openchart/commit/ea5421d))
* eliminate per-frame allocations and DOM queries in transitions ([58e487c](https://github.com/tryopendata/openchart/commit/58e487c))
* single-pass field extraction and fewer per-row allocations ([bd1877c](https://github.com/tryopendata/openchart/commit/bd1877c))
* cache constant formatters and hoist text-measure allocations ([00b4e99](https://github.com/tryopendata/openchart/commit/00b4e99))
* externalize d3 from package builds ([3df381f](https://github.com/tryopendata/openchart/commit/3df381f))


### Refactoring

* consolidate fieldIterable and simplify resize dedupe (review) ([e2abd18](https://github.com/tryopendata/openchart/commit/e2abd18))

## [8.3.0](https://github.com/tryopendata/openchart/compare/core-v8.2.3...core-v8.3.0) (2026-09-02)


### Features

* rebrand default watermark to "OpenData" and remove brand accent dot ([6045d08](https://github.com/tryopendata/openchart/commit/6045d08))
* live-simulated dashboards, incident intelligence layout, container-query gallery ([df754ef](https://github.com/tryopendata/openchart/commit/df754ef))
* arc data-update transitions, sparkline updates, barlist label truncation ([ac78ae8](https://github.com/tryopendata/openchart/commit/ac78ae8))


### Bug Fixes

* preserve spec-declared focus padding through resize cycles ([9d7837d](https://github.com/tryopendata/openchart/commit/9d7837d))
* crosshair tooltip picks wrong field from explicit tooltip encoding ([0a6c7d4](https://github.com/tryopendata/openchart/commit/0a6c7d4))
* hide the screen-reader data table on a wrapper div ([fcbfc2b](https://github.com/tryopendata/openchart/commit/fcbfc2b))
* load the gallery webfont relative to the deploy base ([c34eca7](https://github.com/tryopendata/openchart/commit/c34eca7))
* dark-mode page canvas and phone-width gallery layout ([fcf477d](https://github.com/tryopendata/openchart/commit/fcf477d))
* stage the release commit on GitHub before API tagging ([a2431f4](https://github.com/tryopendata/openchart/commit/a2431f4))


### Performance

* dedupe renders and hoist per-element scans ([ea5421d](https://github.com/tryopendata/openchart/commit/ea5421d))
* eliminate per-frame allocations and DOM queries in transitions ([58e487c](https://github.com/tryopendata/openchart/commit/58e487c))
* single-pass field extraction and fewer per-row allocations ([bd1877c](https://github.com/tryopendata/openchart/commit/bd1877c))
* cache constant formatters and hoist text-measure allocations ([00b4e99](https://github.com/tryopendata/openchart/commit/00b4e99))
* externalize d3 from package builds ([3df381f](https://github.com/tryopendata/openchart/commit/3df381f))


### Refactoring

* consolidate fieldIterable and simplify resize dedupe (review) ([e2abd18](https://github.com/tryopendata/openchart/commit/e2abd18))

## [8.2.3](https://github.com/tryopendata/openchart/compare/core-v8.2.2...core-v8.2.3) (2026-08-27)


### Features

* live-simulated dashboards, incident intelligence layout, container-query gallery ([df754ef](https://github.com/tryopendata/openchart/commit/df754ef))
* arc data-update transitions, sparkline updates, barlist label truncation ([ac78ae8](https://github.com/tryopendata/openchart/commit/ac78ae8))


### Bug Fixes

* preserve spec-declared focus padding through resize cycles ([9d7837d](https://github.com/tryopendata/openchart/commit/9d7837d))
* crosshair tooltip picks wrong field from explicit tooltip encoding ([0a6c7d4](https://github.com/tryopendata/openchart/commit/0a6c7d4))
* hide the screen-reader data table on a wrapper div ([fcbfc2b](https://github.com/tryopendata/openchart/commit/fcbfc2b))
* load the gallery webfont relative to the deploy base ([c34eca7](https://github.com/tryopendata/openchart/commit/c34eca7))
* dark-mode page canvas and phone-width gallery layout ([fcf477d](https://github.com/tryopendata/openchart/commit/fcf477d))
* stage the release commit on GitHub before API tagging ([a2431f4](https://github.com/tryopendata/openchart/commit/a2431f4))


### Performance

* dedupe renders and hoist per-element scans ([ea5421d](https://github.com/tryopendata/openchart/commit/ea5421d))
* eliminate per-frame allocations and DOM queries in transitions ([58e487c](https://github.com/tryopendata/openchart/commit/58e487c))
* single-pass field extraction and fewer per-row allocations ([bd1877c](https://github.com/tryopendata/openchart/commit/bd1877c))
* cache constant formatters and hoist text-measure allocations ([00b4e99](https://github.com/tryopendata/openchart/commit/00b4e99))
* externalize d3 from package builds ([3df381f](https://github.com/tryopendata/openchart/commit/3df381f))


### Refactoring

* consolidate fieldIterable and simplify resize dedupe (review) ([e2abd18](https://github.com/tryopendata/openchart/commit/e2abd18))

## [8.2.2](https://github.com/tryopendata/openchart/compare/core-v8.2.1...core-v8.2.2) (2026-08-24)


### Features

* live-simulated dashboards, incident intelligence layout, container-query gallery ([df754ef](https://github.com/tryopendata/openchart/commit/df754ef))
* arc data-update transitions, sparkline updates, barlist label truncation ([ac78ae8](https://github.com/tryopendata/openchart/commit/ac78ae8))


### Bug Fixes

* crosshair tooltip picks wrong field from explicit tooltip encoding ([0a6c7d4](https://github.com/tryopendata/openchart/commit/0a6c7d4))
* hide the screen-reader data table on a wrapper div ([fcbfc2b](https://github.com/tryopendata/openchart/commit/fcbfc2b))
* load the gallery webfont relative to the deploy base ([c34eca7](https://github.com/tryopendata/openchart/commit/c34eca7))
* dark-mode page canvas and phone-width gallery layout ([fcf477d](https://github.com/tryopendata/openchart/commit/fcf477d))
* stage the release commit on GitHub before API tagging ([a2431f4](https://github.com/tryopendata/openchart/commit/a2431f4))
* clamp outer categorical x tick labels inside the container ([345c246](https://github.com/tryopendata/openchart/commit/345c246))


### Performance

* dedupe renders and hoist per-element scans ([ea5421d](https://github.com/tryopendata/openchart/commit/ea5421d))
* eliminate per-frame allocations and DOM queries in transitions ([58e487c](https://github.com/tryopendata/openchart/commit/58e487c))
* single-pass field extraction and fewer per-row allocations ([bd1877c](https://github.com/tryopendata/openchart/commit/bd1877c))
* cache constant formatters and hoist text-measure allocations ([00b4e99](https://github.com/tryopendata/openchart/commit/00b4e99))
* externalize d3 from package builds ([3df381f](https://github.com/tryopendata/openchart/commit/3df381f))


### Refactoring

* consolidate fieldIterable and simplify resize dedupe (review) ([e2abd18](https://github.com/tryopendata/openchart/commit/e2abd18))

## [8.2.1](https://github.com/tryopendata/openchart/compare/core-v8.2.0...core-v8.2.1) (2026-08-19)


### Bug Fixes

* hide the screen-reader data table on a wrapper div ([fcbfc2b](https://github.com/tryopendata/openchart/commit/fcbfc2b))

## [8.2.0](https://github.com/tryopendata/openchart/compare/core-v8.1.1...core-v8.2.0) (2026-08-16)


### Features

* live-simulated dashboards, incident intelligence layout, container-query gallery ([df754ef](https://github.com/tryopendata/openchart/commit/df754ef))
* arc data-update transitions, sparkline updates, barlist label truncation ([ac78ae8](https://github.com/tryopendata/openchart/commit/ac78ae8))
* four composed dashboard layouts and a dashboards guide ([67b4ff5](https://github.com/tryopendata/openchart/commit/67b4ff5))
* layer highlight over the category filter, add a first-class seedNode ([39885c7](https://github.com/tryopendata/openchart/commit/39885c7))
* tween beeswarm dots on data update ([0fc421e](https://github.com/tryopendata/openchart/commit/0fc421e))


### Bug Fixes

* load the gallery webfont relative to the deploy base ([c34eca7](https://github.com/tryopendata/openchart/commit/c34eca7))
* dark-mode page canvas and phone-width gallery layout ([fcf477d](https://github.com/tryopendata/openchart/commit/fcf477d))
* stage the release commit on GitHub before API tagging ([a2431f4](https://github.com/tryopendata/openchart/commit/a2431f4))
* clamp outer categorical x tick labels inside the container ([345c246](https://github.com/tryopendata/openchart/commit/345c246))
* auto-hide the watermark in cramped containers ([16301e9](https://github.com/tryopendata/openchart/commit/16301e9))
* run line/area categorical axes flush to the plot edges ([76458b5](https://github.com/tryopendata/openchart/commit/76458b5))
* correct invalid spec examples and harden release tooling ([4f5d9e2](https://github.com/tryopendata/openchart/commit/4f5d9e2))
* tween point radius and position on data update ([dc872d7](https://github.com/tryopendata/openchart/commit/dc872d7))
* default the legend to top, and drop it on labeled pies ([92552a2](https://github.com/tryopendata/openchart/commit/92552a2))

## [8.1.1](https://github.com/tryopendata/openchart/compare/core-v8.1.0...core-v8.1.1) (2026-08-15)


### Features

* four composed dashboard layouts and a dashboards guide ([67b4ff5](https://github.com/tryopendata/openchart/commit/67b4ff5))
* layer highlight over the category filter, add a first-class seedNode ([39885c7](https://github.com/tryopendata/openchart/commit/39885c7))
* tween beeswarm dots on data update ([0fc421e](https://github.com/tryopendata/openchart/commit/0fc421e))


### Bug Fixes

* load the gallery webfont relative to the deploy base ([c34eca7](https://github.com/tryopendata/openchart/commit/c34eca7))
* dark-mode page canvas and phone-width gallery layout ([fcf477d](https://github.com/tryopendata/openchart/commit/fcf477d))
* stage the release commit on GitHub before API tagging ([a2431f4](https://github.com/tryopendata/openchart/commit/a2431f4))
* clamp outer categorical x tick labels inside the container ([345c246](https://github.com/tryopendata/openchart/commit/345c246))
* auto-hide the watermark in cramped containers ([16301e9](https://github.com/tryopendata/openchart/commit/16301e9))
* run line/area categorical axes flush to the plot edges ([76458b5](https://github.com/tryopendata/openchart/commit/76458b5))
* correct invalid spec examples and harden release tooling ([4f5d9e2](https://github.com/tryopendata/openchart/commit/4f5d9e2))
* tween point radius and position on data update ([dc872d7](https://github.com/tryopendata/openchart/commit/dc872d7))
* default the legend to top, and drop it on labeled pies ([92552a2](https://github.com/tryopendata/openchart/commit/92552a2))
* warn when a dense chart silently falls back to SVG (#111) ([0ccdaed](https://github.com/tryopendata/openchart/commit/0ccdaed))

## [8.1.0](https://github.com/tryopendata/openchart/compare/core-v8.0.0...core-v8.1.0) (2026-08-15)


### Features

* four composed dashboard layouts and a dashboards guide ([67b4ff5](https://github.com/tryopendata/openchart/commit/67b4ff5))
* layer highlight over the category filter, add a first-class seedNode ([39885c7](https://github.com/tryopendata/openchart/commit/39885c7))
* tween beeswarm dots on data update ([0fc421e](https://github.com/tryopendata/openchart/commit/0fc421e))


### Bug Fixes

* clamp outer categorical x tick labels inside the container ([345c246](https://github.com/tryopendata/openchart/commit/345c246))
* auto-hide the watermark in cramped containers ([16301e9](https://github.com/tryopendata/openchart/commit/16301e9))
* run line/area categorical axes flush to the plot edges ([76458b5](https://github.com/tryopendata/openchart/commit/76458b5))
* correct invalid spec examples and harden release tooling ([4f5d9e2](https://github.com/tryopendata/openchart/commit/4f5d9e2))

## [8.0.0](https://github.com/tryopendata/openchart/compare/core-v8.0.0-rc.26...core-v8.0.0) (2026-07-26)


### Features

* reject point-mark sizes above 50px radius ([ac89727](https://github.com/tryopendata/openchart/commit/ac89727))
* promote dense scatters to canvas automatically ([12dfe87](https://github.com/tryopendata/openchart/commit/12dfe87))
* canvas-mode exports and a screen-reader table cap ([d7ff0c1](https://github.com/tryopendata/openchart/commit/d7ff0c1))
* canvas update transitions on the shared transition clock ([a988286](https://github.com/tryopendata/openchart/commit/a988286))
* canvas entrance animation with a canvas-aware completion clock ([baed972](https://github.com/tryopendata/openchart/commit/baed972))
* canvas mark layer for high-cardinality scatter (opt-in) ([8b336e0](https://github.com/tryopendata/openchart/commit/8b336e0))
* configurable data-update transition cap via animation.update.maxMarks ([06d537f](https://github.com/tryopendata/openchart/commit/06d537f))


### Bug Fixes

* tween point radius and position on data update ([dc872d7](https://github.com/tryopendata/openchart/commit/dc872d7))
* default the legend to top, and drop it on labeled pies ([92552a2](https://github.com/tryopendata/openchart/commit/92552a2))
* warn when a dense chart silently falls back to SVG (#111) ([0ccdaed](https://github.com/tryopendata/openchart/commit/0ccdaed))
* normalize 'none'/'transparent' strokes for canvas marks ([7ea40f3](https://github.com/tryopendata/openchart/commit/7ea40f3))
* re-measure canvas pointer rects on pointerenter ([81f72df](https://github.com/tryopendata/openchart/commit/81f72df))
* gate theme-derived colors on isOpaqueColor, not the literal 'transparent' ([f5536d3](https://github.com/tryopendata/openchart/commit/f5536d3))
* composite canvas scatter points individually ([5cb5384](https://github.com/tryopendata/openchart/commit/5cb5384))
* address code review findings on the canvas mark layer ([529ebb8](https://github.com/tryopendata/openchart/commit/529ebb8))


### Refactoring

* extract shared motion + spatial index out of graph/ ([c470c14](https://github.com/tryopendata/openchart/commit/c470c14))

## [8.0.0-rc.26](https://github.com/tryopendata/openchart/compare/core-v8.0.0-rc.25...core-v8.0.0-rc.26) (2026-07-25)


### Bug Fixes

* default the legend to top, and drop it on labeled pies ([92552a2](https://github.com/tryopendata/openchart/commit/92552a2))
* warn when a dense chart silently falls back to SVG (#111) ([0ccdaed](https://github.com/tryopendata/openchart/commit/0ccdaed))

## [8.0.0-rc.24](https://github.com/tryopendata/openchart/compare/core-v8.0.0-rc.23...core-v8.0.0-rc.24) (2026-07-24)


### Features

* reject point-mark sizes above 50px radius ([ac89727](https://github.com/tryopendata/openchart/commit/ac89727))
* promote dense scatters to canvas automatically ([12dfe87](https://github.com/tryopendata/openchart/commit/12dfe87))
* canvas-mode exports and a screen-reader table cap ([d7ff0c1](https://github.com/tryopendata/openchart/commit/d7ff0c1))
* canvas update transitions on the shared transition clock ([a988286](https://github.com/tryopendata/openchart/commit/a988286))
* canvas entrance animation with a canvas-aware completion clock ([baed972](https://github.com/tryopendata/openchart/commit/baed972))
* canvas mark layer for high-cardinality scatter (opt-in) ([8b336e0](https://github.com/tryopendata/openchart/commit/8b336e0))
* configurable data-update transition cap via animation.update.maxMarks ([06d537f](https://github.com/tryopendata/openchart/commit/06d537f))
* scatter trendline stacking/styling and mark-level color/size constants ([84767fb](https://github.com/tryopendata/openchart/commit/84767fb))
* headless GIF export of inter-step update tween ([95a1326](https://github.com/tryopendata/openchart/commit/95a1326))
* scatter entrance timing and deepen the pull-in ([5f2e0f9](https://github.com/tryopendata/openchart/commit/5f2e0f9))


### Bug Fixes

* normalize 'none'/'transparent' strokes for canvas marks ([7ea40f3](https://github.com/tryopendata/openchart/commit/7ea40f3))
* re-measure canvas pointer rects on pointerenter ([81f72df](https://github.com/tryopendata/openchart/commit/81f72df))
* gate theme-derived colors on isOpaqueColor, not the literal 'transparent' ([f5536d3](https://github.com/tryopendata/openchart/commit/f5536d3))
* composite canvas scatter points individually ([5cb5384](https://github.com/tryopendata/openchart/commit/5cb5384))
* address code review findings on the canvas mark layer ([529ebb8](https://github.com/tryopendata/openchart/commit/529ebb8))
* dual-axis lines no longer break where layers' x-values interleave ([809e231](https://github.com/tryopendata/openchart/commit/809e231))


### Refactoring

* extract shared motion + spatial index out of graph/ ([c470c14](https://github.com/tryopendata/openchart/commit/c470c14))

## [8.0.0-rc.23](https://github.com/tryopendata/openchart/compare/core-v8.0.0-rc.22...core-v8.0.0-rc.23) (2026-07-24)


### Bug Fixes

* normalize 'none'/'transparent' strokes for canvas marks ([7ea40f3](https://github.com/tryopendata/openchart/commit/7ea40f3))

## [8.0.0-rc.22](https://github.com/tryopendata/openchart/compare/core-v8.0.0-rc.21...core-v8.0.0-rc.22) (2026-07-24)


### Features

* promote dense scatters to canvas automatically ([12dfe87](https://github.com/tryopendata/openchart/commit/12dfe87))
* canvas-mode exports and a screen-reader table cap ([d7ff0c1](https://github.com/tryopendata/openchart/commit/d7ff0c1))
* canvas update transitions on the shared transition clock ([a988286](https://github.com/tryopendata/openchart/commit/a988286))
* canvas entrance animation with a canvas-aware completion clock ([baed972](https://github.com/tryopendata/openchart/commit/baed972))
* canvas mark layer for high-cardinality scatter (opt-in) ([8b336e0](https://github.com/tryopendata/openchart/commit/8b336e0))
* configurable data-update transition cap via animation.update.maxMarks ([06d537f](https://github.com/tryopendata/openchart/commit/06d537f))
* scatter trendline stacking/styling and mark-level color/size constants ([84767fb](https://github.com/tryopendata/openchart/commit/84767fb))
* headless GIF export of inter-step update tween ([95a1326](https://github.com/tryopendata/openchart/commit/95a1326))
* scatter entrance timing and deepen the pull-in ([5f2e0f9](https://github.com/tryopendata/openchart/commit/5f2e0f9))


### Bug Fixes

* re-measure canvas pointer rects on pointerenter ([81f72df](https://github.com/tryopendata/openchart/commit/81f72df))
* gate theme-derived colors on isOpaqueColor, not the literal 'transparent' ([f5536d3](https://github.com/tryopendata/openchart/commit/f5536d3))
* composite canvas scatter points individually ([5cb5384](https://github.com/tryopendata/openchart/commit/5cb5384))
* address code review findings on the canvas mark layer ([529ebb8](https://github.com/tryopendata/openchart/commit/529ebb8))
* dual-axis lines no longer break where layers' x-values interleave ([809e231](https://github.com/tryopendata/openchart/commit/809e231))
* embed color profile in raster exports to fix washed-out colors ([9fed20b](https://github.com/tryopendata/openchart/commit/9fed20b))
* review fixes for entrance shift, zoom inset, and edge diff ([c44241b](https://github.com/tryopendata/openchart/commit/c44241b))


### Refactoring

* extract shared motion + spatial index out of graph/ ([c470c14](https://github.com/tryopendata/openchart/commit/c470c14))

## [8.0.0-rc.21](https://github.com/tryopendata/openchart/compare/core-v8.0.0-rc.20...core-v8.0.0-rc.21) (2026-07-24)


### Features

* promote dense scatters to canvas automatically ([12dfe87](https://github.com/tryopendata/openchart/commit/12dfe87))
* canvas-mode exports and a screen-reader table cap ([d7ff0c1](https://github.com/tryopendata/openchart/commit/d7ff0c1))
* canvas update transitions on the shared transition clock ([a988286](https://github.com/tryopendata/openchart/commit/a988286))
* canvas entrance animation with a canvas-aware completion clock ([baed972](https://github.com/tryopendata/openchart/commit/baed972))
* canvas mark layer for high-cardinality scatter (opt-in) ([8b336e0](https://github.com/tryopendata/openchart/commit/8b336e0))
* configurable data-update transition cap via animation.update.maxMarks ([06d537f](https://github.com/tryopendata/openchart/commit/06d537f))
* scatter trendline stacking/styling and mark-level color/size constants ([84767fb](https://github.com/tryopendata/openchart/commit/84767fb))
* headless GIF export of inter-step update tween ([95a1326](https://github.com/tryopendata/openchart/commit/95a1326))
* scatter entrance timing and deepen the pull-in ([5f2e0f9](https://github.com/tryopendata/openchart/commit/5f2e0f9))
* host-legend API + nodeLabelPriority encoding channel ([839e1dd](https://github.com/tryopendata/openchart/commit/839e1dd))
* organic entrance pop + chrome collision fix ([2024728](https://github.com/tryopendata/openchart/commit/2024728))


### Bug Fixes

* composite canvas scatter points individually ([5cb5384](https://github.com/tryopendata/openchart/commit/5cb5384))
* address code review findings on the canvas mark layer ([529ebb8](https://github.com/tryopendata/openchart/commit/529ebb8))
* dual-axis lines no longer break where layers' x-values interleave ([809e231](https://github.com/tryopendata/openchart/commit/809e231))
* embed color profile in raster exports to fix washed-out colors ([9fed20b](https://github.com/tryopendata/openchart/commit/9fed20b))
* review fixes for entrance shift, zoom inset, and edge diff ([c44241b](https://github.com/tryopendata/openchart/commit/c44241b))


### Refactoring

* extract shared motion + spatial index out of graph/ ([c470c14](https://github.com/tryopendata/openchart/commit/c470c14))

## [8.0.0-rc.20](https://github.com/tryopendata/openchart/compare/core-v8.0.0-rc.19...core-v8.0.0-rc.20) (2026-07-24)


### Features

* promote dense scatters to canvas automatically ([12dfe87](https://github.com/tryopendata/openchart/commit/12dfe87))
* canvas-mode exports and a screen-reader table cap ([d7ff0c1](https://github.com/tryopendata/openchart/commit/d7ff0c1))
* canvas update transitions on the shared transition clock ([a988286](https://github.com/tryopendata/openchart/commit/a988286))
* canvas entrance animation with a canvas-aware completion clock ([baed972](https://github.com/tryopendata/openchart/commit/baed972))
* canvas mark layer for high-cardinality scatter (opt-in) ([8b336e0](https://github.com/tryopendata/openchart/commit/8b336e0))
* configurable data-update transition cap via animation.update.maxMarks ([06d537f](https://github.com/tryopendata/openchart/commit/06d537f))


### Bug Fixes

* address code review findings on the canvas mark layer ([529ebb8](https://github.com/tryopendata/openchart/commit/529ebb8))


### Refactoring

* extract shared motion + spatial index out of graph/ ([c470c14](https://github.com/tryopendata/openchart/commit/c470c14))

## [8.0.0-rc.19](https://github.com/tryopendata/openchart/compare/core-v8.0.0-rc.18...core-v8.0.0-rc.19) (2026-07-22)


### Features

* scatter trendline stacking/styling and mark-level color/size constants ([84767fb](https://github.com/tryopendata/openchart/commit/84767fb))
* headless GIF export of inter-step update tween ([95a1326](https://github.com/tryopendata/openchart/commit/95a1326))
* scatter entrance timing and deepen the pull-in ([5f2e0f9](https://github.com/tryopendata/openchart/commit/5f2e0f9))
* host-legend API + nodeLabelPriority encoding channel ([839e1dd](https://github.com/tryopendata/openchart/commit/839e1dd))
* organic entrance pop + chrome collision fix ([2024728](https://github.com/tryopendata/openchart/commit/2024728))


### Bug Fixes

* dual-axis lines no longer break where layers' x-values interleave ([809e231](https://github.com/tryopendata/openchart/commit/809e231))
* embed color profile in raster exports to fix washed-out colors ([9fed20b](https://github.com/tryopendata/openchart/commit/9fed20b))
* review fixes for entrance shift, zoom inset, and edge diff ([c44241b](https://github.com/tryopendata/openchart/commit/c44241b))
* close plan-review gaps before the RC cut ([4bd12d7](https://github.com/tryopendata/openchart/commit/4bd12d7))

## [8.0.0-rc.18](https://github.com/tryopendata/openchart/compare/core-v8.0.0-rc.17...core-v8.0.0-rc.18) (2026-07-20)


### Features

* scatter entrance timing and deepen the pull-in ([5f2e0f9](https://github.com/tryopendata/openchart/commit/5f2e0f9))
* host-legend API + nodeLabelPriority encoding channel ([839e1dd](https://github.com/tryopendata/openchart/commit/839e1dd))
* organic entrance pop + chrome collision fix ([2024728](https://github.com/tryopendata/openchart/commit/2024728))
* wrappers, docs, examples for the motion + API surface (Phase 9) ([7d6dff6](https://github.com/tryopendata/openchart/commit/7d6dff6))
* physics feel — springy drag + cursor repulsion (Phase 8) ([8d017e8](https://github.com/tryopendata/openchart/commit/8d017e8))
* unified update() + data transitions (Phase 7) ([06c0932](https://github.com/tryopendata/openchart/commit/06c0932))
* entrance choreography + seeded layout (Phase 6) ([36a5684](https://github.com/tryopendata/openchart/commit/36a5684))


### Bug Fixes

* dual-axis lines no longer break where layers' x-values interleave ([809e231](https://github.com/tryopendata/openchart/commit/809e231))
* embed color profile in raster exports to fix washed-out colors ([9fed20b](https://github.com/tryopendata/openchart/commit/9fed20b))
* review fixes for entrance shift, zoom inset, and edge diff ([c44241b](https://github.com/tryopendata/openchart/commit/c44241b))
* close plan-review gaps before the RC cut ([4bd12d7](https://github.com/tryopendata/openchart/commit/4bd12d7))

## [8.0.0-rc.17](https://github.com/tryopendata/openchart/compare/core-v8.0.0-rc.16...core-v8.0.0-rc.17) (2026-07-20)


### Features

* scatter entrance timing and deepen the pull-in ([5f2e0f9](https://github.com/tryopendata/openchart/commit/5f2e0f9))
* host-legend API + nodeLabelPriority encoding channel ([839e1dd](https://github.com/tryopendata/openchart/commit/839e1dd))
* organic entrance pop + chrome collision fix ([2024728](https://github.com/tryopendata/openchart/commit/2024728))
* wrappers, docs, examples for the motion + API surface (Phase 9) ([7d6dff6](https://github.com/tryopendata/openchart/commit/7d6dff6))
* physics feel — springy drag + cursor repulsion (Phase 8) ([8d017e8](https://github.com/tryopendata/openchart/commit/8d017e8))
* unified update() + data transitions (Phase 7) ([06c0932](https://github.com/tryopendata/openchart/commit/06c0932))
* entrance choreography + seeded layout (Phase 6) ([36a5684](https://github.com/tryopendata/openchart/commit/36a5684))
* focus tweening, highlight API, interactive legend, tooltip/theme fixes ([0642d78](https://github.com/tryopendata/openchart/commit/0642d78))
* animated camera flights via interpolateZoom ([cd93dc4](https://github.com/tryopendata/openchart/commit/cd93dc4))


### Bug Fixes

* embed color profile in raster exports to fix washed-out colors ([9fed20b](https://github.com/tryopendata/openchart/commit/9fed20b))
* review fixes for entrance shift, zoom inset, and edge diff ([c44241b](https://github.com/tryopendata/openchart/commit/c44241b))
* close plan-review gaps before the RC cut ([4bd12d7](https://github.com/tryopendata/openchart/commit/4bd12d7))

## [8.0.0-rc.16](https://github.com/tryopendata/openchart/compare/core-v8.0.0-rc.15...core-v8.0.0-rc.16) (2026-07-20)


### Bug Fixes

* embed color profile in raster exports to fix washed-out colors ([9fed20b](https://github.com/tryopendata/openchart/commit/9fed20b))

## [8.0.0-rc.15](https://github.com/tryopendata/openchart/compare/core-v8.0.0-rc.14...core-v8.0.0-rc.15) (2026-07-19)


### Features

* host-legend API + nodeLabelPriority encoding channel ([839e1dd](https://github.com/tryopendata/openchart/commit/839e1dd))
* organic entrance pop + chrome collision fix ([2024728](https://github.com/tryopendata/openchart/commit/2024728))
* wrappers, docs, examples for the motion + API surface (Phase 9) ([7d6dff6](https://github.com/tryopendata/openchart/commit/7d6dff6))
* physics feel — springy drag + cursor repulsion (Phase 8) ([8d017e8](https://github.com/tryopendata/openchart/commit/8d017e8))
* unified update() + data transitions (Phase 7) ([06c0932](https://github.com/tryopendata/openchart/commit/06c0932))
* entrance choreography + seeded layout (Phase 6) ([36a5684](https://github.com/tryopendata/openchart/commit/36a5684))
* focus tweening, highlight API, interactive legend, tooltip/theme fixes ([0642d78](https://github.com/tryopendata/openchart/commit/0642d78))
* animated camera flights via interpolateZoom ([cd93dc4](https://github.com/tryopendata/openchart/commit/cd93dc4))
* Phase 3 — vanilla motion foundations ([7915a23](https://github.com/tryopendata/openchart/commit/7915a23))
* Phase 2 — engine resolution for motion/api fields ([f93a73c](https://github.com/tryopendata/openchart/commit/f93a73c))
* Phase 1 — motion/API spec types + schema ([bf55c29](https://github.com/tryopendata/openchart/commit/bf55c29))


### Bug Fixes

* review fixes for entrance shift, zoom inset, and edge diff ([c44241b](https://github.com/tryopendata/openchart/commit/c44241b))
* close plan-review gaps before the RC cut ([4bd12d7](https://github.com/tryopendata/openchart/commit/4bd12d7))

## [8.0.0-rc.14](https://github.com/tryopendata/openchart/compare/core-v8.0.0-rc.13...core-v8.0.0-rc.14) (2026-07-19)


### Features

* host-legend API + nodeLabelPriority encoding channel ([839e1dd](https://github.com/tryopendata/openchart/commit/839e1dd))
* organic entrance pop + chrome collision fix ([2024728](https://github.com/tryopendata/openchart/commit/2024728))
* wrappers, docs, examples for the motion + API surface (Phase 9) ([7d6dff6](https://github.com/tryopendata/openchart/commit/7d6dff6))
* physics feel — springy drag + cursor repulsion (Phase 8) ([8d017e8](https://github.com/tryopendata/openchart/commit/8d017e8))
* unified update() + data transitions (Phase 7) ([06c0932](https://github.com/tryopendata/openchart/commit/06c0932))
* entrance choreography + seeded layout (Phase 6) ([36a5684](https://github.com/tryopendata/openchart/commit/36a5684))
* focus tweening, highlight API, interactive legend, tooltip/theme fixes ([0642d78](https://github.com/tryopendata/openchart/commit/0642d78))
* animated camera flights via interpolateZoom ([cd93dc4](https://github.com/tryopendata/openchart/commit/cd93dc4))
* Phase 3 — vanilla motion foundations ([7915a23](https://github.com/tryopendata/openchart/commit/7915a23))
* Phase 2 — engine resolution for motion/api fields ([f93a73c](https://github.com/tryopendata/openchart/commit/f93a73c))
* Phase 1 — motion/API spec types + schema ([bf55c29](https://github.com/tryopendata/openchart/commit/bf55c29))
* add animated GIF export ([4c16eda](https://github.com/tryopendata/openchart/commit/4c16eda))


### Bug Fixes

* close plan-review gaps before the RC cut ([4bd12d7](https://github.com/tryopendata/openchart/commit/4bd12d7))

## [8.0.0-rc.13](https://github.com/tryopendata/openchart/compare/core-v8.0.0-rc.12...core-v8.0.0-rc.13) (2026-07-19)


### Features

* wrappers, docs, examples for the motion + API surface (Phase 9) ([7d6dff6](https://github.com/tryopendata/openchart/commit/7d6dff6))
* physics feel — springy drag + cursor repulsion (Phase 8) ([8d017e8](https://github.com/tryopendata/openchart/commit/8d017e8))
* unified update() + data transitions (Phase 7) ([06c0932](https://github.com/tryopendata/openchart/commit/06c0932))
* entrance choreography + seeded layout (Phase 6) ([36a5684](https://github.com/tryopendata/openchart/commit/36a5684))
* focus tweening, highlight API, interactive legend, tooltip/theme fixes ([0642d78](https://github.com/tryopendata/openchart/commit/0642d78))
* animated camera flights via interpolateZoom ([cd93dc4](https://github.com/tryopendata/openchart/commit/cd93dc4))
* Phase 3 — vanilla motion foundations ([7915a23](https://github.com/tryopendata/openchart/commit/7915a23))
* Phase 2 — engine resolution for motion/api fields ([f93a73c](https://github.com/tryopendata/openchart/commit/f93a73c))
* Phase 1 — motion/API spec types + schema ([bf55c29](https://github.com/tryopendata/openchart/commit/bf55c29))
* grow layout, maxLines cap, and plot-share guardrail ([fdae7da](https://github.com/tryopendata/openchart/commit/fdae7da))
* add animated GIF export ([4c16eda](https://github.com/tryopendata/openchart/commit/4c16eda))


### Bug Fixes

* close plan-review gaps before the RC cut ([4bd12d7](https://github.com/tryopendata/openchart/commit/4bd12d7))

## [8.0.0-rc.12](https://github.com/tryopendata/openchart/compare/core-v8.0.0-rc.11...core-v8.0.0-rc.12) (2026-07-18)


### Features

* grow layout, maxLines cap, and plot-share guardrail ([fdae7da](https://github.com/tryopendata/openchart/commit/fdae7da))
* add animated GIF export ([4c16eda](https://github.com/tryopendata/openchart/commit/4c16eda))
* add row and column encoding channels for directional faceting ([3a405ae](https://github.com/tryopendata/openchart/commit/3a405ae))
* 'top-left' overlay position for point legends ([757f34c](https://github.com/tryopendata/openchart/commit/757f34c))
* annotation creation gesture + spec-pointer paths (req-5, req-6) ([c54c7b1](https://github.com/tryopendata/openchart/commit/c54c7b1))
* annotation anchor data-space drag (req-4) ([1a380b3](https://github.com/tryopendata/openchart/commit/1a380b3))
* Phase A - ElementRef on payloads, editable prop, docs ([ea33a21](https://github.com/tryopendata/openchart/commit/ea33a21))
* animate point fill transitions on spec update ([4f56679](https://github.com/tryopendata/openchart/commit/4f56679))


### Bug Fixes

* encoding.color.format takes precedence over deprecated valueFormat ([98bd6d6](https://github.com/tryopendata/openchart/commit/98bd6d6))
* single owner for the y-axis gutter, ending the doubled left margin ([9ff3b26](https://github.com/tryopendata/openchart/commit/9ff3b26))
* point stagger var, projection inset, first-render camera init ([e19d4b9](https://github.com/tryopendata/openchart/commit/e19d4b9))
* address code review findings ([860a672](https://github.com/tryopendata/openchart/commit/860a672))
* points-based focus zoom produces correct zoom level ([36836bf](https://github.com/tryopendata/openchart/commit/36836bf))

## [8.0.0-rc.11](https://github.com/tryopendata/openchart/compare/core-v8.0.0-rc.10...core-v8.0.0-rc.11) (2026-07-17)


### Features

* add row and column encoding channels for directional faceting ([3a405ae](https://github.com/tryopendata/openchart/commit/3a405ae))
* 'top-left' overlay position for point legends ([757f34c](https://github.com/tryopendata/openchart/commit/757f34c))
* annotation creation gesture + spec-pointer paths (req-5, req-6) ([c54c7b1](https://github.com/tryopendata/openchart/commit/c54c7b1))
* annotation anchor data-space drag (req-4) ([1a380b3](https://github.com/tryopendata/openchart/commit/1a380b3))
* Phase A - ElementRef on payloads, editable prop, docs ([ea33a21](https://github.com/tryopendata/openchart/commit/ea33a21))
* animate point fill transitions on spec update ([4f56679](https://github.com/tryopendata/openchart/commit/4f56679))


### Bug Fixes

* encoding.color.format takes precedence over deprecated valueFormat ([98bd6d6](https://github.com/tryopendata/openchart/commit/98bd6d6))
* single owner for the y-axis gutter, ending the doubled left margin ([9ff3b26](https://github.com/tryopendata/openchart/commit/9ff3b26))
* point stagger var, projection inset, first-render camera init ([e19d4b9](https://github.com/tryopendata/openchart/commit/e19d4b9))
* address code review findings ([860a672](https://github.com/tryopendata/openchart/commit/860a672))
* points-based focus zoom produces correct zoom level ([36836bf](https://github.com/tryopendata/openchart/commit/36836bf))
* categorical map color rejects scale.scheme as dead config ([8db1d7f](https://github.com/tryopendata/openchart/commit/8db1d7f))
* graph scale.scheme is dead config too; correct docs ([82d724b](https://github.com/tryopendata/openchart/commit/82d724b))
* family-accurate scale.scheme validation; harden transition test guards ([c8bf396](https://github.com/tryopendata/openchart/commit/c8bf396))

## [8.0.0-rc.10](https://github.com/tryopendata/openchart/compare/core-v8.0.0-rc.9...core-v8.0.0-rc.10) (2026-07-17)


### Features

* add row and column encoding channels for directional faceting ([3a405ae](https://github.com/tryopendata/openchart/commit/3a405ae))
* 'top-left' overlay position for point legends ([757f34c](https://github.com/tryopendata/openchart/commit/757f34c))
* annotation creation gesture + spec-pointer paths (req-5, req-6) ([c54c7b1](https://github.com/tryopendata/openchart/commit/c54c7b1))
* annotation anchor data-space drag (req-4) ([1a380b3](https://github.com/tryopendata/openchart/commit/1a380b3))
* Phase A - ElementRef on payloads, editable prop, docs ([ea33a21](https://github.com/tryopendata/openchart/commit/ea33a21))
* animate point fill transitions on spec update ([4f56679](https://github.com/tryopendata/openchart/commit/4f56679))
* extend did-you-mean suggestions and scheme warnings to sankey/tilemap/barlist/graph validators ([3923cbe](https://github.com/tryopendata/openchart/commit/3923cbe))
* add points focus mode to fit the camera to point clusters ([b24f073](https://github.com/tryopendata/openchart/commit/b24f073))


### Bug Fixes

* point stagger var, projection inset, first-render camera init ([e19d4b9](https://github.com/tryopendata/openchart/commit/e19d4b9))
* address code review findings ([860a672](https://github.com/tryopendata/openchart/commit/860a672))
* points-based focus zoom produces correct zoom level ([36836bf](https://github.com/tryopendata/openchart/commit/36836bf))
* categorical map color rejects scale.scheme as dead config ([8db1d7f](https://github.com/tryopendata/openchart/commit/8db1d7f))
* graph scale.scheme is dead config too; correct docs ([82d724b](https://github.com/tryopendata/openchart/commit/82d724b))
* family-accurate scale.scheme validation; harden transition test guards ([c8bf396](https://github.com/tryopendata/openchart/commit/c8bf396))
* connectorOffset.from survives geometry moves ([2108cf4](https://github.com/tryopendata/openchart/commit/2108cf4))
* categorical legend honors legend.position and no longer overlaps the map ([4a67a20](https://github.com/tryopendata/openchart/commit/4a67a20))

## [8.0.0-rc.9](https://github.com/tryopendata/openchart/compare/core-v8.0.0-rc.8...core-v8.0.0-rc.9) (2026-07-17)


### Features

* 'top-left' overlay position for point legends ([757f34c](https://github.com/tryopendata/openchart/commit/757f34c))
* annotation creation gesture + spec-pointer paths (req-5, req-6) ([c54c7b1](https://github.com/tryopendata/openchart/commit/c54c7b1))
* annotation anchor data-space drag (req-4) ([1a380b3](https://github.com/tryopendata/openchart/commit/1a380b3))
* Phase A - ElementRef on payloads, editable prop, docs ([ea33a21](https://github.com/tryopendata/openchart/commit/ea33a21))
* animate point fill transitions on spec update ([4f56679](https://github.com/tryopendata/openchart/commit/4f56679))
* extend did-you-mean suggestions and scheme warnings to sankey/tilemap/barlist/graph validators ([3923cbe](https://github.com/tryopendata/openchart/commit/3923cbe))
* add points focus mode to fit the camera to point clusters ([b24f073](https://github.com/tryopendata/openchart/commit/b24f073))


### Bug Fixes

* point stagger var, projection inset, first-render camera init ([e19d4b9](https://github.com/tryopendata/openchart/commit/e19d4b9))
* address code review findings ([860a672](https://github.com/tryopendata/openchart/commit/860a672))
* points-based focus zoom produces correct zoom level ([36836bf](https://github.com/tryopendata/openchart/commit/36836bf))
* categorical map color rejects scale.scheme as dead config ([8db1d7f](https://github.com/tryopendata/openchart/commit/8db1d7f))
* graph scale.scheme is dead config too; correct docs ([82d724b](https://github.com/tryopendata/openchart/commit/82d724b))
* family-accurate scale.scheme validation; harden transition test guards ([c8bf396](https://github.com/tryopendata/openchart/commit/c8bf396))
* connectorOffset.from survives geometry moves ([2108cf4](https://github.com/tryopendata/openchart/commit/2108cf4))
* categorical legend honors legend.position and no longer overlaps the map ([4a67a20](https://github.com/tryopendata/openchart/commit/4a67a20))
* map entrance animation flash on focus-zoomed maps ([2b983c8](https://github.com/tryopendata/openchart/commit/2b983c8))

## [8.0.0-rc.8](https://github.com/tryopendata/openchart/compare/core-v8.0.0-rc.7...core-v8.0.0-rc.8) (2026-07-16)


### Features

* animate point fill transitions on spec update ([4f56679](https://github.com/tryopendata/openchart/commit/4f56679))
* extend did-you-mean suggestions and scheme warnings to sankey/tilemap/barlist/graph validators ([3923cbe](https://github.com/tryopendata/openchart/commit/3923cbe))
* add points focus mode to fit the camera to point clusters ([b24f073](https://github.com/tryopendata/openchart/commit/b24f073))
* add point/symbol layer to GeoMap ([f83a82f](https://github.com/tryopendata/openchart/commit/f83a82f))


### Bug Fixes

* points-based focus zoom produces correct zoom level ([36836bf](https://github.com/tryopendata/openchart/commit/36836bf))
* categorical map color rejects scale.scheme as dead config ([8db1d7f](https://github.com/tryopendata/openchart/commit/8db1d7f))
* graph scale.scheme is dead config too; correct docs ([82d724b](https://github.com/tryopendata/openchart/commit/82d724b))
* family-accurate scale.scheme validation; harden transition test guards ([c8bf396](https://github.com/tryopendata/openchart/commit/c8bf396))
* connectorOffset.from survives geometry moves ([2108cf4](https://github.com/tryopendata/openchart/commit/2108cf4))
* categorical legend honors legend.position and no longer overlaps the map ([4a67a20](https://github.com/tryopendata/openchart/commit/4a67a20))
* map entrance animation flash on focus-zoomed maps ([2b983c8](https://github.com/tryopendata/openchart/commit/2b983c8))
* SVG export failure and x-axis title overlap at large font sizes ([690ff18](https://github.com/tryopendata/openchart/commit/690ff18))

## [8.0.0-rc.7](https://github.com/tryopendata/openchart/compare/core-v8.0.0-rc.6...core-v8.0.0-rc.7) (2026-07-16)


### Features

* extend did-you-mean suggestions and scheme warnings to sankey/tilemap/barlist/graph validators ([3923cbe](https://github.com/tryopendata/openchart/commit/3923cbe))
* add points focus mode to fit the camera to point clusters ([b24f073](https://github.com/tryopendata/openchart/commit/b24f073))
* add point/symbol layer to GeoMap ([f83a82f](https://github.com/tryopendata/openchart/commit/f83a82f))


### Bug Fixes

* points-based focus zoom produces correct zoom level ([36836bf](https://github.com/tryopendata/openchart/commit/36836bf))
* categorical map color rejects scale.scheme as dead config ([8db1d7f](https://github.com/tryopendata/openchart/commit/8db1d7f))
* graph scale.scheme is dead config too; correct docs ([82d724b](https://github.com/tryopendata/openchart/commit/82d724b))
* family-accurate scale.scheme validation; harden transition test guards ([c8bf396](https://github.com/tryopendata/openchart/commit/c8bf396))
* connectorOffset.from survives geometry moves ([2108cf4](https://github.com/tryopendata/openchart/commit/2108cf4))
* categorical legend honors legend.position and no longer overlaps the map ([4a67a20](https://github.com/tryopendata/openchart/commit/4a67a20))
* map entrance animation flash on focus-zoomed maps ([2b983c8](https://github.com/tryopendata/openchart/commit/2b983c8))
* SVG export failure and x-axis title overlap at large font sizes ([690ff18](https://github.com/tryopendata/openchart/commit/690ff18))
* allow pre-release versions in release script ([2dda73a](https://github.com/tryopendata/openchart/commit/2dda73a))

## [8.0.0-rc.6](https://github.com/tryopendata/openchart/compare/core-v8.0.0-rc.5...core-v8.0.0-rc.6) (2026-07-16)


### Features

* add points focus mode to fit the camera to point clusters ([b24f073](https://github.com/tryopendata/openchart/commit/b24f073))
* add point/symbol layer to GeoMap ([f83a82f](https://github.com/tryopendata/openchart/commit/f83a82f))
* geo/choropleth map visualization (type: 'map') ([9e48aad](https://github.com/tryopendata/openchart/commit/9e48aad))


### Bug Fixes

* categorical legend honors legend.position and no longer overlaps the map ([4a67a20](https://github.com/tryopendata/openchart/commit/4a67a20))
* map entrance animation flash on focus-zoomed maps ([2b983c8](https://github.com/tryopendata/openchart/commit/2b983c8))
* SVG export failure and x-axis title overlap at large font sizes ([690ff18](https://github.com/tryopendata/openchart/commit/690ff18))
* allow pre-release versions in release script ([2dda73a](https://github.com/tryopendata/openchart/commit/2dda73a))
* v8 ([3e8bdd9](https://github.com/tryopendata/openchart/commit/3e8bdd9))
* facet gridlines, x-axis labels, panel height growth, line chart zero:false, map bulk animation, examples typecheck ([e9267ad](https://github.com/tryopendata/openchart/commit/e9267ad))
* map legend collision, entrance animation, focus dim, mercator fitting ([20a9f81](https://github.com/tryopendata/openchart/commit/20a9f81))
* address remaining code review findings for map infra ([cf15da1](https://github.com/tryopendata/openchart/commit/cf15da1))
* address code review findings for geo/choropleth ([3915d93](https://github.com/tryopendata/openchart/commit/3915d93))
* map layout, legend, animation, camera, focus, and story integration ([66dc26b](https://github.com/tryopendata/openchart/commit/66dc26b))
* map container overflow, county demo data join, tooltip channel, validation ([5e1df21](https://github.com/tryopendata/openchart/commit/5e1df21))
* address code review findings for geo/choropleth ([e102747](https://github.com/tryopendata/openchart/commit/e102747))


### Refactoring

* CSS infrastructure overhaul (cascade layers, token codegen, sourcemaps) ([227cec3](https://github.com/tryopendata/openchart/commit/227cec3))

## [8.0.0-rc.5](https://github.com/tryopendata/openchart/compare/core-v8.0.0-rc.4...core-v8.0.0-rc.5) (2026-07-15)


### Features

* add points focus mode to fit the camera to point clusters ([b24f073](https://github.com/tryopendata/openchart/commit/b24f073))
* add point/symbol layer to GeoMap ([f83a82f](https://github.com/tryopendata/openchart/commit/f83a82f))
* geo/choropleth map visualization (type: 'map') ([9e48aad](https://github.com/tryopendata/openchart/commit/9e48aad))
* v8 breaking release — stack flip, theta canonical, dead channel removal ([3649bf9](https://github.com/tryopendata/openchart/commit/3649bf9))
* default compact number formatting across all chart surfaces ([81e10d3](https://github.com/tryopendata/openchart/commit/81e10d3))
* redesign callouts for editorial quality ([28e9375](https://github.com/tryopendata/openchart/commit/28e9375))
* VL-aligned spec grammar for v8 ([f20cc4c](https://github.com/tryopendata/openchart/commit/f20cc4c))
* plural legend slot and a size legend for bubble charts ([42879e6](https://github.com/tryopendata/openchart/commit/42879e6))


### Bug Fixes

* map entrance animation flash on focus-zoomed maps ([2b983c8](https://github.com/tryopendata/openchart/commit/2b983c8))
* SVG export failure and x-axis title overlap at large font sizes ([690ff18](https://github.com/tryopendata/openchart/commit/690ff18))
* allow pre-release versions in release script ([2dda73a](https://github.com/tryopendata/openchart/commit/2dda73a))
* v8 ([3e8bdd9](https://github.com/tryopendata/openchart/commit/3e8bdd9))
* facet gridlines, x-axis labels, panel height growth, line chart zero:false, map bulk animation, examples typecheck ([e9267ad](https://github.com/tryopendata/openchart/commit/e9267ad))
* map legend collision, entrance animation, focus dim, mercator fitting ([20a9f81](https://github.com/tryopendata/openchart/commit/20a9f81))
* address remaining code review findings for map infra ([cf15da1](https://github.com/tryopendata/openchart/commit/cf15da1))
* address code review findings for geo/choropleth ([3915d93](https://github.com/tryopendata/openchart/commit/3915d93))
* map layout, legend, animation, camera, focus, and story integration ([66dc26b](https://github.com/tryopendata/openchart/commit/66dc26b))
* map container overflow, county demo data join, tooltip channel, validation ([5e1df21](https://github.com/tryopendata/openchart/commit/5e1df21))
* address code review findings for geo/choropleth ([e102747](https://github.com/tryopendata/openchart/commit/e102747))
* address code review findings for number formatting ([ab7b65e](https://github.com/tryopendata/openchart/commit/ab7b65e))
* code review findings for default number formatting ([45afb80](https://github.com/tryopendata/openchart/commit/45afb80))
* right-edge annotation margin collapsed chart width ([d86c808](https://github.com/tryopendata/openchart/commit/d86c808))
* annotations ([a97494b](https://github.com/tryopendata/openchart/commit/a97494b))
* an offset means hand-placed, with or without an anchor ([ce46eba](https://github.com/tryopendata/openchart/commit/ce46eba))
* make offset an aimable control, give geometry one owner ([febb4c3](https://github.com/tryopendata/openchart/commit/febb4c3))
* make the connector gate arrow-aware, and test the edit path ([4c7ad9d](https://github.com/tryopendata/openchart/commit/4c7ad9d))
* close the gaps the review found ([c418b7a](https://github.com/tryopendata/openchart/commit/c418b7a))
* let the defaults own annotation typography and centering ([a216435](https://github.com/tryopendata/openchart/commit/a216435))
* make a bare text annotation draw its leader ([842c1dc](https://github.com/tryopendata/openchart/commit/842c1dc))
* let callouts live in the margin without demoting ([fdca221](https://github.com/tryopendata/openchart/commit/fdca221))
* thin crowded callouts at narrow widths ([e141172](https://github.com/tryopendata/openchart/commit/e141172))
* make the size legend readable at any scale ([61bf709](https://github.com/tryopendata/openchart/commit/61bf709))
* code review ([b22d89d](https://github.com/tryopendata/openchart/commit/b22d89d))
* scroll-driver capture, rotated-label truncation, graph compile ([9894585](https://github.com/tryopendata/openchart/commit/9894585))
* tween mark color and key annotations across data updates ([77d23df](https://github.com/tryopendata/openchart/commit/77d23df))
* share layered domains per channel, and centralize the footnote band ([05855bf](https://github.com/tryopendata/openchart/commit/05855bf))
* rect heatmap, mark geometry, and size/color scale correctness ([950f714](https://github.com/tryopendata/openchart/commit/950f714))


### Refactoring

* CSS infrastructure overhaul (cascade layers, token codegen, sourcemaps) ([227cec3](https://github.com/tryopendata/openchart/commit/227cec3))
* align gallery design system with OpenData ([0b7a7fa](https://github.com/tryopendata/openchart/commit/0b7a7fa))

## [8.0.0-rc.4](https://github.com/tryopendata/openchart/compare/core-v8.0.0-rc.3...core-v8.0.0-rc.4) (2026-07-15)


### Bug Fixes

* map entrance animation flash on focus-zoomed maps ([2b983c8](https://github.com/tryopendata/openchart/commit/2b983c8))

## [8.0.0-rc.3](https://github.com/tryopendata/openchart/compare/core-v8.0.0-rc.2...core-v8.0.0-rc.3) (2026-07-15)


### Features

* add point/symbol layer to GeoMap ([f83a82f](https://github.com/tryopendata/openchart/commit/f83a82f))
* geo/choropleth map visualization (type: 'map') ([9e48aad](https://github.com/tryopendata/openchart/commit/9e48aad))
* v8 breaking release — stack flip, theta canonical, dead channel removal ([3649bf9](https://github.com/tryopendata/openchart/commit/3649bf9))
* default compact number formatting across all chart surfaces ([81e10d3](https://github.com/tryopendata/openchart/commit/81e10d3))
* redesign callouts for editorial quality ([28e9375](https://github.com/tryopendata/openchart/commit/28e9375))
* VL-aligned spec grammar for v8 ([f20cc4c](https://github.com/tryopendata/openchart/commit/f20cc4c))
* plural legend slot and a size legend for bubble charts ([42879e6](https://github.com/tryopendata/openchart/commit/42879e6))


### Bug Fixes

* SVG export failure and x-axis title overlap at large font sizes ([690ff18](https://github.com/tryopendata/openchart/commit/690ff18))
* allow pre-release versions in release script ([2dda73a](https://github.com/tryopendata/openchart/commit/2dda73a))
* v8 ([3e8bdd9](https://github.com/tryopendata/openchart/commit/3e8bdd9))
* facet gridlines, x-axis labels, panel height growth, line chart zero:false, map bulk animation, examples typecheck ([e9267ad](https://github.com/tryopendata/openchart/commit/e9267ad))
* map legend collision, entrance animation, focus dim, mercator fitting ([20a9f81](https://github.com/tryopendata/openchart/commit/20a9f81))
* address remaining code review findings for map infra ([cf15da1](https://github.com/tryopendata/openchart/commit/cf15da1))
* address code review findings for geo/choropleth ([3915d93](https://github.com/tryopendata/openchart/commit/3915d93))
* map layout, legend, animation, camera, focus, and story integration ([66dc26b](https://github.com/tryopendata/openchart/commit/66dc26b))
* map container overflow, county demo data join, tooltip channel, validation ([5e1df21](https://github.com/tryopendata/openchart/commit/5e1df21))
* address code review findings for geo/choropleth ([e102747](https://github.com/tryopendata/openchart/commit/e102747))
* address code review findings for number formatting ([ab7b65e](https://github.com/tryopendata/openchart/commit/ab7b65e))
* code review findings for default number formatting ([45afb80](https://github.com/tryopendata/openchart/commit/45afb80))
* right-edge annotation margin collapsed chart width ([d86c808](https://github.com/tryopendata/openchart/commit/d86c808))
* annotations ([a97494b](https://github.com/tryopendata/openchart/commit/a97494b))
* an offset means hand-placed, with or without an anchor ([ce46eba](https://github.com/tryopendata/openchart/commit/ce46eba))
* make offset an aimable control, give geometry one owner ([febb4c3](https://github.com/tryopendata/openchart/commit/febb4c3))
* make the connector gate arrow-aware, and test the edit path ([4c7ad9d](https://github.com/tryopendata/openchart/commit/4c7ad9d))
* close the gaps the review found ([c418b7a](https://github.com/tryopendata/openchart/commit/c418b7a))
* let the defaults own annotation typography and centering ([a216435](https://github.com/tryopendata/openchart/commit/a216435))
* make a bare text annotation draw its leader ([842c1dc](https://github.com/tryopendata/openchart/commit/842c1dc))
* let callouts live in the margin without demoting ([fdca221](https://github.com/tryopendata/openchart/commit/fdca221))
* thin crowded callouts at narrow widths ([e141172](https://github.com/tryopendata/openchart/commit/e141172))
* make the size legend readable at any scale ([61bf709](https://github.com/tryopendata/openchart/commit/61bf709))
* code review ([b22d89d](https://github.com/tryopendata/openchart/commit/b22d89d))
* scroll-driver capture, rotated-label truncation, graph compile ([9894585](https://github.com/tryopendata/openchart/commit/9894585))
* tween mark color and key annotations across data updates ([77d23df](https://github.com/tryopendata/openchart/commit/77d23df))
* share layered domains per channel, and centralize the footnote band ([05855bf](https://github.com/tryopendata/openchart/commit/05855bf))
* rect heatmap, mark geometry, and size/color scale correctness ([950f714](https://github.com/tryopendata/openchart/commit/950f714))
* text wrapping for chrome and suppress categorical value labels (#105) ([7f3a655](https://github.com/tryopendata/openchart/commit/7f3a655))


### Refactoring

* CSS infrastructure overhaul (cascade layers, token codegen, sourcemaps) ([227cec3](https://github.com/tryopendata/openchart/commit/227cec3))
* align gallery design system with OpenData ([0b7a7fa](https://github.com/tryopendata/openchart/commit/0b7a7fa))

## [8.0.0-rc.2](https://github.com/tryopendata/openchart/compare/core-v8.0.0-rc.1...core-v8.0.0-rc.2) (2026-07-14)


### Features

* geo/choropleth map visualization (type: 'map') ([9e48aad](https://github.com/tryopendata/openchart/commit/9e48aad))
* v8 breaking release — stack flip, theta canonical, dead channel removal ([3649bf9](https://github.com/tryopendata/openchart/commit/3649bf9))
* default compact number formatting across all chart surfaces ([81e10d3](https://github.com/tryopendata/openchart/commit/81e10d3))
* redesign callouts for editorial quality ([28e9375](https://github.com/tryopendata/openchart/commit/28e9375))
* VL-aligned spec grammar for v8 ([f20cc4c](https://github.com/tryopendata/openchart/commit/f20cc4c))
* plural legend slot and a size legend for bubble charts ([42879e6](https://github.com/tryopendata/openchart/commit/42879e6))
* annotation arrow control — object-form connector with straight arrows and curve opt-out (#103) ([0c883d4](https://github.com/tryopendata/openchart/commit/0c883d4))


### Bug Fixes

* SVG export failure and x-axis title overlap at large font sizes ([690ff18](https://github.com/tryopendata/openchart/commit/690ff18))
* allow pre-release versions in release script ([2dda73a](https://github.com/tryopendata/openchart/commit/2dda73a))
* v8 ([3e8bdd9](https://github.com/tryopendata/openchart/commit/3e8bdd9))
* facet gridlines, x-axis labels, panel height growth, line chart zero:false, map bulk animation, examples typecheck ([e9267ad](https://github.com/tryopendata/openchart/commit/e9267ad))
* map legend collision, entrance animation, focus dim, mercator fitting ([20a9f81](https://github.com/tryopendata/openchart/commit/20a9f81))
* address remaining code review findings for map infra ([cf15da1](https://github.com/tryopendata/openchart/commit/cf15da1))
* address code review findings for geo/choropleth ([3915d93](https://github.com/tryopendata/openchart/commit/3915d93))
* map layout, legend, animation, camera, focus, and story integration ([66dc26b](https://github.com/tryopendata/openchart/commit/66dc26b))
* map container overflow, county demo data join, tooltip channel, validation ([5e1df21](https://github.com/tryopendata/openchart/commit/5e1df21))
* address code review findings for geo/choropleth ([e102747](https://github.com/tryopendata/openchart/commit/e102747))
* address code review findings for number formatting ([ab7b65e](https://github.com/tryopendata/openchart/commit/ab7b65e))
* code review findings for default number formatting ([45afb80](https://github.com/tryopendata/openchart/commit/45afb80))
* right-edge annotation margin collapsed chart width ([d86c808](https://github.com/tryopendata/openchart/commit/d86c808))
* annotations ([a97494b](https://github.com/tryopendata/openchart/commit/a97494b))
* an offset means hand-placed, with or without an anchor ([ce46eba](https://github.com/tryopendata/openchart/commit/ce46eba))
* make offset an aimable control, give geometry one owner ([febb4c3](https://github.com/tryopendata/openchart/commit/febb4c3))
* make the connector gate arrow-aware, and test the edit path ([4c7ad9d](https://github.com/tryopendata/openchart/commit/4c7ad9d))
* close the gaps the review found ([c418b7a](https://github.com/tryopendata/openchart/commit/c418b7a))
* let the defaults own annotation typography and centering ([a216435](https://github.com/tryopendata/openchart/commit/a216435))
* make a bare text annotation draw its leader ([842c1dc](https://github.com/tryopendata/openchart/commit/842c1dc))
* let callouts live in the margin without demoting ([fdca221](https://github.com/tryopendata/openchart/commit/fdca221))
* thin crowded callouts at narrow widths ([e141172](https://github.com/tryopendata/openchart/commit/e141172))
* make the size legend readable at any scale ([61bf709](https://github.com/tryopendata/openchart/commit/61bf709))
* code review ([b22d89d](https://github.com/tryopendata/openchart/commit/b22d89d))
* scroll-driver capture, rotated-label truncation, graph compile ([9894585](https://github.com/tryopendata/openchart/commit/9894585))
* tween mark color and key annotations across data updates ([77d23df](https://github.com/tryopendata/openchart/commit/77d23df))
* share layered domains per channel, and centralize the footnote band ([05855bf](https://github.com/tryopendata/openchart/commit/05855bf))
* rect heatmap, mark geometry, and size/color scale correctness ([950f714](https://github.com/tryopendata/openchart/commit/950f714))
* text wrapping for chrome and suppress categorical value labels (#105) ([7f3a655](https://github.com/tryopendata/openchart/commit/7f3a655))


### Refactoring

* CSS infrastructure overhaul (cascade layers, token codegen, sourcemaps) ([227cec3](https://github.com/tryopendata/openchart/commit/227cec3))
* align gallery design system with OpenData ([0b7a7fa](https://github.com/tryopendata/openchart/commit/0b7a7fa))

## [8.0.0-rc.1](https://github.com/tryopendata/openchart/compare/core-v7.11.0...core-v8.0.0-rc.1) (2026-07-14)


### Features

* geo/choropleth map visualization (type: 'map') ([9e48aad](https://github.com/tryopendata/openchart/commit/9e48aad))
* v8 breaking release — stack flip, theta canonical, dead channel removal ([3649bf9](https://github.com/tryopendata/openchart/commit/3649bf9))
* default compact number formatting across all chart surfaces ([81e10d3](https://github.com/tryopendata/openchart/commit/81e10d3))
* redesign callouts for editorial quality ([28e9375](https://github.com/tryopendata/openchart/commit/28e9375))
* VL-aligned spec grammar for v8 ([f20cc4c](https://github.com/tryopendata/openchart/commit/f20cc4c))
* plural legend slot and a size legend for bubble charts ([42879e6](https://github.com/tryopendata/openchart/commit/42879e6))
* annotation arrow control — object-form connector with straight arrows and curve opt-out (#103) ([0c883d4](https://github.com/tryopendata/openchart/commit/0c883d4))


### Bug Fixes

* allow pre-release versions in release script ([2dda73a](https://github.com/tryopendata/openchart/commit/2dda73a))
* v8 ([3e8bdd9](https://github.com/tryopendata/openchart/commit/3e8bdd9))
* facet gridlines, x-axis labels, panel height growth, line chart zero:false, map bulk animation, examples typecheck ([e9267ad](https://github.com/tryopendata/openchart/commit/e9267ad))
* map legend collision, entrance animation, focus dim, mercator fitting ([20a9f81](https://github.com/tryopendata/openchart/commit/20a9f81))
* address remaining code review findings for map infra ([cf15da1](https://github.com/tryopendata/openchart/commit/cf15da1))
* address code review findings for geo/choropleth ([3915d93](https://github.com/tryopendata/openchart/commit/3915d93))
* map layout, legend, animation, camera, focus, and story integration ([66dc26b](https://github.com/tryopendata/openchart/commit/66dc26b))
* map container overflow, county demo data join, tooltip channel, validation ([5e1df21](https://github.com/tryopendata/openchart/commit/5e1df21))
* address code review findings for geo/choropleth ([e102747](https://github.com/tryopendata/openchart/commit/e102747))
* address code review findings for number formatting ([ab7b65e](https://github.com/tryopendata/openchart/commit/ab7b65e))
* code review findings for default number formatting ([45afb80](https://github.com/tryopendata/openchart/commit/45afb80))
* right-edge annotation margin collapsed chart width ([d86c808](https://github.com/tryopendata/openchart/commit/d86c808))
* annotations ([a97494b](https://github.com/tryopendata/openchart/commit/a97494b))
* an offset means hand-placed, with or without an anchor ([ce46eba](https://github.com/tryopendata/openchart/commit/ce46eba))
* make offset an aimable control, give geometry one owner ([febb4c3](https://github.com/tryopendata/openchart/commit/febb4c3))
* make the connector gate arrow-aware, and test the edit path ([4c7ad9d](https://github.com/tryopendata/openchart/commit/4c7ad9d))
* close the gaps the review found ([c418b7a](https://github.com/tryopendata/openchart/commit/c418b7a))
* let the defaults own annotation typography and centering ([a216435](https://github.com/tryopendata/openchart/commit/a216435))
* make a bare text annotation draw its leader ([842c1dc](https://github.com/tryopendata/openchart/commit/842c1dc))
* let callouts live in the margin without demoting ([fdca221](https://github.com/tryopendata/openchart/commit/fdca221))
* thin crowded callouts at narrow widths ([e141172](https://github.com/tryopendata/openchart/commit/e141172))
* make the size legend readable at any scale ([61bf709](https://github.com/tryopendata/openchart/commit/61bf709))
* code review ([b22d89d](https://github.com/tryopendata/openchart/commit/b22d89d))
* scroll-driver capture, rotated-label truncation, graph compile ([9894585](https://github.com/tryopendata/openchart/commit/9894585))
* tween mark color and key annotations across data updates ([77d23df](https://github.com/tryopendata/openchart/commit/77d23df))
* share layered domains per channel, and centralize the footnote band ([05855bf](https://github.com/tryopendata/openchart/commit/05855bf))
* rect heatmap, mark geometry, and size/color scale correctness ([950f714](https://github.com/tryopendata/openchart/commit/950f714))
* text wrapping for chrome and suppress categorical value labels (#105) ([7f3a655](https://github.com/tryopendata/openchart/commit/7f3a655))


### Refactoring

* CSS infrastructure overhaul (cascade layers, token codegen, sourcemaps) ([227cec3](https://github.com/tryopendata/openchart/commit/227cec3))
* align gallery design system with OpenData ([0b7a7fa](https://github.com/tryopendata/openchart/commit/0b7a7fa))

## [7.11.0](https://github.com/tryopendata/openchart/compare/core-v7.10.0...core-v7.11.0) (2026-07-10)


### Features

* compact temporal tick formats — try shorter labels before dropping ticks (#101) ([894e2df](https://github.com/tryopendata/openchart/commit/894e2df))
* animated data-update transitions (#95) ([94a2873](https://github.com/tryopendata/openchart/commit/94a2873))
* add categorical color encoding support ([83f28d6](https://github.com/tryopendata/openchart/commit/83f28d6))


### Bug Fixes

* grow auto-height figures with chrome instead of squishing the plot (#102) ([26c2450](https://github.com/tryopendata/openchart/commit/26c2450))
* replace band-label span thinning with parallel-ribbon model (#99) ([7d16588](https://github.com/tryopendata/openchart/commit/7d16588))
* two mobile axis corner cases from the 7.9.1 fixes (#98) ([bffcc8e](https://github.com/tryopendata/openchart/commit/bffcc8e))
* less aggressive x-axis thinning and tighter inline y-title on mobile (#97) ([1087924](https://github.com/tryopendata/openchart/commit/1087924))
* tilemap readability on small/mobile widths (#96) ([fc95777](https://github.com/tryopendata/openchart/commit/fc95777))
* address code review findings + release v7.8.0 ([d6bcd96](https://github.com/tryopendata/openchart/commit/d6bcd96))
* address code review findings ([f4a01b7](https://github.com/tryopendata/openchart/commit/f4a01b7))

## [7.10.0](https://github.com/tryopendata/openchart/compare/core-v7.9.3...core-v7.10.0) (2026-07-10)


### Features

* compact temporal tick formats — try shorter labels before dropping ticks (#101) ([894e2df](https://github.com/tryopendata/openchart/commit/894e2df))

## [7.9.3](https://github.com/tryopendata/openchart/compare/core-v7.9.2...core-v7.9.3) (2026-07-10)


### Bug Fixes

* replace band-label span thinning with parallel-ribbon model (#99) ([7d16588](https://github.com/tryopendata/openchart/commit/7d16588))

## [7.9.2](https://github.com/tryopendata/openchart/compare/core-v7.9.1...core-v7.9.2) (2026-07-09)


### Features

* animated data-update transitions (#95) ([94a2873](https://github.com/tryopendata/openchart/commit/94a2873))
* add categorical color encoding support ([83f28d6](https://github.com/tryopendata/openchart/commit/83f28d6))
* SSR/static rendering — renderStaticSVG for server-side SVG generation ([4dd79f2](https://github.com/tryopendata/openchart/commit/4dd79f2))
* responsive auto-thinning for annotations and endpoint labels ([7ea2226](https://github.com/tryopendata/openchart/commit/7ea2226))
* theming design tokens — TokenValue, widened ThemeConfig, seriesStrategy, CSS custom props, presets (#94) ([316428c](https://github.com/tryopendata/openchart/commit/316428c))
* add encoding.facet for small-multiples / faceted charts (#93) ([fac6188](https://github.com/tryopendata/openchart/commit/fac6188))


### Bug Fixes

* two mobile axis corner cases from the 7.9.1 fixes (#98) ([bffcc8e](https://github.com/tryopendata/openchart/commit/bffcc8e))
* less aggressive x-axis thinning and tighter inline y-title on mobile (#97) ([1087924](https://github.com/tryopendata/openchart/commit/1087924))
* tilemap readability on small/mobile widths (#96) ([fc95777](https://github.com/tryopendata/openchart/commit/fc95777))
* address code review findings + release v7.8.0 ([d6bcd96](https://github.com/tryopendata/openchart/commit/d6bcd96))
* address code review findings ([f4a01b7](https://github.com/tryopendata/openchart/commit/f4a01b7))
* address code review — missing CSS rules, reentrance guard, caching ([a628717](https://github.com/tryopendata/openchart/commit/a628717))
* use CSS custom properties in static SVG style block for theme overridability ([fbca86c](https://github.com/tryopendata/openchart/commit/fbca86c))
* address code review findings for static rendering ([de6454a](https://github.com/tryopendata/openchart/commit/de6454a))

## [7.9.1](https://github.com/tryopendata/openchart/compare/core-v7.9.0...core-v7.9.1) (2026-07-09)


### Bug Fixes

* less aggressive x-axis thinning and tighter inline y-title on mobile (#97) ([1087924](https://github.com/tryopendata/openchart/commit/1087924))
* tilemap readability on small/mobile widths (#96) ([fc95777](https://github.com/tryopendata/openchart/commit/fc95777))

## [7.9.0](https://github.com/tryopendata/openchart/compare/core-v7.8.0...core-v7.9.0) (2026-07-09)


### Features

* animated data-update transitions (#95) ([94a2873](https://github.com/tryopendata/openchart/commit/94a2873))
* add categorical color encoding support ([83f28d6](https://github.com/tryopendata/openchart/commit/83f28d6))
* SSR/static rendering — renderStaticSVG for server-side SVG generation ([4dd79f2](https://github.com/tryopendata/openchart/commit/4dd79f2))
* responsive auto-thinning for annotations and endpoint labels ([7ea2226](https://github.com/tryopendata/openchart/commit/7ea2226))
* theming design tokens — TokenValue, widened ThemeConfig, seriesStrategy, CSS custom props, presets (#94) ([316428c](https://github.com/tryopendata/openchart/commit/316428c))
* add encoding.facet for small-multiples / faceted charts (#93) ([fac6188](https://github.com/tryopendata/openchart/commit/fac6188))
* add encoding.color.highlight for editorial emphasis (#92) ([69e5dc1](https://github.com/tryopendata/openchart/commit/69e5dc1))
* direct labeling gaps — redundancy rule, series cutoff, both-ends labels (#91) ([eba8b90](https://github.com/tryopendata/openchart/commit/eba8b90))


### Bug Fixes

* address code review findings + release v7.8.0 ([d6bcd96](https://github.com/tryopendata/openchart/commit/d6bcd96))
* address code review findings ([f4a01b7](https://github.com/tryopendata/openchart/commit/f4a01b7))
* address code review — missing CSS rules, reentrance guard, caching ([a628717](https://github.com/tryopendata/openchart/commit/a628717))
* use CSS custom properties in static SVG style block for theme overridability ([fbca86c](https://github.com/tryopendata/openchart/commit/fbca86c))
* address code review findings for static rendering ([de6454a](https://github.com/tryopendata/openchart/commit/de6454a))
* editorial defaults audit — tabular-nums, domain line, scatter gridlines (#90) ([769e927](https://github.com/tryopendata/openchart/commit/769e927))

## [7.7.0](https://github.com/tryopendata/openchart/compare/core-v7.6.1...core-v7.7.0) (2026-07-09)


### Features

* add categorical color encoding support ([83f28d6](https://github.com/tryopendata/openchart/commit/83f28d6))
* SSR/static rendering — renderStaticSVG for server-side SVG generation ([4dd79f2](https://github.com/tryopendata/openchart/commit/4dd79f2))
* responsive auto-thinning for annotations and endpoint labels ([7ea2226](https://github.com/tryopendata/openchart/commit/7ea2226))
* theming design tokens — TokenValue, widened ThemeConfig, seriesStrategy, CSS custom props, presets (#94) ([316428c](https://github.com/tryopendata/openchart/commit/316428c))
* add encoding.facet for small-multiples / faceted charts (#93) ([fac6188](https://github.com/tryopendata/openchart/commit/fac6188))
* add encoding.color.highlight for editorial emphasis (#92) ([69e5dc1](https://github.com/tryopendata/openchart/commit/69e5dc1))
* direct labeling gaps — redundancy rule, series cutoff, both-ends labels (#91) ([eba8b90](https://github.com/tryopendata/openchart/commit/eba8b90))


### Bug Fixes

* address code review findings ([f4a01b7](https://github.com/tryopendata/openchart/commit/f4a01b7))
* address code review — missing CSS rules, reentrance guard, caching ([a628717](https://github.com/tryopendata/openchart/commit/a628717))
* use CSS custom properties in static SVG style block for theme overridability ([fbca86c](https://github.com/tryopendata/openchart/commit/fbca86c))
* address code review findings for static rendering ([de6454a](https://github.com/tryopendata/openchart/commit/de6454a))
* editorial defaults audit — tabular-nums, domain line, scatter gridlines (#90) ([769e927](https://github.com/tryopendata/openchart/commit/769e927))

## Unreleased

### Added

- Static SVG rendering via `renderStaticSVG()` from `@opendata-ai/openchart-vanilla/static`. Generates standalone, deterministic SVG strings from chart specs in Node.js using happy-dom as a DOM shim. Supports custom themes, dark mode, and a11y attributes.
- Node.js example script at `examples/static-render.mjs`

## [7.6.1](https://github.com/tryopendata/openchart/compare/core-v7.6.0...core-v7.6.1) (2026-07-04)


### Bug Fixes

* compile leaf layers in the primary layout's chart area (#89) ([117d09f](https://github.com/tryopendata/openchart/commit/117d09f))

## [7.6.0](https://github.com/tryopendata/openchart/compare/core-v7.5.0...core-v7.6.0) (2026-07-04)


### Features

* add mark.trendline opt-out for scatter regression line (#88) ([6fe79ba](https://github.com/tryopendata/openchart/commit/6fe79ba))
* honor explicit domain and range on scatter bubble size scale (#87) ([718d53d](https://github.com/tryopendata/openchart/commit/718d53d))
* theme-driven metric font sizes and refline fontSize/fontWeight overrides (#82) ([3b6b46f](https://github.com/tryopendata/openchart/commit/3b6b46f))
* axis title offset, extendToEdges, hanging baseline, legend alignment (#81) ([5b9f7d2](https://github.com/tryopendata/openchart/commit/5b9f7d2))
* area chart mark.point support and point scale paddingOuter alias (#80) ([f66e160](https://github.com/tryopendata/openchart/commit/f66e160))
* theme typography controls, axis label suffix, and vivid palette (#79) ([71f3981](https://github.com/tryopendata/openchart/commit/71f3981))


### Bug Fixes

* drop phantom legend entry from rows missing the color field (#86) ([32bcd29](https://github.com/tryopendata/openchart/commit/32bcd29))
* iOS Safari text layout, font-load recompile, and mobile label collisions (#85) ([5143eb0](https://github.com/tryopendata/openchart/commit/5143eb0))
* horizontal bars overrun y-axis labels when x-domain excludes zero (#83) ([65dc8b1](https://github.com/tryopendata/openchart/commit/65dc8b1))


### Refactoring

* prod-ready cleanup for measure-then-freeze layout (#84) ([83dc7b4](https://github.com/tryopendata/openchart/commit/83dc7b4))

## [7.5.0](https://github.com/tryopendata/openchart/compare/core-v7.4.1...core-v7.5.0) (2026-07-04)


### Features

* honor explicit domain and range on scatter bubble size scale (#87) ([718d53d](https://github.com/tryopendata/openchart/commit/718d53d))

## [7.4.1](https://github.com/tryopendata/openchart/compare/core-v7.4.0...core-v7.4.1) (2026-07-04)


### Features

* theme-driven metric font sizes and refline fontSize/fontWeight overrides (#82) ([3b6b46f](https://github.com/tryopendata/openchart/commit/3b6b46f))
* axis title offset, extendToEdges, hanging baseline, legend alignment (#81) ([5b9f7d2](https://github.com/tryopendata/openchart/commit/5b9f7d2))
* area chart mark.point support and point scale paddingOuter alias (#80) ([f66e160](https://github.com/tryopendata/openchart/commit/f66e160))
* theme typography controls, axis label suffix, and vivid palette (#79) ([71f3981](https://github.com/tryopendata/openchart/commit/71f3981))


### Bug Fixes

* drop phantom legend entry from rows missing the color field (#86) ([32bcd29](https://github.com/tryopendata/openchart/commit/32bcd29))
* iOS Safari text layout, font-load recompile, and mobile label collisions (#85) ([5143eb0](https://github.com/tryopendata/openchart/commit/5143eb0))
* horizontal bars overrun y-axis labels when x-domain excludes zero (#83) ([65dc8b1](https://github.com/tryopendata/openchart/commit/65dc8b1))
* tighten chrome-to-legend gap and y-axis title clearance (#77) ([8d81359](https://github.com/tryopendata/openchart/commit/8d81359))
* align table footer source text and brand watermark on one line ([b5ffbba](https://github.com/tryopendata/openchart/commit/b5ffbba))
* preserve explicit chrome color overrides through dark-mode adaptation ([f555c85](https://github.com/tryopendata/openchart/commit/f555c85))


### Refactoring

* prod-ready cleanup for measure-then-freeze layout (#84) ([83dc7b4](https://github.com/tryopendata/openchart/commit/83dc7b4))

## [7.4.0](https://github.com/tryopendata/openchart/compare/core-v7.3.0...core-v7.4.0) (2026-07-04)


### Bug Fixes

* iOS Safari text layout, font-load recompile, and mobile label collisions (#85) ([5143eb0](https://github.com/tryopendata/openchart/commit/5143eb0))

## [7.3.0](https://github.com/tryopendata/openchart/compare/core-v7.2.4...core-v7.3.0) (2026-07-03)


### Features

* theme-driven metric font sizes and refline fontSize/fontWeight overrides (#82) ([3b6b46f](https://github.com/tryopendata/openchart/commit/3b6b46f))
* axis title offset, extendToEdges, hanging baseline, legend alignment (#81) ([5b9f7d2](https://github.com/tryopendata/openchart/commit/5b9f7d2))
* area chart mark.point support and point scale paddingOuter alias (#80) ([f66e160](https://github.com/tryopendata/openchart/commit/f66e160))
* theme typography controls, axis label suffix, and vivid palette (#79) ([71f3981](https://github.com/tryopendata/openchart/commit/71f3981))


### Bug Fixes

* horizontal bars overrun y-axis labels when x-domain excludes zero (#83) ([65dc8b1](https://github.com/tryopendata/openchart/commit/65dc8b1))
* tighten chrome-to-legend gap and y-axis title clearance (#77) ([8d81359](https://github.com/tryopendata/openchart/commit/8d81359))
* align table footer source text and brand watermark on one line ([b5ffbba](https://github.com/tryopendata/openchart/commit/b5ffbba))
* preserve explicit chrome color overrides through dark-mode adaptation ([f555c85](https://github.com/tryopendata/openchart/commit/f555c85))
* use perceptual luminance threshold for bar label color ([e6f750d](https://github.com/tryopendata/openchart/commit/e6f750d))
* inject percentage axis format when stack is normalize ([b16f076](https://github.com/tryopendata/openchart/commit/b16f076))
* replace legend chip+bar swatches with bare mark-appropriate shapes ([e517c6c](https://github.com/tryopendata/openchart/commit/e517c6c))


### Refactoring

* prod-ready cleanup for measure-then-freeze layout (#84) ([83dc7b4](https://github.com/tryopendata/openchart/commit/83dc7b4))

## [7.2.4](https://github.com/tryopendata/openchart/compare/core-v7.2.3...core-v7.2.4) (2026-06-30)


### Features

* theme-driven metric font sizes and refline fontSize/fontWeight overrides (#82) ([3b6b46f](https://github.com/tryopendata/openchart/commit/3b6b46f))
* axis title offset, extendToEdges, hanging baseline, legend alignment (#81) ([5b9f7d2](https://github.com/tryopendata/openchart/commit/5b9f7d2))
* area chart mark.point support and point scale paddingOuter alias (#80) ([f66e160](https://github.com/tryopendata/openchart/commit/f66e160))
* theme typography controls, axis label suffix, and vivid palette (#79) ([71f3981](https://github.com/tryopendata/openchart/commit/71f3981))


### Bug Fixes

* horizontal bars overrun y-axis labels when x-domain excludes zero (#83) ([65dc8b1](https://github.com/tryopendata/openchart/commit/65dc8b1))
* tighten chrome-to-legend gap and y-axis title clearance (#77) ([8d81359](https://github.com/tryopendata/openchart/commit/8d81359))
* align table footer source text and brand watermark on one line ([b5ffbba](https://github.com/tryopendata/openchart/commit/b5ffbba))
* preserve explicit chrome color overrides through dark-mode adaptation ([f555c85](https://github.com/tryopendata/openchart/commit/f555c85))
* use perceptual luminance threshold for bar label color ([e6f750d](https://github.com/tryopendata/openchart/commit/e6f750d))
* inject percentage axis format when stack is normalize ([b16f076](https://github.com/tryopendata/openchart/commit/b16f076))
* replace legend chip+bar swatches with bare mark-appropriate shapes ([e517c6c](https://github.com/tryopendata/openchart/commit/e517c6c))
* show all x-axis labels on grouped bar charts by resolving rotation before thinning ([31ea820](https://github.com/tryopendata/openchart/commit/31ea820))

## [7.2.3](https://github.com/tryopendata/openchart/compare/core-v7.2.2...core-v7.2.3) (2026-06-26)


### Features

* theme-driven metric font sizes and refline fontSize/fontWeight overrides (#82) ([3b6b46f](https://github.com/tryopendata/openchart/commit/3b6b46f))

## [7.2.2](https://github.com/tryopendata/openchart/compare/core-v7.2.1...core-v7.2.2) (2026-06-26)


### Features

* axis title offset, extendToEdges, hanging baseline, legend alignment (#81) ([5b9f7d2](https://github.com/tryopendata/openchart/commit/5b9f7d2))

## [7.2.1](https://github.com/tryopendata/openchart/compare/core-v7.2.0...core-v7.2.1) (2026-06-25)


### Features

* area chart mark.point support and point scale paddingOuter alias (#80) ([f66e160](https://github.com/tryopendata/openchart/commit/f66e160))

## [7.2.0](https://github.com/tryopendata/openchart/compare/core-v7.1.4...core-v7.2.0) (2026-06-22)


### Features

* theme typography controls, axis label suffix, and vivid palette (#79) ([71f3981](https://github.com/tryopendata/openchart/commit/71f3981))


### Bug Fixes

* tighten chrome-to-legend gap and y-axis title clearance (#77) ([8d81359](https://github.com/tryopendata/openchart/commit/8d81359))
* align table footer source text and brand watermark on one line ([b5ffbba](https://github.com/tryopendata/openchart/commit/b5ffbba))
* preserve explicit chrome color overrides through dark-mode adaptation ([f555c85](https://github.com/tryopendata/openchart/commit/f555c85))
* use perceptual luminance threshold for bar label color ([e6f750d](https://github.com/tryopendata/openchart/commit/e6f750d))
* inject percentage axis format when stack is normalize ([b16f076](https://github.com/tryopendata/openchart/commit/b16f076))
* replace legend chip+bar swatches with bare mark-appropriate shapes ([e517c6c](https://github.com/tryopendata/openchart/commit/e517c6c))
* show all x-axis labels on grouped bar charts by resolving rotation before thinning ([31ea820](https://github.com/tryopendata/openchart/commit/31ea820))
* align brand watermark top-edge with source text using hanging baseline (#75) ([fa0186b](https://github.com/tryopendata/openchart/commit/fa0186b))
* restore bottom margin padding, fixing bottom legend viewport overflow ([97c837e](https://github.com/tryopendata/openchart/commit/97c837e))
* endpoint marker sits at line terminus, visual regression baselines updated ([0d6fdf1](https://github.com/tryopendata/openchart/commit/0d6fdf1))
* address code review findings ([ca27cd6](https://github.com/tryopendata/openchart/commit/ca27cd6))
* footer dead space, transparent background (breaking), area gradients, font smoothing ([cf5f8b8](https://github.com/tryopendata/openchart/commit/cf5f8b8))
* column labels z-order, y-axis title overlap, and x-axis tick density ([e4d0139](https://github.com/tryopendata/openchart/commit/e4d0139))
* grouped bars as default, white labels on dark bars ([ea4949f](https://github.com/tryopendata/openchart/commit/ea4949f))

## [7.1.4](https://github.com/tryopendata/openchart/compare/core-v7.1.3...core-v7.1.4) (2026-06-03)


### Bug Fixes

* tighten chrome-to-legend gap and y-axis title clearance (#77) ([8d81359](https://github.com/tryopendata/openchart/commit/8d81359))
* align table footer source text and brand watermark on one line ([b5ffbba](https://github.com/tryopendata/openchart/commit/b5ffbba))
* preserve explicit chrome color overrides through dark-mode adaptation ([f555c85](https://github.com/tryopendata/openchart/commit/f555c85))
* use perceptual luminance threshold for bar label color ([e6f750d](https://github.com/tryopendata/openchart/commit/e6f750d))
* inject percentage axis format when stack is normalize ([b16f076](https://github.com/tryopendata/openchart/commit/b16f076))
* replace legend chip+bar swatches with bare mark-appropriate shapes ([e517c6c](https://github.com/tryopendata/openchart/commit/e517c6c))
* show all x-axis labels on grouped bar charts by resolving rotation before thinning ([31ea820](https://github.com/tryopendata/openchart/commit/31ea820))
* align brand watermark top-edge with source text using hanging baseline (#75) ([fa0186b](https://github.com/tryopendata/openchart/commit/fa0186b))
* restore bottom margin padding, fixing bottom legend viewport overflow ([97c837e](https://github.com/tryopendata/openchart/commit/97c837e))
* endpoint marker sits at line terminus, visual regression baselines updated ([0d6fdf1](https://github.com/tryopendata/openchart/commit/0d6fdf1))
* address code review findings ([ca27cd6](https://github.com/tryopendata/openchart/commit/ca27cd6))
* footer dead space, transparent background (breaking), area gradients, font smoothing ([cf5f8b8](https://github.com/tryopendata/openchart/commit/cf5f8b8))
* column labels z-order, y-axis title overlap, and x-axis tick density ([e4d0139](https://github.com/tryopendata/openchart/commit/e4d0139))
* grouped bars as default, white labels on dark bars ([ea4949f](https://github.com/tryopendata/openchart/commit/ea4949f))

## [7.1.3](https://github.com/tryopendata/openchart/compare/core-v7.1.2...core-v7.1.3) (2026-05-18)


### Bug Fixes

* replace legend chip+bar swatches with bare mark-appropriate shapes ([e517c6c](https://github.com/tryopendata/openchart/commit/e517c6c))
* show all x-axis labels on grouped bar charts by resolving rotation before thinning ([31ea820](https://github.com/tryopendata/openchart/commit/31ea820))
* align brand watermark top-edge with source text using hanging baseline (#75) ([fa0186b](https://github.com/tryopendata/openchart/commit/fa0186b))
* restore bottom margin padding, fixing bottom legend viewport overflow ([97c837e](https://github.com/tryopendata/openchart/commit/97c837e))
* endpoint marker sits at line terminus, visual regression baselines updated ([0d6fdf1](https://github.com/tryopendata/openchart/commit/0d6fdf1))
* address code review findings ([ca27cd6](https://github.com/tryopendata/openchart/commit/ca27cd6))
* footer dead space, transparent background (breaking), area gradients, font smoothing ([cf5f8b8](https://github.com/tryopendata/openchart/commit/cf5f8b8))
* column labels z-order, y-axis title overlap, and x-axis tick density ([e4d0139](https://github.com/tryopendata/openchart/commit/e4d0139))
* grouped bars as default, white labels on dark bars ([ea4949f](https://github.com/tryopendata/openchart/commit/ea4949f))
* correct legend area width, sparkline dot padding, and barlist auto-height ([ee3c35f](https://github.com/tryopendata/openchart/commit/ee3c35f))
* propagate endpointLabels on LayerSpec, dedupe area+line tooltip ([c8588ef](https://github.com/tryopendata/openchart/commit/c8588ef))
* transparent background, top-only corner rounding, thinner strokes ([b6bce4c](https://github.com/tryopendata/openchart/commit/b6bce4c))


### Refactoring

* extract interaction and layer modules from mega-files ([af471c6](https://github.com/tryopendata/openchart/commit/af471c6))

## [7.1.2](https://github.com/tryopendata/openchart/compare/core-v7.1.1...core-v7.1.2) (2026-05-12)


### Bug Fixes

* align brand watermark top-edge with source text using hanging baseline (#75) ([fa0186b](https://github.com/tryopendata/openchart/commit/fa0186b))

## [7.1.1](https://github.com/tryopendata/openchart/compare/core-v7.1.0...core-v7.1.1) (2026-05-11)


### Features

* trend-aware visual defaults and endpoint dot polish ([2f0e8ee](https://github.com/tryopendata/openchart/commit/2f0e8ee))
* generic ChartSpec<TData> with discriminated mark/encoding types ([404f588](https://github.com/tryopendata/openchart/commit/404f588))


### Bug Fixes

* restore bottom margin padding, fixing bottom legend viewport overflow ([97c837e](https://github.com/tryopendata/openchart/commit/97c837e))
* endpoint marker sits at line terminus, visual regression baselines updated ([0d6fdf1](https://github.com/tryopendata/openchart/commit/0d6fdf1))
* address code review findings ([ca27cd6](https://github.com/tryopendata/openchart/commit/ca27cd6))
* footer dead space, transparent background (breaking), area gradients, font smoothing ([cf5f8b8](https://github.com/tryopendata/openchart/commit/cf5f8b8))
* column labels z-order, y-axis title overlap, and x-axis tick density ([e4d0139](https://github.com/tryopendata/openchart/commit/e4d0139))
* grouped bars as default, white labels on dark bars ([ea4949f](https://github.com/tryopendata/openchart/commit/ea4949f))
* correct legend area width, sparkline dot padding, and barlist auto-height ([ee3c35f](https://github.com/tryopendata/openchart/commit/ee3c35f))
* propagate endpointLabels on LayerSpec, dedupe area+line tooltip ([c8588ef](https://github.com/tryopendata/openchart/commit/c8588ef))
* transparent background, top-only corner rounding, thinner strokes ([b6bce4c](https://github.com/tryopendata/openchart/commit/b6bce4c))
* address code-review must-fix items ([bd26e2e](https://github.com/tryopendata/openchart/commit/bd26e2e))
* address code review findings from generic ChartSpec PR ([50eb80c](https://github.com/tryopendata/openchart/commit/50eb80c))


### Refactoring

* extract interaction and layer modules from mega-files ([af471c6](https://github.com/tryopendata/openchart/commit/af471c6))

## [7.1.0](https://github.com/tryopendata/openchart/compare/core-v7.0.4...core-v7.1.0) (2026-05-11)


### Bug Fixes

* endpoint marker sits at line terminus, visual regression baselines updated ([0d6fdf1](https://github.com/tryopendata/openchart/commit/0d6fdf1))
* address code review findings ([ca27cd6](https://github.com/tryopendata/openchart/commit/ca27cd6))
* footer dead space, transparent background (breaking), area gradients, font smoothing ([cf5f8b8](https://github.com/tryopendata/openchart/commit/cf5f8b8))
* column labels z-order, y-axis title overlap, and x-axis tick density ([e4d0139](https://github.com/tryopendata/openchart/commit/e4d0139))

## [7.0.4](https://github.com/tryopendata/openchart/compare/core-v7.0.3...core-v7.0.4) (2026-05-11)


### Features

* trend-aware visual defaults and endpoint dot polish ([2f0e8ee](https://github.com/tryopendata/openchart/commit/2f0e8ee))
* generic ChartSpec<TData> with discriminated mark/encoding types ([404f588](https://github.com/tryopendata/openchart/commit/404f588))
* match traditional legend with chip+bar swatch ([43f755e](https://github.com/tryopendata/openchart/commit/43f755e))
* redesign swatch as rounded chip with colored bar ([2125455](https://github.com/tryopendata/openchart/commit/2125455))


### Bug Fixes

* grouped bars as default, white labels on dark bars ([ea4949f](https://github.com/tryopendata/openchart/commit/ea4949f))
* correct legend area width, sparkline dot padding, and barlist auto-height ([ee3c35f](https://github.com/tryopendata/openchart/commit/ee3c35f))
* propagate endpointLabels on LayerSpec, dedupe area+line tooltip ([c8588ef](https://github.com/tryopendata/openchart/commit/c8588ef))
* transparent background, top-only corner rounding, thinner strokes ([b6bce4c](https://github.com/tryopendata/openchart/commit/b6bce4c))
* address code-review must-fix items ([bd26e2e](https://github.com/tryopendata/openchart/commit/bd26e2e))
* rebalance scale, lock colors, suppress drift ([649d78a](https://github.com/tryopendata/openchart/commit/649d78a))
* address code review findings from generic ChartSpec PR ([50eb80c](https://github.com/tryopendata/openchart/commit/50eb80c))
* cap each pass in the sweep so tail clamp propagates ([1fc2ce0](https://github.com/tryopendata/openchart/commit/1fc2ce0))


### Refactoring

* extract interaction and layer modules from mega-files ([af471c6](https://github.com/tryopendata/openchart/commit/af471c6))
* apply review + devil's-advocate fixes ([4b0e506](https://github.com/tryopendata/openchart/commit/4b0e506))

## [7.0.3](https://github.com/tryopendata/openchart/compare/core-v7.0.2...core-v7.0.3) (2026-05-08)


### Features

* trend-aware visual defaults and endpoint dot polish ([2f0e8ee](https://github.com/tryopendata/openchart/commit/2f0e8ee))
* generic ChartSpec<TData> with discriminated mark/encoding types ([404f588](https://github.com/tryopendata/openchart/commit/404f588))
* match traditional legend with chip+bar swatch ([43f755e](https://github.com/tryopendata/openchart/commit/43f755e))
* redesign swatch as rounded chip with colored bar ([2125455](https://github.com/tryopendata/openchart/commit/2125455))


### Bug Fixes

* correct legend area width, sparkline dot padding, and barlist auto-height ([ee3c35f](https://github.com/tryopendata/openchart/commit/ee3c35f))
* propagate endpointLabels on LayerSpec, dedupe area+line tooltip ([c8588ef](https://github.com/tryopendata/openchart/commit/c8588ef))
* transparent background, top-only corner rounding, thinner strokes ([b6bce4c](https://github.com/tryopendata/openchart/commit/b6bce4c))
* address code-review must-fix items ([bd26e2e](https://github.com/tryopendata/openchart/commit/bd26e2e))
* rebalance scale, lock colors, suppress drift ([649d78a](https://github.com/tryopendata/openchart/commit/649d78a))
* address code review findings from generic ChartSpec PR ([50eb80c](https://github.com/tryopendata/openchart/commit/50eb80c))
* cap each pass in the sweep so tail clamp propagates ([1fc2ce0](https://github.com/tryopendata/openchart/commit/1fc2ce0))
* align marker with line endpoint, drop leader by default ([664288d](https://github.com/tryopendata/openchart/commit/664288d))
* enable crosshair on line/area charts with point marks ([0b0afe4](https://github.com/tryopendata/openchart/commit/0b0afe4))


### Refactoring

* extract interaction and layer modules from mega-files ([af471c6](https://github.com/tryopendata/openchart/commit/af471c6))
* apply review + devil's-advocate fixes ([4b0e506](https://github.com/tryopendata/openchart/commit/4b0e506))

## [7.0.2](https://github.com/tryopendata/openchart/compare/core-v7.0.1...core-v7.0.2) (2026-05-07)


### Features

* trend-aware visual defaults and endpoint dot polish ([2f0e8ee](https://github.com/tryopendata/openchart/commit/2f0e8ee))
* generic ChartSpec<TData> with discriminated mark/encoding types ([404f588](https://github.com/tryopendata/openchart/commit/404f588))
* match traditional legend with chip+bar swatch ([43f755e](https://github.com/tryopendata/openchart/commit/43f755e))
* redesign swatch as rounded chip with colored bar ([2125455](https://github.com/tryopendata/openchart/commit/2125455))


### Bug Fixes

* correct legend area width, sparkline dot padding, and barlist auto-height ([ee3c35f](https://github.com/tryopendata/openchart/commit/ee3c35f))
* propagate endpointLabels on LayerSpec, dedupe area+line tooltip ([c8588ef](https://github.com/tryopendata/openchart/commit/c8588ef))
* transparent background, top-only corner rounding, thinner strokes ([b6bce4c](https://github.com/tryopendata/openchart/commit/b6bce4c))
* address code-review must-fix items ([bd26e2e](https://github.com/tryopendata/openchart/commit/bd26e2e))
* rebalance scale, lock colors, suppress drift ([649d78a](https://github.com/tryopendata/openchart/commit/649d78a))
* address code review findings from generic ChartSpec PR ([50eb80c](https://github.com/tryopendata/openchart/commit/50eb80c))
* cap each pass in the sweep so tail clamp propagates ([1fc2ce0](https://github.com/tryopendata/openchart/commit/1fc2ce0))
* align marker with line endpoint, drop leader by default ([664288d](https://github.com/tryopendata/openchart/commit/664288d))
* enable crosshair on line/area charts with point marks ([0b0afe4](https://github.com/tryopendata/openchart/commit/0b0afe4))
* track lines instead of uniform stacking ([62c3195](https://github.com/tryopendata/openchart/commit/62c3195))


### Refactoring

* extract interaction and layer modules from mega-files ([af471c6](https://github.com/tryopendata/openchart/commit/af471c6))
* apply review + devil's-advocate fixes ([4b0e506](https://github.com/tryopendata/openchart/commit/4b0e506))

## [7.0.1](https://github.com/tryopendata/openchart/compare/core-v7.0.0...core-v7.0.1) (2026-05-07)


### Features

* trend-aware visual defaults and endpoint dot polish ([2f0e8ee](https://github.com/tryopendata/openchart/commit/2f0e8ee))
* generic ChartSpec<TData> with discriminated mark/encoding types ([404f588](https://github.com/tryopendata/openchart/commit/404f588))
* match traditional legend with chip+bar swatch ([43f755e](https://github.com/tryopendata/openchart/commit/43f755e))
* redesign swatch as rounded chip with colored bar ([2125455](https://github.com/tryopendata/openchart/commit/2125455))
* editorial chrome + metric bar + dark-mode palette pinning ([77c9fa9](https://github.com/tryopendata/openchart/commit/77c9fa9))
* render endpoint labels, annotation dots/subtitles, refreshed swatch ([1cec902](https://github.com/tryopendata/openchart/commit/1cec902))
* endpoint labels + legend suppression truth table ([daf52a6](https://github.com/tryopendata/openchart/commit/daf52a6))
* add dot + subtitle fields to TextAnnotation ([6ccf70f](https://github.com/tryopendata/openchart/commit/6ccf70f))
* multi-series area defaults to overlap; gradient fills everywhere ([4f31e23](https://github.com/tryopendata/openchart/commit/4f31e23))


### Bug Fixes

* propagate endpointLabels on LayerSpec, dedupe area+line tooltip ([c8588ef](https://github.com/tryopendata/openchart/commit/c8588ef))
* transparent background, top-only corner rounding, thinner strokes ([b6bce4c](https://github.com/tryopendata/openchart/commit/b6bce4c))
* address code-review must-fix items ([bd26e2e](https://github.com/tryopendata/openchart/commit/bd26e2e))
* rebalance scale, lock colors, suppress drift ([649d78a](https://github.com/tryopendata/openchart/commit/649d78a))
* address code review findings from generic ChartSpec PR ([50eb80c](https://github.com/tryopendata/openchart/commit/50eb80c))
* cap each pass in the sweep so tail clamp propagates ([1fc2ce0](https://github.com/tryopendata/openchart/commit/1fc2ce0))
* align marker with line endpoint, drop leader by default ([664288d](https://github.com/tryopendata/openchart/commit/664288d))
* enable crosshair on line/area charts with point marks ([0b0afe4](https://github.com/tryopendata/openchart/commit/0b0afe4))
* track lines instead of uniform stacking ([62c3195](https://github.com/tryopendata/openchart/commit/62c3195))
* push bottom chrome below bottom legend ([414a0c7](https://github.com/tryopendata/openchart/commit/414a0c7))
* three defects found in visual QA of area redesign ([85ae03e](https://github.com/tryopendata/openchart/commit/85ae03e))


### Refactoring

* extract interaction and layer modules from mega-files ([af471c6](https://github.com/tryopendata/openchart/commit/af471c6))
* apply review + devil's-advocate fixes ([4b0e506](https://github.com/tryopendata/openchart/commit/4b0e506))

## [7.0.0](https://github.com/tryopendata/openchart/compare/core-v6.28.6...core-v7.0.0) (2026-05-06)


### Features

* trend-aware visual defaults and endpoint dot polish ([2f0e8ee](https://github.com/tryopendata/openchart/commit/2f0e8ee))
* generic ChartSpec<TData> with discriminated mark/encoding types ([404f588](https://github.com/tryopendata/openchart/commit/404f588))
* match traditional legend with chip+bar swatch ([43f755e](https://github.com/tryopendata/openchart/commit/43f755e))
* redesign swatch as rounded chip with colored bar ([2125455](https://github.com/tryopendata/openchart/commit/2125455))
* editorial chrome + metric bar + dark-mode palette pinning ([77c9fa9](https://github.com/tryopendata/openchart/commit/77c9fa9))
* render endpoint labels, annotation dots/subtitles, refreshed swatch ([1cec902](https://github.com/tryopendata/openchart/commit/1cec902))
* endpoint labels + legend suppression truth table ([daf52a6](https://github.com/tryopendata/openchart/commit/daf52a6))
* add dot + subtitle fields to TextAnnotation ([6ccf70f](https://github.com/tryopendata/openchart/commit/6ccf70f))
* multi-series area defaults to overlap; gradient fills everywhere ([4f31e23](https://github.com/tryopendata/openchart/commit/4f31e23))


### Bug Fixes

* transparent background, top-only corner rounding, thinner strokes ([b6bce4c](https://github.com/tryopendata/openchart/commit/b6bce4c))
* address code-review must-fix items ([bd26e2e](https://github.com/tryopendata/openchart/commit/bd26e2e))
* rebalance scale, lock colors, suppress drift ([649d78a](https://github.com/tryopendata/openchart/commit/649d78a))
* address code review findings from generic ChartSpec PR ([50eb80c](https://github.com/tryopendata/openchart/commit/50eb80c))
* cap each pass in the sweep so tail clamp propagates ([1fc2ce0](https://github.com/tryopendata/openchart/commit/1fc2ce0))
* align marker with line endpoint, drop leader by default ([664288d](https://github.com/tryopendata/openchart/commit/664288d))
* enable crosshair on line/area charts with point marks ([0b0afe4](https://github.com/tryopendata/openchart/commit/0b0afe4))
* track lines instead of uniform stacking ([62c3195](https://github.com/tryopendata/openchart/commit/62c3195))
* push bottom chrome below bottom legend ([414a0c7](https://github.com/tryopendata/openchart/commit/414a0c7))
* three defects found in visual QA of area redesign ([85ae03e](https://github.com/tryopendata/openchart/commit/85ae03e))


### BREAKING CHANGES

* **area**: Multi-series area charts now default to `overlap` mode instead of `stacked`. Existing area charts with multiple series will render as overlapping translucent fills with gradient shading. To restore the previous behavior, set `mark: { type: 'area', stack: true }` explicitly.

### Refactoring

* extract interaction and layer modules from mega-files ([af471c6](https://github.com/tryopendata/openchart/commit/af471c6))
* apply review + devil's-advocate fixes ([4b0e506](https://github.com/tryopendata/openchart/commit/4b0e506))

## [6.28.6](https://github.com/tryopendata/openchart/compare/core-v6.28.5...core-v6.28.6) (2026-05-05)


### Features

* add BarList chart type and engine/mark improvements ([2fc0d23](https://github.com/tryopendata/openchart/commit/2fc0d23))
* add display: 'sparkline' mode for inline mini-charts ([455c4cd](https://github.com/tryopendata/openchart/commit/455c4cd))


### Bug Fixes

* skip dark mode adaptation for custom palette arrays ([9edc166](https://github.com/tryopendata/openchart/commit/9edc166))
* remove incorrect dark mode stop reversal ([87cf0c5](https://github.com/tryopendata/openchart/commit/87cf0c5))
* update tilemap test expectations for tight content height ([4f20a3a](https://github.com/tryopendata/openchart/commit/4f20a3a))
* preserve heatmap luminance ordering in dark mode ([93cbfa9](https://github.com/tryopendata/openchart/commit/93cbfa9))
* honor markDef.strokeWidth in line compute ([a82f48e](https://github.com/tryopendata/openchart/commit/a82f48e))
* log scale tick filtering, range annotation extent on point scales ([d6e98ee](https://github.com/tryopendata/openchart/commit/d6e98ee))

## [6.28.5](https://github.com/tryopendata/openchart/compare/core-v6.28.4...core-v6.28.5) (2026-05-05)


### Features

* add BarList chart type and engine/mark improvements ([2fc0d23](https://github.com/tryopendata/openchart/commit/2fc0d23))
* add display: 'sparkline' mode for inline mini-charts ([455c4cd](https://github.com/tryopendata/openchart/commit/455c4cd))
* polish animations, fix grid layout, and backfill CHANGELOG ([0a728b4](https://github.com/tryopendata/openchart/commit/0a728b4))
* add window transform, relative-time filter, crosshair, and compound axis labels ([4056362](https://github.com/tryopendata/openchart/commit/4056362))


### Bug Fixes

* remove incorrect dark mode stop reversal ([87cf0c5](https://github.com/tryopendata/openchart/commit/87cf0c5))
* update tilemap test expectations for tight content height ([4f20a3a](https://github.com/tryopendata/openchart/commit/4f20a3a))
* preserve heatmap luminance ordering in dark mode ([93cbfa9](https://github.com/tryopendata/openchart/commit/93cbfa9))
* honor markDef.strokeWidth in line compute ([a82f48e](https://github.com/tryopendata/openchart/commit/a82f48e))
* log scale tick filtering, range annotation extent on point scales ([d6e98ee](https://github.com/tryopendata/openchart/commit/d6e98ee))

## [6.28.4](https://github.com/tryopendata/openchart/compare/core-v6.28.3...core-v6.28.4) (2026-05-05)


### Features

* add BarList chart type and engine/mark improvements ([2fc0d23](https://github.com/tryopendata/openchart/commit/2fc0d23))
* add display: 'sparkline' mode for inline mini-charts ([455c4cd](https://github.com/tryopendata/openchart/commit/455c4cd))
* polish animations, fix grid layout, and backfill CHANGELOG ([0a728b4](https://github.com/tryopendata/openchart/commit/0a728b4))
* add window transform, relative-time filter, crosshair, and compound axis labels ([4056362](https://github.com/tryopendata/openchart/commit/4056362))
* add US state tile grid map visualization ([1157043](https://github.com/tryopendata/openchart/commit/1157043))


### Bug Fixes

* update tilemap test expectations for tight content height ([4f20a3a](https://github.com/tryopendata/openchart/commit/4f20a3a))
* preserve heatmap luminance ordering in dark mode ([93cbfa9](https://github.com/tryopendata/openchart/commit/93cbfa9))
* honor markDef.strokeWidth in line compute ([a82f48e](https://github.com/tryopendata/openchart/commit/a82f48e))
* log scale tick filtering, range annotation extent on point scales ([d6e98ee](https://github.com/tryopendata/openchart/commit/d6e98ee))
* address code review findings ([1359887](https://github.com/tryopendata/openchart/commit/1359887))

## [6.28.3](https://github.com/tryopendata/openchart/compare/core-v6.28.2...core-v6.28.3) (2026-05-05)


### Features

* add BarList chart type and engine/mark improvements ([2fc0d23](https://github.com/tryopendata/openchart/commit/2fc0d23))
* add display: 'sparkline' mode for inline mini-charts ([455c4cd](https://github.com/tryopendata/openchart/commit/455c4cd))
* polish animations, fix grid layout, and backfill CHANGELOG ([0a728b4](https://github.com/tryopendata/openchart/commit/0a728b4))
* add window transform, relative-time filter, crosshair, and compound axis labels ([4056362](https://github.com/tryopendata/openchart/commit/4056362))
* add US state tile grid map visualization ([1157043](https://github.com/tryopendata/openchart/commit/1157043))
* add boolean shorthand for labels spec ([8eb0a87](https://github.com/tryopendata/openchart/commit/8eb0a87))


### Bug Fixes

* preserve heatmap luminance ordering in dark mode ([93cbfa9](https://github.com/tryopendata/openchart/commit/93cbfa9))
* honor markDef.strokeWidth in line compute ([a82f48e](https://github.com/tryopendata/openchart/commit/a82f48e))
* log scale tick filtering, range annotation extent on point scales ([d6e98ee](https://github.com/tryopendata/openchart/commit/d6e98ee))
* address code review findings ([1359887](https://github.com/tryopendata/openchart/commit/1359887))

## [6.28.2](https://github.com/tryopendata/openchart/compare/core-v6.28.1...core-v6.28.2) (2026-05-02)


### Features

* add BarList chart type and engine/mark improvements ([2fc0d23](https://github.com/tryopendata/openchart/commit/2fc0d23))
* add display: 'sparkline' mode for inline mini-charts ([455c4cd](https://github.com/tryopendata/openchart/commit/455c4cd))
* polish animations, fix grid layout, and backfill CHANGELOG ([0a728b4](https://github.com/tryopendata/openchart/commit/0a728b4))
* add window transform, relative-time filter, crosshair, and compound axis labels ([4056362](https://github.com/tryopendata/openchart/commit/4056362))
* add US state tile grid map visualization ([1157043](https://github.com/tryopendata/openchart/commit/1157043))
* add boolean shorthand for labels spec ([8eb0a87](https://github.com/tryopendata/openchart/commit/8eb0a87))


### Bug Fixes

* honor markDef.strokeWidth in line compute ([a82f48e](https://github.com/tryopendata/openchart/commit/a82f48e))
* log scale tick filtering, range annotation extent on point scales ([d6e98ee](https://github.com/tryopendata/openchart/commit/d6e98ee))
* address code review findings ([1359887](https://github.com/tryopendata/openchart/commit/1359887))
* restore all y-axis labels on horizontal bar charts and improve x-axis band label thinning ([66c2be3](https://github.com/tryopendata/openchart/commit/66c2be3))

## [6.28.1](https://github.com/tryopendata/openchart/compare/core-v6.28.0...core-v6.28.1) (2026-05-02)


### Features

* add BarList chart type and engine/mark improvements ([2fc0d23](https://github.com/tryopendata/openchart/commit/2fc0d23))
* add display: 'sparkline' mode for inline mini-charts ([455c4cd](https://github.com/tryopendata/openchart/commit/455c4cd))
* polish animations, fix grid layout, and backfill CHANGELOG ([0a728b4](https://github.com/tryopendata/openchart/commit/0a728b4))
* add window transform, relative-time filter, crosshair, and compound axis labels ([4056362](https://github.com/tryopendata/openchart/commit/4056362))
* add US state tile grid map visualization ([1157043](https://github.com/tryopendata/openchart/commit/1157043))
* add boolean shorthand for labels spec ([8eb0a87](https://github.com/tryopendata/openchart/commit/8eb0a87))


### Bug Fixes

* honor markDef.strokeWidth in line compute ([a82f48e](https://github.com/tryopendata/openchart/commit/a82f48e))
* log scale tick filtering, range annotation extent on point scales ([d6e98ee](https://github.com/tryopendata/openchart/commit/d6e98ee))
* address code review findings ([1359887](https://github.com/tryopendata/openchart/commit/1359887))
* restore all y-axis labels on horizontal bar charts and improve x-axis band label thinning ([66c2be3](https://github.com/tryopendata/openchart/commit/66c2be3))

## [6.28.0](https://github.com/tryopendata/openchart/compare/core-v6.27.2...core-v6.28.0) (2026-05-02)


### Features

* add BarList chart type and engine/mark improvements ([2fc0d23](https://github.com/tryopendata/openchart/commit/2fc0d23))
* add display: 'sparkline' mode for inline mini-charts ([455c4cd](https://github.com/tryopendata/openchart/commit/455c4cd))
* polish animations, fix grid layout, and backfill CHANGELOG ([0a728b4](https://github.com/tryopendata/openchart/commit/0a728b4))
* add window transform, relative-time filter, crosshair, and compound axis labels ([4056362](https://github.com/tryopendata/openchart/commit/4056362))
* add US state tile grid map visualization ([1157043](https://github.com/tryopendata/openchart/commit/1157043))
* add boolean shorthand for labels spec ([8eb0a87](https://github.com/tryopendata/openchart/commit/8eb0a87))
* add zIndex to ChartSpec for controlling layer render order ([1febd38](https://github.com/tryopendata/openchart/commit/1febd38))


### Bug Fixes

* honor markDef.strokeWidth in line compute ([a82f48e](https://github.com/tryopendata/openchart/commit/a82f48e))
* log scale tick filtering, range annotation extent on point scales ([d6e98ee](https://github.com/tryopendata/openchart/commit/d6e98ee))
* address code review findings ([1359887](https://github.com/tryopendata/openchart/commit/1359887))
* restore all y-axis labels on horizontal bar charts and improve x-axis band label thinning ([66c2be3](https://github.com/tryopendata/openchart/commit/66c2be3))

## [6.27.2](https://github.com/tryopendata/openchart/compare/core-v6.27.1...core-v6.27.2) (2026-05-01)


### Features

* add display: 'sparkline' mode for inline mini-charts ([455c4cd](https://github.com/tryopendata/openchart/commit/455c4cd))
* polish animations, fix grid layout, and backfill CHANGELOG ([0a728b4](https://github.com/tryopendata/openchart/commit/0a728b4))
* add window transform, relative-time filter, crosshair, and compound axis labels ([4056362](https://github.com/tryopendata/openchart/commit/4056362))
* add US state tile grid map visualization ([1157043](https://github.com/tryopendata/openchart/commit/1157043))
* add boolean shorthand for labels spec ([8eb0a87](https://github.com/tryopendata/openchart/commit/8eb0a87))
* add zIndex to ChartSpec for controlling layer render order ([1febd38](https://github.com/tryopendata/openchart/commit/1febd38))
* centralize responsive layout metrics and fix mobile chart alignment ([265bf95](https://github.com/tryopendata/openchart/commit/265bf95))
* dual-axis combo charts with independent y-scales ([70cf379](https://github.com/tryopendata/openchart/commit/70cf379))


### Bug Fixes

* log scale tick filtering, range annotation extent on point scales ([d6e98ee](https://github.com/tryopendata/openchart/commit/d6e98ee))
* address code review findings ([1359887](https://github.com/tryopendata/openchart/commit/1359887))
* restore all y-axis labels on horizontal bar charts and improve x-axis band label thinning ([66c2be3](https://github.com/tryopendata/openchart/commit/66c2be3))

## [6.27.1](https://github.com/tryopendata/openchart/compare/core-v6.27.0...core-v6.27.1) (2026-05-01)


### Features

* add display: 'sparkline' mode for inline mini-charts ([455c4cd](https://github.com/tryopendata/openchart/commit/455c4cd))
* polish animations, fix grid layout, and backfill CHANGELOG ([0a728b4](https://github.com/tryopendata/openchart/commit/0a728b4))
* add window transform, relative-time filter, crosshair, and compound axis labels ([4056362](https://github.com/tryopendata/openchart/commit/4056362))
* add US state tile grid map visualization ([1157043](https://github.com/tryopendata/openchart/commit/1157043))
* add boolean shorthand for labels spec ([8eb0a87](https://github.com/tryopendata/openchart/commit/8eb0a87))
* add zIndex to ChartSpec for controlling layer render order ([1febd38](https://github.com/tryopendata/openchart/commit/1febd38))
* centralize responsive layout metrics and fix mobile chart alignment ([265bf95](https://github.com/tryopendata/openchart/commit/265bf95))
* dual-axis combo charts with independent y-scales ([70cf379](https://github.com/tryopendata/openchart/commit/70cf379))


### Bug Fixes

* log scale tick filtering, range annotation extent on point scales ([d6e98ee](https://github.com/tryopendata/openchart/commit/d6e98ee))
* address code review findings ([1359887](https://github.com/tryopendata/openchart/commit/1359887))
* restore all y-axis labels on horizontal bar charts and improve x-axis band label thinning ([66c2be3](https://github.com/tryopendata/openchart/commit/66c2be3))

## [6.27.0](https://github.com/tryopendata/openchart/compare/core-v6.26.0...core-v6.27.0) (2026-04-29)


### Features

* add display: 'sparkline' mode for inline mini-charts ([455c4cd](https://github.com/tryopendata/openchart/commit/455c4cd))
* polish animations, fix grid layout, and backfill CHANGELOG ([0a728b4](https://github.com/tryopendata/openchart/commit/0a728b4))
* add window transform, relative-time filter, crosshair, and compound axis labels ([4056362](https://github.com/tryopendata/openchart/commit/4056362))
* add US state tile grid map visualization ([1157043](https://github.com/tryopendata/openchart/commit/1157043))
* add boolean shorthand for labels spec ([8eb0a87](https://github.com/tryopendata/openchart/commit/8eb0a87))
* add zIndex to ChartSpec for controlling layer render order ([1febd38](https://github.com/tryopendata/openchart/commit/1febd38))
* centralize responsive layout metrics and fix mobile chart alignment ([265bf95](https://github.com/tryopendata/openchart/commit/265bf95))
* dual-axis combo charts with independent y-scales ([70cf379](https://github.com/tryopendata/openchart/commit/70cf379))
* add halo prop to text annotations ([8269c3c](https://github.com/tryopendata/openchart/commit/8269c3c))
* area y2 bands, annotation responsiveness, bar label improvements ([e31736b](https://github.com/tryopendata/openchart/commit/e31736b))


### Bug Fixes

* address code review findings ([1359887](https://github.com/tryopendata/openchart/commit/1359887))
* restore all y-axis labels on horizontal bar charts and improve x-axis band label thinning ([66c2be3](https://github.com/tryopendata/openchart/commit/66c2be3))

## [6.26.0](https://github.com/tryopendata/openchart/compare/core-v6.25.4...core-v6.26.0) (2026-04-29)


### Features

* polish animations, fix grid layout, and backfill CHANGELOG ([0a728b4](https://github.com/tryopendata/openchart/commit/0a728b4))
* add window transform, relative-time filter, crosshair, and compound axis labels ([4056362](https://github.com/tryopendata/openchart/commit/4056362))
* add US state tile grid map visualization ([1157043](https://github.com/tryopendata/openchart/commit/1157043))
* add boolean shorthand for labels spec ([8eb0a87](https://github.com/tryopendata/openchart/commit/8eb0a87))
* add zIndex to ChartSpec for controlling layer render order ([1febd38](https://github.com/tryopendata/openchart/commit/1febd38))
* centralize responsive layout metrics and fix mobile chart alignment ([265bf95](https://github.com/tryopendata/openchart/commit/265bf95))
* dual-axis combo charts with independent y-scales ([70cf379](https://github.com/tryopendata/openchart/commit/70cf379))
* add halo prop to text annotations ([8269c3c](https://github.com/tryopendata/openchart/commit/8269c3c))
* area y2 bands, annotation responsiveness, bar label improvements ([e31736b](https://github.com/tryopendata/openchart/commit/e31736b))
* responsive layout improvements for narrow viewports ([666792b](https://github.com/tryopendata/openchart/commit/666792b))


### Bug Fixes

* address code review findings ([1359887](https://github.com/tryopendata/openchart/commit/1359887))
* restore all y-axis labels on horizontal bar charts and improve x-axis band label thinning ([66c2be3](https://github.com/tryopendata/openchart/commit/66c2be3))

## [6.25.4](https://github.com/tryopendata/openchart/compare/core-v6.25.3...core-v6.25.4) (2026-04-24)


### Features

* add boolean shorthand for labels spec ([8eb0a87](https://github.com/tryopendata/openchart/commit/8eb0a87))
* add zIndex to ChartSpec for controlling layer render order ([1febd38](https://github.com/tryopendata/openchart/commit/1febd38))
* centralize responsive layout metrics and fix mobile chart alignment ([265bf95](https://github.com/tryopendata/openchart/commit/265bf95))
* dual-axis combo charts with independent y-scales ([70cf379](https://github.com/tryopendata/openchart/commit/70cf379))
* add halo prop to text annotations ([8269c3c](https://github.com/tryopendata/openchart/commit/8269c3c))
* area y2 bands, annotation responsiveness, bar label improvements ([e31736b](https://github.com/tryopendata/openchart/commit/e31736b))
* responsive layout improvements for narrow viewports ([666792b](https://github.com/tryopendata/openchart/commit/666792b))


### Bug Fixes

* restore all y-axis labels on horizontal bar charts and improve x-axis band label thinning ([66c2be3](https://github.com/tryopendata/openchart/commit/66c2be3))
* thread measureText through sankey pipeline for accurate text wrapping ([9fa3624](https://github.com/tryopendata/openchart/commit/9fa3624))
* declare builtin.ts as side-effectful to prevent tree-shaking ([848ce1d](https://github.com/tryopendata/openchart/commit/848ce1d))

## [6.25.3](https://github.com/tryopendata/openchart/compare/core-v6.25.2...core-v6.25.3) (2026-04-24)


### Features

* add zIndex to ChartSpec for controlling layer render order ([1febd38](https://github.com/tryopendata/openchart/commit/1febd38))
* centralize responsive layout metrics and fix mobile chart alignment ([265bf95](https://github.com/tryopendata/openchart/commit/265bf95))
* dual-axis combo charts with independent y-scales ([70cf379](https://github.com/tryopendata/openchart/commit/70cf379))
* add halo prop to text annotations ([8269c3c](https://github.com/tryopendata/openchart/commit/8269c3c))
* area y2 bands, annotation responsiveness, bar label improvements ([e31736b](https://github.com/tryopendata/openchart/commit/e31736b))
* responsive layout improvements for narrow viewports ([666792b](https://github.com/tryopendata/openchart/commit/666792b))


### Bug Fixes

* restore all y-axis labels on horizontal bar charts and improve x-axis band label thinning ([66c2be3](https://github.com/tryopendata/openchart/commit/66c2be3))
* thread measureText through sankey pipeline for accurate text wrapping ([9fa3624](https://github.com/tryopendata/openchart/commit/9fa3624))
* declare builtin.ts as side-effectful to prevent tree-shaking ([848ce1d](https://github.com/tryopendata/openchart/commit/848ce1d))
* strip temporal axes from snapshot to fix macOS/Linux divergence ([8610b2e](https://github.com/tryopendata/openchart/commit/8610b2e))

## [6.25.2](https://github.com/tryopendata/openchart/compare/core-v6.25.1...core-v6.25.2) (2026-04-23)


### Features

* add zIndex to ChartSpec for controlling layer render order ([1febd38](https://github.com/tryopendata/openchart/commit/1febd38))
* centralize responsive layout metrics and fix mobile chart alignment ([265bf95](https://github.com/tryopendata/openchart/commit/265bf95))
* dual-axis combo charts with independent y-scales ([70cf379](https://github.com/tryopendata/openchart/commit/70cf379))
* add halo prop to text annotations ([8269c3c](https://github.com/tryopendata/openchart/commit/8269c3c))
* area y2 bands, annotation responsiveness, bar label improvements ([e31736b](https://github.com/tryopendata/openchart/commit/e31736b))
* responsive layout improvements for narrow viewports ([666792b](https://github.com/tryopendata/openchart/commit/666792b))


### Bug Fixes

* thread measureText through sankey pipeline for accurate text wrapping ([9fa3624](https://github.com/tryopendata/openchart/commit/9fa3624))
* declare builtin.ts as side-effectful to prevent tree-shaking ([848ce1d](https://github.com/tryopendata/openchart/commit/848ce1d))
* strip temporal axes from snapshot to fix macOS/Linux divergence ([8610b2e](https://github.com/tryopendata/openchart/commit/8610b2e))
* make compile-snapshot test platform-independent ([5497bfa](https://github.com/tryopendata/openchart/commit/5497bfa))

## [6.25.1](https://github.com/tryopendata/openchart/compare/core-v6.25.0...core-v6.25.1) (2026-04-23)


### Features

* centralize responsive layout metrics and fix mobile chart alignment ([265bf95](https://github.com/tryopendata/openchart/commit/265bf95))
* dual-axis combo charts with independent y-scales ([70cf379](https://github.com/tryopendata/openchart/commit/70cf379))
* add halo prop to text annotations ([8269c3c](https://github.com/tryopendata/openchart/commit/8269c3c))
* area y2 bands, annotation responsiveness, bar label improvements ([e31736b](https://github.com/tryopendata/openchart/commit/e31736b))
* responsive layout improvements for narrow viewports ([666792b](https://github.com/tryopendata/openchart/commit/666792b))


### Bug Fixes

* thread measureText through sankey pipeline for accurate text wrapping ([9fa3624](https://github.com/tryopendata/openchart/commit/9fa3624))
* declare builtin.ts as side-effectful to prevent tree-shaking ([848ce1d](https://github.com/tryopendata/openchart/commit/848ce1d))
* strip temporal axes from snapshot to fix macOS/Linux divergence ([8610b2e](https://github.com/tryopendata/openchart/commit/8610b2e))
* make compile-snapshot test platform-independent ([5497bfa](https://github.com/tryopendata/openchart/commit/5497bfa))
* fix continuous axis tick collapse using step-down re-request ([d47bdac](https://github.com/tryopendata/openchart/commit/d47bdac))


### BREAKING CHANGES

* **area**: Multi-series area charts now default to `overlap` mode instead of `stacked`. Existing area charts with multiple series will render as overlapping translucent fills with gradient shading. To restore the previous behavior, set `mark: { type: 'area', stack: true }` explicitly.

### Refactoring

* address code review must-fix items for v7-cohesion-pt2 ([20d8a46](https://github.com/tryopendata/openchart/commit/20d8a46))
* split axes.ts into ticks and thinning modules ([965ef89](https://github.com/tryopendata/openchart/commit/965ef89))
* extract renderMarks into renderers/marks.ts ([a4dc5de](https://github.com/tryopendata/openchart/commit/a4dc5de))
* extract renderAxes into renderers/axes.ts ([93ceb2b](https://github.com/tryopendata/openchart/commit/93ceb2b))
* extract renderAnnotations into renderers/annotations.ts ([6e4c2db](https://github.com/tryopendata/openchart/commit/6e4c2db))
* extract renderLegend into renderers/legend.ts ([c60be4c](https://github.com/tryopendata/openchart/commit/c60be4c))
* extract renderChrome into renderers/chrome.ts ([b81ee09](https://github.com/tryopendata/openchart/commit/b81ee09))
* extract renderBrand into renderers/brand.ts ([3b59d20](https://github.com/tryopendata/openchart/commit/3b59d20))
* extract svg-dom helpers from svg-renderer ([ab63110](https://github.com/tryopendata/openchart/commit/ab63110))
* extract pure helpers from compile.ts into compile/ subfolder ([ae62c7f](https://github.com/tryopendata/openchart/commit/ae62c7f))
* extract density filter from bar/column/dot/pie labels ([60f9a04](https://github.com/tryopendata/openchart/commit/60f9a04))

## [6.25.0](https://github.com/tryopendata/openchart/compare/core-v6.24.2...core-v6.25.0) (2026-04-22)


### Features

* dual-axis combo charts with independent y-scales ([70cf379](https://github.com/tryopendata/openchart/commit/70cf379))
* add halo prop to text annotations ([8269c3c](https://github.com/tryopendata/openchart/commit/8269c3c))
* area y2 bands, annotation responsiveness, bar label improvements ([e31736b](https://github.com/tryopendata/openchart/commit/e31736b))
* responsive layout improvements for narrow viewports ([666792b](https://github.com/tryopendata/openchart/commit/666792b))


### Bug Fixes

* thread measureText through sankey pipeline for accurate text wrapping ([9fa3624](https://github.com/tryopendata/openchart/commit/9fa3624))
* declare builtin.ts as side-effectful to prevent tree-shaking ([848ce1d](https://github.com/tryopendata/openchart/commit/848ce1d))
* strip temporal axes from snapshot to fix macOS/Linux divergence ([8610b2e](https://github.com/tryopendata/openchart/commit/8610b2e))
* make compile-snapshot test platform-independent ([5497bfa](https://github.com/tryopendata/openchart/commit/5497bfa))
* fix continuous axis tick collapse using step-down re-request ([d47bdac](https://github.com/tryopendata/openchart/commit/d47bdac))


### BREAKING CHANGES

* **area**: Multi-series area charts now default to `overlap` mode instead of `stacked`. Existing area charts with multiple series will render as overlapping translucent fills with gradient shading. To restore the previous behavior, set `mark: { type: 'area', stack: true }` explicitly.

### Refactoring

* address code review must-fix items for v7-cohesion-pt2 ([20d8a46](https://github.com/tryopendata/openchart/commit/20d8a46))
* split axes.ts into ticks and thinning modules ([965ef89](https://github.com/tryopendata/openchart/commit/965ef89))
* extract renderMarks into renderers/marks.ts ([a4dc5de](https://github.com/tryopendata/openchart/commit/a4dc5de))
* extract renderAxes into renderers/axes.ts ([93ceb2b](https://github.com/tryopendata/openchart/commit/93ceb2b))
* extract renderAnnotations into renderers/annotations.ts ([6e4c2db](https://github.com/tryopendata/openchart/commit/6e4c2db))
* extract renderLegend into renderers/legend.ts ([c60be4c](https://github.com/tryopendata/openchart/commit/c60be4c))
* extract renderChrome into renderers/chrome.ts ([b81ee09](https://github.com/tryopendata/openchart/commit/b81ee09))
* extract renderBrand into renderers/brand.ts ([3b59d20](https://github.com/tryopendata/openchart/commit/3b59d20))
* extract svg-dom helpers from svg-renderer ([ab63110](https://github.com/tryopendata/openchart/commit/ab63110))
* extract pure helpers from compile.ts into compile/ subfolder ([ae62c7f](https://github.com/tryopendata/openchart/commit/ae62c7f))
* extract density filter from bar/column/dot/pie labels ([60f9a04](https://github.com/tryopendata/openchart/commit/60f9a04))
* address code review cleanups from v7-cohesion review ([1096bd8](https://github.com/tryopendata/openchart/commit/1096bd8))
* unify gradient and clip-path ID generation via nextSvgId ([f029171](https://github.com/tryopendata/openchart/commit/f029171))
* remove vestigial 100ms resize delay, align chart and sankey mount timing ([303175a](https://github.com/tryopendata/openchart/commit/303175a))
* extract measureLegendWrap helper for legend and sankey ([ec8cf11](https://github.com/tryopendata/openchart/commit/ec8cf11))
* extract wrapText helper from vanilla renderers ([bb0c870](https://github.com/tryopendata/openchart/commit/bb0c870))
* extract formatLabelValue shared helper for bar/column/dot ([8e908cb](https://github.com/tryopendata/openchart/commit/8e908cb))

## [6.24.2](https://github.com/tryopendata/openchart/compare/core-v6.24.1...core-v6.24.2) (2026-04-22)


### Features

* add halo prop to text annotations ([8269c3c](https://github.com/tryopendata/openchart/commit/8269c3c))
* area y2 bands, annotation responsiveness, bar label improvements ([e31736b](https://github.com/tryopendata/openchart/commit/e31736b))
* responsive layout improvements for narrow viewports ([666792b](https://github.com/tryopendata/openchart/commit/666792b))


### Bug Fixes

* thread measureText through sankey pipeline for accurate text wrapping ([9fa3624](https://github.com/tryopendata/openchart/commit/9fa3624))
* declare builtin.ts as side-effectful to prevent tree-shaking ([848ce1d](https://github.com/tryopendata/openchart/commit/848ce1d))
* strip temporal axes from snapshot to fix macOS/Linux divergence ([8610b2e](https://github.com/tryopendata/openchart/commit/8610b2e))
* make compile-snapshot test platform-independent ([5497bfa](https://github.com/tryopendata/openchart/commit/5497bfa))
* fix continuous axis tick collapse using step-down re-request ([d47bdac](https://github.com/tryopendata/openchart/commit/d47bdac))
* use vertical overlap detection for y-axis tick thinning ([a953932](https://github.com/tryopendata/openchart/commit/a953932))


### BREAKING CHANGES

* **area**: Multi-series area charts now default to `overlap` mode instead of `stacked`. Existing area charts with multiple series will render as overlapping translucent fills with gradient shading. To restore the previous behavior, set `mark: { type: 'area', stack: true }` explicitly.

### Refactoring

* address code review must-fix items for v7-cohesion-pt2 ([20d8a46](https://github.com/tryopendata/openchart/commit/20d8a46))
* split axes.ts into ticks and thinning modules ([965ef89](https://github.com/tryopendata/openchart/commit/965ef89))
* extract renderMarks into renderers/marks.ts ([a4dc5de](https://github.com/tryopendata/openchart/commit/a4dc5de))
* extract renderAxes into renderers/axes.ts ([93ceb2b](https://github.com/tryopendata/openchart/commit/93ceb2b))
* extract renderAnnotations into renderers/annotations.ts ([6e4c2db](https://github.com/tryopendata/openchart/commit/6e4c2db))
* extract renderLegend into renderers/legend.ts ([c60be4c](https://github.com/tryopendata/openchart/commit/c60be4c))
* extract renderChrome into renderers/chrome.ts ([b81ee09](https://github.com/tryopendata/openchart/commit/b81ee09))
* extract renderBrand into renderers/brand.ts ([3b59d20](https://github.com/tryopendata/openchart/commit/3b59d20))
* extract svg-dom helpers from svg-renderer ([ab63110](https://github.com/tryopendata/openchart/commit/ab63110))
* extract pure helpers from compile.ts into compile/ subfolder ([ae62c7f](https://github.com/tryopendata/openchart/commit/ae62c7f))
* extract density filter from bar/column/dot/pie labels ([60f9a04](https://github.com/tryopendata/openchart/commit/60f9a04))
* address code review cleanups from v7-cohesion review ([1096bd8](https://github.com/tryopendata/openchart/commit/1096bd8))
* unify gradient and clip-path ID generation via nextSvgId ([f029171](https://github.com/tryopendata/openchart/commit/f029171))
* remove vestigial 100ms resize delay, align chart and sankey mount timing ([303175a](https://github.com/tryopendata/openchart/commit/303175a))
* extract measureLegendWrap helper for legend and sankey ([ec8cf11](https://github.com/tryopendata/openchart/commit/ec8cf11))
* extract wrapText helper from vanilla renderers ([bb0c870](https://github.com/tryopendata/openchart/commit/bb0c870))
* extract formatLabelValue shared helper for bar/column/dot ([8e908cb](https://github.com/tryopendata/openchart/commit/8e908cb))

## [6.24.1](https://github.com/tryopendata/openchart/compare/core-v6.24.0...core-v6.24.1) (2026-04-22)


### Features

* area y2 bands, annotation responsiveness, bar label improvements ([e31736b](https://github.com/tryopendata/openchart/commit/e31736b))
* responsive layout improvements for narrow viewports ([666792b](https://github.com/tryopendata/openchart/commit/666792b))


### Bug Fixes

* thread measureText through sankey pipeline for accurate text wrapping ([9fa3624](https://github.com/tryopendata/openchart/commit/9fa3624))
* declare builtin.ts as side-effectful to prevent tree-shaking ([848ce1d](https://github.com/tryopendata/openchart/commit/848ce1d))
* strip temporal axes from snapshot to fix macOS/Linux divergence ([8610b2e](https://github.com/tryopendata/openchart/commit/8610b2e))
* make compile-snapshot test platform-independent ([5497bfa](https://github.com/tryopendata/openchart/commit/5497bfa))
* fix continuous axis tick collapse using step-down re-request ([d47bdac](https://github.com/tryopendata/openchart/commit/d47bdac))
* use vertical overlap detection for y-axis tick thinning ([a953932](https://github.com/tryopendata/openchart/commit/a953932))
* add 5px safety buffer to chrome maxWidth to prevent title overflow on mobile ([6143e73](https://github.com/tryopendata/openchart/commit/6143e73))


### BREAKING CHANGES

* **area**: Multi-series area charts now default to `overlap` mode instead of `stacked`. Existing area charts with multiple series will render as overlapping translucent fills with gradient shading. To restore the previous behavior, set `mark: { type: 'area', stack: true }` explicitly.

### Refactoring

* address code review must-fix items for v7-cohesion-pt2 ([20d8a46](https://github.com/tryopendata/openchart/commit/20d8a46))
* split axes.ts into ticks and thinning modules ([965ef89](https://github.com/tryopendata/openchart/commit/965ef89))
* extract renderMarks into renderers/marks.ts ([a4dc5de](https://github.com/tryopendata/openchart/commit/a4dc5de))
* extract renderAxes into renderers/axes.ts ([93ceb2b](https://github.com/tryopendata/openchart/commit/93ceb2b))
* extract renderAnnotations into renderers/annotations.ts ([6e4c2db](https://github.com/tryopendata/openchart/commit/6e4c2db))
* extract renderLegend into renderers/legend.ts ([c60be4c](https://github.com/tryopendata/openchart/commit/c60be4c))
* extract renderChrome into renderers/chrome.ts ([b81ee09](https://github.com/tryopendata/openchart/commit/b81ee09))
* extract renderBrand into renderers/brand.ts ([3b59d20](https://github.com/tryopendata/openchart/commit/3b59d20))
* extract svg-dom helpers from svg-renderer ([ab63110](https://github.com/tryopendata/openchart/commit/ab63110))
* extract pure helpers from compile.ts into compile/ subfolder ([ae62c7f](https://github.com/tryopendata/openchart/commit/ae62c7f))
* extract density filter from bar/column/dot/pie labels ([60f9a04](https://github.com/tryopendata/openchart/commit/60f9a04))
* address code review cleanups from v7-cohesion review ([1096bd8](https://github.com/tryopendata/openchart/commit/1096bd8))
* unify gradient and clip-path ID generation via nextSvgId ([f029171](https://github.com/tryopendata/openchart/commit/f029171))
* remove vestigial 100ms resize delay, align chart and sankey mount timing ([303175a](https://github.com/tryopendata/openchart/commit/303175a))
* extract measureLegendWrap helper for legend and sankey ([ec8cf11](https://github.com/tryopendata/openchart/commit/ec8cf11))
* extract wrapText helper from vanilla renderers ([bb0c870](https://github.com/tryopendata/openchart/commit/bb0c870))
* extract formatLabelValue shared helper for bar/column/dot ([8e908cb](https://github.com/tryopendata/openchart/commit/8e908cb))

## [6.24.0](https://github.com/tryopendata/openchart/compare/core-v6.23.1...core-v6.24.0) (2026-04-19)


### Features

* responsive layout improvements for narrow viewports ([666792b](https://github.com/tryopendata/openchart/commit/666792b))


### Bug Fixes

* thread measureText through sankey pipeline for accurate text wrapping ([9fa3624](https://github.com/tryopendata/openchart/commit/9fa3624))
* declare builtin.ts as side-effectful to prevent tree-shaking ([848ce1d](https://github.com/tryopendata/openchart/commit/848ce1d))
* strip temporal axes from snapshot to fix macOS/Linux divergence ([8610b2e](https://github.com/tryopendata/openchart/commit/8610b2e))
* make compile-snapshot test platform-independent ([5497bfa](https://github.com/tryopendata/openchart/commit/5497bfa))
* fix continuous axis tick collapse using step-down re-request ([d47bdac](https://github.com/tryopendata/openchart/commit/d47bdac))
* use vertical overlap detection for y-axis tick thinning ([a953932](https://github.com/tryopendata/openchart/commit/a953932))
* add 5px safety buffer to chrome maxWidth to prevent title overflow on mobile ([6143e73](https://github.com/tryopendata/openchart/commit/6143e73))
* text width ratio, brand reserve, top legend spacing, and breakpoint annotations ([e7b98f9](https://github.com/tryopendata/openchart/commit/e7b98f9))


### BREAKING CHANGES

* **area**: Multi-series area charts now default to `overlap` mode instead of `stacked`. Existing area charts with multiple series will render as overlapping translucent fills with gradient shading. To restore the previous behavior, set `mark: { type: 'area', stack: true }` explicitly.

### Refactoring

* address code review must-fix items for v7-cohesion-pt2 ([20d8a46](https://github.com/tryopendata/openchart/commit/20d8a46))
* split axes.ts into ticks and thinning modules ([965ef89](https://github.com/tryopendata/openchart/commit/965ef89))
* extract renderMarks into renderers/marks.ts ([a4dc5de](https://github.com/tryopendata/openchart/commit/a4dc5de))
* extract renderAxes into renderers/axes.ts ([93ceb2b](https://github.com/tryopendata/openchart/commit/93ceb2b))
* extract renderAnnotations into renderers/annotations.ts ([6e4c2db](https://github.com/tryopendata/openchart/commit/6e4c2db))
* extract renderLegend into renderers/legend.ts ([c60be4c](https://github.com/tryopendata/openchart/commit/c60be4c))
* extract renderChrome into renderers/chrome.ts ([b81ee09](https://github.com/tryopendata/openchart/commit/b81ee09))
* extract renderBrand into renderers/brand.ts ([3b59d20](https://github.com/tryopendata/openchart/commit/3b59d20))
* extract svg-dom helpers from svg-renderer ([ab63110](https://github.com/tryopendata/openchart/commit/ab63110))
* extract pure helpers from compile.ts into compile/ subfolder ([ae62c7f](https://github.com/tryopendata/openchart/commit/ae62c7f))
* extract density filter from bar/column/dot/pie labels ([60f9a04](https://github.com/tryopendata/openchart/commit/60f9a04))
* address code review cleanups from v7-cohesion review ([1096bd8](https://github.com/tryopendata/openchart/commit/1096bd8))
* unify gradient and clip-path ID generation via nextSvgId ([f029171](https://github.com/tryopendata/openchart/commit/f029171))
* remove vestigial 100ms resize delay, align chart and sankey mount timing ([303175a](https://github.com/tryopendata/openchart/commit/303175a))
* extract measureLegendWrap helper for legend and sankey ([ec8cf11](https://github.com/tryopendata/openchart/commit/ec8cf11))
* extract wrapText helper from vanilla renderers ([bb0c870](https://github.com/tryopendata/openchart/commit/bb0c870))
* extract formatLabelValue shared helper for bar/column/dot ([8e908cb](https://github.com/tryopendata/openchart/commit/8e908cb))

## [6.23.1](https://github.com/tryopendata/openchart/compare/core-v6.23.0...core-v6.23.1) (2026-04-14)


### Features

* add maxWidth-based text wrapping for sankey node labels ([824c446](https://github.com/tryopendata/openchart/commit/824c446))


### Bug Fixes

* declare builtin.ts as side-effectful to prevent tree-shaking ([848ce1d](https://github.com/tryopendata/openchart/commit/848ce1d))
* strip temporal axes from snapshot to fix macOS/Linux divergence ([8610b2e](https://github.com/tryopendata/openchart/commit/8610b2e))
* make compile-snapshot test platform-independent ([5497bfa](https://github.com/tryopendata/openchart/commit/5497bfa))
* fix continuous axis tick collapse using step-down re-request ([d47bdac](https://github.com/tryopendata/openchart/commit/d47bdac))
* use vertical overlap detection for y-axis tick thinning ([a953932](https://github.com/tryopendata/openchart/commit/a953932))
* add 5px safety buffer to chrome maxWidth to prevent title overflow on mobile ([6143e73](https://github.com/tryopendata/openchart/commit/6143e73))
* text width ratio, brand reserve, top legend spacing, and breakpoint annotations ([e7b98f9](https://github.com/tryopendata/openchart/commit/e7b98f9))


### BREAKING CHANGES

* **area**: Multi-series area charts now default to `overlap` mode instead of `stacked`. Existing area charts with multiple series will render as overlapping translucent fills with gradient shading. To restore the previous behavior, set `mark: { type: 'area', stack: true }` explicitly.

### Refactoring

* address code review must-fix items for v7-cohesion-pt2 ([20d8a46](https://github.com/tryopendata/openchart/commit/20d8a46))
* split axes.ts into ticks and thinning modules ([965ef89](https://github.com/tryopendata/openchart/commit/965ef89))
* extract renderMarks into renderers/marks.ts ([a4dc5de](https://github.com/tryopendata/openchart/commit/a4dc5de))
* extract renderAxes into renderers/axes.ts ([93ceb2b](https://github.com/tryopendata/openchart/commit/93ceb2b))
* extract renderAnnotations into renderers/annotations.ts ([6e4c2db](https://github.com/tryopendata/openchart/commit/6e4c2db))
* extract renderLegend into renderers/legend.ts ([c60be4c](https://github.com/tryopendata/openchart/commit/c60be4c))
* extract renderChrome into renderers/chrome.ts ([b81ee09](https://github.com/tryopendata/openchart/commit/b81ee09))
* extract renderBrand into renderers/brand.ts ([3b59d20](https://github.com/tryopendata/openchart/commit/3b59d20))
* extract svg-dom helpers from svg-renderer ([ab63110](https://github.com/tryopendata/openchart/commit/ab63110))
* extract pure helpers from compile.ts into compile/ subfolder ([ae62c7f](https://github.com/tryopendata/openchart/commit/ae62c7f))
* extract density filter from bar/column/dot/pie labels ([60f9a04](https://github.com/tryopendata/openchart/commit/60f9a04))
* address code review cleanups from v7-cohesion review ([1096bd8](https://github.com/tryopendata/openchart/commit/1096bd8))
* unify gradient and clip-path ID generation via nextSvgId ([f029171](https://github.com/tryopendata/openchart/commit/f029171))
* remove vestigial 100ms resize delay, align chart and sankey mount timing ([303175a](https://github.com/tryopendata/openchart/commit/303175a))
* extract measureLegendWrap helper for legend and sankey ([ec8cf11](https://github.com/tryopendata/openchart/commit/ec8cf11))
* extract wrapText helper from vanilla renderers ([bb0c870](https://github.com/tryopendata/openchart/commit/bb0c870))
* extract formatLabelValue shared helper for bar/column/dot ([8e908cb](https://github.com/tryopendata/openchart/commit/8e908cb))

## [6.23.0](https://github.com/tryopendata/openchart/compare/core-v6.22.0...core-v6.23.0) (2026-04-14)


### Features

* add maxWidth-based text wrapping for sankey node labels ([824c446](https://github.com/tryopendata/openchart/commit/824c446))
* add nodeSort prop for explicit sankey node ordering ([dc02127](https://github.com/tryopendata/openchart/commit/dc02127))


### Bug Fixes

* strip temporal axes from snapshot to fix macOS/Linux divergence ([8610b2e](https://github.com/tryopendata/openchart/commit/8610b2e))
* make compile-snapshot test platform-independent ([5497bfa](https://github.com/tryopendata/openchart/commit/5497bfa))
* fix continuous axis tick collapse using step-down re-request ([d47bdac](https://github.com/tryopendata/openchart/commit/d47bdac))
* use vertical overlap detection for y-axis tick thinning ([a953932](https://github.com/tryopendata/openchart/commit/a953932))
* add 5px safety buffer to chrome maxWidth to prevent title overflow on mobile ([6143e73](https://github.com/tryopendata/openchart/commit/6143e73))
* text width ratio, brand reserve, top legend spacing, and breakpoint annotations ([e7b98f9](https://github.com/tryopendata/openchart/commit/e7b98f9))


### BREAKING CHANGES

* **area**: Multi-series area charts now default to `overlap` mode instead of `stacked`. Existing area charts with multiple series will render as overlapping translucent fills with gradient shading. To restore the previous behavior, set `mark: { type: 'area', stack: true }` explicitly.

### Refactoring

* address code review must-fix items for v7-cohesion-pt2 ([20d8a46](https://github.com/tryopendata/openchart/commit/20d8a46))
* split axes.ts into ticks and thinning modules ([965ef89](https://github.com/tryopendata/openchart/commit/965ef89))
* extract renderMarks into renderers/marks.ts ([a4dc5de](https://github.com/tryopendata/openchart/commit/a4dc5de))
* extract renderAxes into renderers/axes.ts ([93ceb2b](https://github.com/tryopendata/openchart/commit/93ceb2b))
* extract renderAnnotations into renderers/annotations.ts ([6e4c2db](https://github.com/tryopendata/openchart/commit/6e4c2db))
* extract renderLegend into renderers/legend.ts ([c60be4c](https://github.com/tryopendata/openchart/commit/c60be4c))
* extract renderChrome into renderers/chrome.ts ([b81ee09](https://github.com/tryopendata/openchart/commit/b81ee09))
* extract renderBrand into renderers/brand.ts ([3b59d20](https://github.com/tryopendata/openchart/commit/3b59d20))
* extract svg-dom helpers from svg-renderer ([ab63110](https://github.com/tryopendata/openchart/commit/ab63110))
* extract pure helpers from compile.ts into compile/ subfolder ([ae62c7f](https://github.com/tryopendata/openchart/commit/ae62c7f))
* extract density filter from bar/column/dot/pie labels ([60f9a04](https://github.com/tryopendata/openchart/commit/60f9a04))
* address code review cleanups from v7-cohesion review ([1096bd8](https://github.com/tryopendata/openchart/commit/1096bd8))
* unify gradient and clip-path ID generation via nextSvgId ([f029171](https://github.com/tryopendata/openchart/commit/f029171))
* remove vestigial 100ms resize delay, align chart and sankey mount timing ([303175a](https://github.com/tryopendata/openchart/commit/303175a))
* extract measureLegendWrap helper for legend and sankey ([ec8cf11](https://github.com/tryopendata/openchart/commit/ec8cf11))
* extract wrapText helper from vanilla renderers ([bb0c870](https://github.com/tryopendata/openchart/commit/bb0c870))
* extract formatLabelValue shared helper for bar/column/dot ([8e908cb](https://github.com/tryopendata/openchart/commit/8e908cb))

## [6.22.0](https://github.com/tryopendata/openchart/compare/core-v6.21.0...core-v6.22.0) (2026-04-14)


### Features

* add maxWidth-based text wrapping for sankey node labels ([824c446](https://github.com/tryopendata/openchart/commit/824c446))
* add nodeSort prop for explicit sankey node ordering ([dc02127](https://github.com/tryopendata/openchart/commit/dc02127))
* selective categoryColors, legend auto-suppression, tick defaults, and docs ([64595bf](https://github.com/tryopendata/openchart/commit/64595bf))


### Bug Fixes

* strip temporal axes from snapshot to fix macOS/Linux divergence ([8610b2e](https://github.com/tryopendata/openchart/commit/8610b2e))
* make compile-snapshot test platform-independent ([5497bfa](https://github.com/tryopendata/openchart/commit/5497bfa))
* fix continuous axis tick collapse using step-down re-request ([d47bdac](https://github.com/tryopendata/openchart/commit/d47bdac))
* use vertical overlap detection for y-axis tick thinning ([a953932](https://github.com/tryopendata/openchart/commit/a953932))
* add 5px safety buffer to chrome maxWidth to prevent title overflow on mobile ([6143e73](https://github.com/tryopendata/openchart/commit/6143e73))
* text width ratio, brand reserve, top legend spacing, and breakpoint annotations ([e7b98f9](https://github.com/tryopendata/openchart/commit/e7b98f9))


### BREAKING CHANGES

* **area**: Multi-series area charts now default to `overlap` mode instead of `stacked`. Existing area charts with multiple series will render as overlapping translucent fills with gradient shading. To restore the previous behavior, set `mark: { type: 'area', stack: true }` explicitly.

### Refactoring

* address code review must-fix items for v7-cohesion-pt2 ([20d8a46](https://github.com/tryopendata/openchart/commit/20d8a46))
* split axes.ts into ticks and thinning modules ([965ef89](https://github.com/tryopendata/openchart/commit/965ef89))
* extract renderMarks into renderers/marks.ts ([a4dc5de](https://github.com/tryopendata/openchart/commit/a4dc5de))
* extract renderAxes into renderers/axes.ts ([93ceb2b](https://github.com/tryopendata/openchart/commit/93ceb2b))
* extract renderAnnotations into renderers/annotations.ts ([6e4c2db](https://github.com/tryopendata/openchart/commit/6e4c2db))
* extract renderLegend into renderers/legend.ts ([c60be4c](https://github.com/tryopendata/openchart/commit/c60be4c))
* extract renderChrome into renderers/chrome.ts ([b81ee09](https://github.com/tryopendata/openchart/commit/b81ee09))
* extract renderBrand into renderers/brand.ts ([3b59d20](https://github.com/tryopendata/openchart/commit/3b59d20))
* extract svg-dom helpers from svg-renderer ([ab63110](https://github.com/tryopendata/openchart/commit/ab63110))
* extract pure helpers from compile.ts into compile/ subfolder ([ae62c7f](https://github.com/tryopendata/openchart/commit/ae62c7f))
* extract density filter from bar/column/dot/pie labels ([60f9a04](https://github.com/tryopendata/openchart/commit/60f9a04))
* address code review cleanups from v7-cohesion review ([1096bd8](https://github.com/tryopendata/openchart/commit/1096bd8))
* unify gradient and clip-path ID generation via nextSvgId ([f029171](https://github.com/tryopendata/openchart/commit/f029171))
* remove vestigial 100ms resize delay, align chart and sankey mount timing ([303175a](https://github.com/tryopendata/openchart/commit/303175a))
* extract measureLegendWrap helper for legend and sankey ([ec8cf11](https://github.com/tryopendata/openchart/commit/ec8cf11))
* extract wrapText helper from vanilla renderers ([bb0c870](https://github.com/tryopendata/openchart/commit/bb0c870))
* extract formatLabelValue shared helper for bar/column/dot ([8e908cb](https://github.com/tryopendata/openchart/commit/8e908cb))

## [6.21.0](https://github.com/tryopendata/openchart/compare/core-v6.22.0...core-v6.21.0) (2026-04-14)


### Features

* add maxWidth-based text wrapping for sankey node labels ([824c446](https://github.com/tryopendata/openchart/commit/824c446))
* add nodeSort prop for explicit sankey node ordering ([dc02127](https://github.com/tryopendata/openchart/commit/dc02127))
* selective categoryColors, legend auto-suppression, tick defaults, and docs ([64595bf](https://github.com/tryopendata/openchart/commit/64595bf))


### Bug Fixes

* strip temporal axes from snapshot to fix macOS/Linux divergence ([8610b2e](https://github.com/tryopendata/openchart/commit/8610b2e))
* make compile-snapshot test platform-independent ([5497bfa](https://github.com/tryopendata/openchart/commit/5497bfa))
* fix continuous axis tick collapse using step-down re-request ([d47bdac](https://github.com/tryopendata/openchart/commit/d47bdac))
* use vertical overlap detection for y-axis tick thinning ([a953932](https://github.com/tryopendata/openchart/commit/a953932))
* add 5px safety buffer to chrome maxWidth to prevent title overflow on mobile ([6143e73](https://github.com/tryopendata/openchart/commit/6143e73))
* text width ratio, brand reserve, top legend spacing, and breakpoint annotations ([e7b98f9](https://github.com/tryopendata/openchart/commit/e7b98f9))


### BREAKING CHANGES

* **area**: Multi-series area charts now default to `overlap` mode instead of `stacked`. Existing area charts with multiple series will render as overlapping translucent fills with gradient shading. To restore the previous behavior, set `mark: { type: 'area', stack: true }` explicitly.

### Refactoring

* address code review must-fix items for v7-cohesion-pt2 ([20d8a46](https://github.com/tryopendata/openchart/commit/20d8a46))
* split axes.ts into ticks and thinning modules ([965ef89](https://github.com/tryopendata/openchart/commit/965ef89))
* extract renderMarks into renderers/marks.ts ([a4dc5de](https://github.com/tryopendata/openchart/commit/a4dc5de))
* extract renderAxes into renderers/axes.ts ([93ceb2b](https://github.com/tryopendata/openchart/commit/93ceb2b))
* extract renderAnnotations into renderers/annotations.ts ([6e4c2db](https://github.com/tryopendata/openchart/commit/6e4c2db))
* extract renderLegend into renderers/legend.ts ([c60be4c](https://github.com/tryopendata/openchart/commit/c60be4c))
* extract renderChrome into renderers/chrome.ts ([b81ee09](https://github.com/tryopendata/openchart/commit/b81ee09))
* extract renderBrand into renderers/brand.ts ([3b59d20](https://github.com/tryopendata/openchart/commit/3b59d20))
* extract svg-dom helpers from svg-renderer ([ab63110](https://github.com/tryopendata/openchart/commit/ab63110))
* extract pure helpers from compile.ts into compile/ subfolder ([ae62c7f](https://github.com/tryopendata/openchart/commit/ae62c7f))
* extract density filter from bar/column/dot/pie labels ([60f9a04](https://github.com/tryopendata/openchart/commit/60f9a04))
* address code review cleanups from v7-cohesion review ([1096bd8](https://github.com/tryopendata/openchart/commit/1096bd8))
* unify gradient and clip-path ID generation via nextSvgId ([f029171](https://github.com/tryopendata/openchart/commit/f029171))
* remove vestigial 100ms resize delay, align chart and sankey mount timing ([303175a](https://github.com/tryopendata/openchart/commit/303175a))
* extract measureLegendWrap helper for legend and sankey ([ec8cf11](https://github.com/tryopendata/openchart/commit/ec8cf11))
* extract wrapText helper from vanilla renderers ([bb0c870](https://github.com/tryopendata/openchart/commit/bb0c870))
* extract formatLabelValue shared helper for bar/column/dot ([8e908cb](https://github.com/tryopendata/openchart/commit/8e908cb))

## [6.22.0](https://github.com/tryopendata/openchart/compare/core-v6.21.0...core-v6.22.0) (2026-04-14)


### Features

* add maxWidth-based text wrapping for sankey node labels ([824c446](https://github.com/tryopendata/openchart/commit/824c446))
* add nodeSort prop for explicit sankey node ordering ([dc02127](https://github.com/tryopendata/openchart/commit/dc02127))
* selective categoryColors, legend auto-suppression, tick defaults, and docs ([64595bf](https://github.com/tryopendata/openchart/commit/64595bf))


### Bug Fixes

* make compile-snapshot test platform-independent ([5497bfa](https://github.com/tryopendata/openchart/commit/5497bfa))
* fix continuous axis tick collapse using step-down re-request ([d47bdac](https://github.com/tryopendata/openchart/commit/d47bdac))
* use vertical overlap detection for y-axis tick thinning ([a953932](https://github.com/tryopendata/openchart/commit/a953932))
* add 5px safety buffer to chrome maxWidth to prevent title overflow on mobile ([6143e73](https://github.com/tryopendata/openchart/commit/6143e73))
* text width ratio, brand reserve, top legend spacing, and breakpoint annotations ([e7b98f9](https://github.com/tryopendata/openchart/commit/e7b98f9))
* explicit color ranges, loose filter equality, gradient ID collisions, and dark mode category colors ([73ef048](https://github.com/tryopendata/openchart/commit/73ef048))


### BREAKING CHANGES

* **area**: Multi-series area charts now default to `overlap` mode instead of `stacked`. Existing area charts with multiple series will render as overlapping translucent fills with gradient shading. To restore the previous behavior, set `mark: { type: 'area', stack: true }` explicitly.

### Refactoring

* address code review must-fix items for v7-cohesion-pt2 ([20d8a46](https://github.com/tryopendata/openchart/commit/20d8a46))
* split axes.ts into ticks and thinning modules ([965ef89](https://github.com/tryopendata/openchart/commit/965ef89))
* extract renderMarks into renderers/marks.ts ([a4dc5de](https://github.com/tryopendata/openchart/commit/a4dc5de))
* extract renderAxes into renderers/axes.ts ([93ceb2b](https://github.com/tryopendata/openchart/commit/93ceb2b))
* extract renderAnnotations into renderers/annotations.ts ([6e4c2db](https://github.com/tryopendata/openchart/commit/6e4c2db))
* extract renderLegend into renderers/legend.ts ([c60be4c](https://github.com/tryopendata/openchart/commit/c60be4c))
* extract renderChrome into renderers/chrome.ts ([b81ee09](https://github.com/tryopendata/openchart/commit/b81ee09))
* extract renderBrand into renderers/brand.ts ([3b59d20](https://github.com/tryopendata/openchart/commit/3b59d20))
* extract svg-dom helpers from svg-renderer ([ab63110](https://github.com/tryopendata/openchart/commit/ab63110))
* extract pure helpers from compile.ts into compile/ subfolder ([ae62c7f](https://github.com/tryopendata/openchart/commit/ae62c7f))
* extract density filter from bar/column/dot/pie labels ([60f9a04](https://github.com/tryopendata/openchart/commit/60f9a04))
* address code review cleanups from v7-cohesion review ([1096bd8](https://github.com/tryopendata/openchart/commit/1096bd8))
* unify gradient and clip-path ID generation via nextSvgId ([f029171](https://github.com/tryopendata/openchart/commit/f029171))
* remove vestigial 100ms resize delay, align chart and sankey mount timing ([303175a](https://github.com/tryopendata/openchart/commit/303175a))
* extract measureLegendWrap helper for legend and sankey ([ec8cf11](https://github.com/tryopendata/openchart/commit/ec8cf11))
* extract wrapText helper from vanilla renderers ([bb0c870](https://github.com/tryopendata/openchart/commit/bb0c870))
* extract formatLabelValue shared helper for bar/column/dot ([8e908cb](https://github.com/tryopendata/openchart/commit/8e908cb))

## [6.21.0](https://github.com/tryopendata/openchart/compare/core-v6.20.0...core-v6.21.0) (2026-04-14)


### Features

* add maxWidth-based text wrapping for sankey node labels ([824c446](https://github.com/tryopendata/openchart/commit/824c446))
* add nodeSort prop for explicit sankey node ordering ([dc02127](https://github.com/tryopendata/openchart/commit/dc02127))
* selective categoryColors, legend auto-suppression, tick defaults, and docs ([64595bf](https://github.com/tryopendata/openchart/commit/64595bf))


### Bug Fixes

* fix continuous axis tick collapse using step-down re-request ([d47bdac](https://github.com/tryopendata/openchart/commit/d47bdac))
* use vertical overlap detection for y-axis tick thinning ([a953932](https://github.com/tryopendata/openchart/commit/a953932))
* add 5px safety buffer to chrome maxWidth to prevent title overflow on mobile ([6143e73](https://github.com/tryopendata/openchart/commit/6143e73))
* text width ratio, brand reserve, top legend spacing, and breakpoint annotations ([e7b98f9](https://github.com/tryopendata/openchart/commit/e7b98f9))
* explicit color ranges, loose filter equality, gradient ID collisions, and dark mode category colors ([73ef048](https://github.com/tryopendata/openchart/commit/73ef048))
* auto-orient gradients for horizontal bars and improve validation suggestion ([14a02f9](https://github.com/tryopendata/openchart/commit/14a02f9))
* create release tags via GitHub API for verified signatures ([cee901f](https://github.com/tryopendata/openchart/commit/cee901f))


### BREAKING CHANGES

* **area**: Multi-series area charts now default to `overlap` mode instead of `stacked`. Existing area charts with multiple series will render as overlapping translucent fills with gradient shading. To restore the previous behavior, set `mark: { type: 'area', stack: true }` explicitly.

### Refactoring

* address code review must-fix items for v7-cohesion-pt2 ([20d8a46](https://github.com/tryopendata/openchart/commit/20d8a46))
* split axes.ts into ticks and thinning modules ([965ef89](https://github.com/tryopendata/openchart/commit/965ef89))
* extract renderMarks into renderers/marks.ts ([a4dc5de](https://github.com/tryopendata/openchart/commit/a4dc5de))
* extract renderAxes into renderers/axes.ts ([93ceb2b](https://github.com/tryopendata/openchart/commit/93ceb2b))
* extract renderAnnotations into renderers/annotations.ts ([6e4c2db](https://github.com/tryopendata/openchart/commit/6e4c2db))
* extract renderLegend into renderers/legend.ts ([c60be4c](https://github.com/tryopendata/openchart/commit/c60be4c))
* extract renderChrome into renderers/chrome.ts ([b81ee09](https://github.com/tryopendata/openchart/commit/b81ee09))
* extract renderBrand into renderers/brand.ts ([3b59d20](https://github.com/tryopendata/openchart/commit/3b59d20))
* extract svg-dom helpers from svg-renderer ([ab63110](https://github.com/tryopendata/openchart/commit/ab63110))
* extract pure helpers from compile.ts into compile/ subfolder ([ae62c7f](https://github.com/tryopendata/openchart/commit/ae62c7f))
* extract density filter from bar/column/dot/pie labels ([60f9a04](https://github.com/tryopendata/openchart/commit/60f9a04))
* address code review cleanups from v7-cohesion review ([1096bd8](https://github.com/tryopendata/openchart/commit/1096bd8))
* unify gradient and clip-path ID generation via nextSvgId ([f029171](https://github.com/tryopendata/openchart/commit/f029171))
* remove vestigial 100ms resize delay, align chart and sankey mount timing ([303175a](https://github.com/tryopendata/openchart/commit/303175a))
* extract measureLegendWrap helper for legend and sankey ([ec8cf11](https://github.com/tryopendata/openchart/commit/ec8cf11))
* extract wrapText helper from vanilla renderers ([bb0c870](https://github.com/tryopendata/openchart/commit/bb0c870))
* extract formatLabelValue shared helper for bar/column/dot ([8e908cb](https://github.com/tryopendata/openchart/commit/8e908cb))

## [6.20.0](https://github.com/tryopendata/openchart/compare/core-v6.19.3...core-v6.20.0) (2026-04-13)


### Features

* add maxWidth-based text wrapping for sankey node labels ([824c446](https://github.com/tryopendata/openchart/commit/824c446))
* add nodeSort prop for explicit sankey node ordering ([dc02127](https://github.com/tryopendata/openchart/commit/dc02127))
* selective categoryColors, legend auto-suppression, tick defaults, and docs ([64595bf](https://github.com/tryopendata/openchart/commit/64595bf))


### Bug Fixes

* use vertical overlap detection for y-axis tick thinning ([a953932](https://github.com/tryopendata/openchart/commit/a953932))
* add 5px safety buffer to chrome maxWidth to prevent title overflow on mobile ([6143e73](https://github.com/tryopendata/openchart/commit/6143e73))
* text width ratio, brand reserve, top legend spacing, and breakpoint annotations ([e7b98f9](https://github.com/tryopendata/openchart/commit/e7b98f9))
* explicit color ranges, loose filter equality, gradient ID collisions, and dark mode category colors ([73ef048](https://github.com/tryopendata/openchart/commit/73ef048))
* auto-orient gradients for horizontal bars and improve validation suggestion ([14a02f9](https://github.com/tryopendata/openchart/commit/14a02f9))
* create release tags via GitHub API for verified signatures ([cee901f](https://github.com/tryopendata/openchart/commit/cee901f))
* replace release-please with manual release script, graph viewport improvements, and annotation text halos ([0aaa073](https://github.com/tryopendata/openchart/commit/0aaa073))


### BREAKING CHANGES

* **area**: Multi-series area charts now default to `overlap` mode instead of `stacked`. Existing area charts with multiple series will render as overlapping translucent fills with gradient shading. To restore the previous behavior, set `mark: { type: 'area', stack: true }` explicitly.

### Refactoring

* address code review cleanups from v7-cohesion review ([1096bd8](https://github.com/tryopendata/openchart/commit/1096bd8))
* unify gradient and clip-path ID generation via nextSvgId ([f029171](https://github.com/tryopendata/openchart/commit/f029171))
* remove vestigial 100ms resize delay, align chart and sankey mount timing ([303175a](https://github.com/tryopendata/openchart/commit/303175a))
* extract measureLegendWrap helper for legend and sankey ([ec8cf11](https://github.com/tryopendata/openchart/commit/ec8cf11))
* extract wrapText helper from vanilla renderers ([bb0c870](https://github.com/tryopendata/openchart/commit/bb0c870))
* extract formatLabelValue shared helper for bar/column/dot ([8e908cb](https://github.com/tryopendata/openchart/commit/8e908cb))

## [6.19.3](https://github.com/tryopendata/openchart/compare/core-v6.19.2...core-v6.19.3) (2026-04-11)


### Features

* add maxWidth-based text wrapping for sankey node labels ([824c446](https://github.com/tryopendata/openchart/commit/824c446))
* add nodeSort prop for explicit sankey node ordering ([dc02127](https://github.com/tryopendata/openchart/commit/dc02127))
* selective categoryColors, legend auto-suppression, tick defaults, and docs ([64595bf](https://github.com/tryopendata/openchart/commit/64595bf))


### Bug Fixes

* use vertical overlap detection for y-axis tick thinning ([a953932](https://github.com/tryopendata/openchart/commit/a953932))
* add 5px safety buffer to chrome maxWidth to prevent title overflow on mobile ([6143e73](https://github.com/tryopendata/openchart/commit/6143e73))
* text width ratio, brand reserve, top legend spacing, and breakpoint annotations ([e7b98f9](https://github.com/tryopendata/openchart/commit/e7b98f9))
* explicit color ranges, loose filter equality, gradient ID collisions, and dark mode category colors ([73ef048](https://github.com/tryopendata/openchart/commit/73ef048))
* auto-orient gradients for horizontal bars and improve validation suggestion ([14a02f9](https://github.com/tryopendata/openchart/commit/14a02f9))
* create release tags via GitHub API for verified signatures ([cee901f](https://github.com/tryopendata/openchart/commit/cee901f))
* replace release-please with manual release script, graph viewport improvements, and annotation text halos ([0aaa073](https://github.com/tryopendata/openchart/commit/0aaa073))
* consolidate table stories, add gradient fills, and fix temporal scale defaults ([5a7dbf4](https://github.com/tryopendata/openchart/commit/5a7dbf4))
* scale domain, sort defaults, stacked area lines, and tooltip series fields ([e159233](https://github.com/tryopendata/openchart/commit/e159233))

## [6.19.2](https://github.com/tryopendata/openchart/compare/core-v6.19.1...core-v6.19.2) (2026-04-10)


### Features

* add maxWidth-based text wrapping for sankey node labels ([824c446](https://github.com/tryopendata/openchart/commit/824c446))
* add nodeSort prop for explicit sankey node ordering ([dc02127](https://github.com/tryopendata/openchart/commit/dc02127))
* selective categoryColors, legend auto-suppression, tick defaults, and docs ([64595bf](https://github.com/tryopendata/openchart/commit/64595bf))


### Bug Fixes

* add 5px safety buffer to chrome maxWidth to prevent title overflow on mobile ([6143e73](https://github.com/tryopendata/openchart/commit/6143e73))
* text width ratio, brand reserve, top legend spacing, and breakpoint annotations ([e7b98f9](https://github.com/tryopendata/openchart/commit/e7b98f9))
* explicit color ranges, loose filter equality, gradient ID collisions, and dark mode category colors ([73ef048](https://github.com/tryopendata/openchart/commit/73ef048))
* auto-orient gradients for horizontal bars and improve validation suggestion ([14a02f9](https://github.com/tryopendata/openchart/commit/14a02f9))
* create release tags via GitHub API for verified signatures ([cee901f](https://github.com/tryopendata/openchart/commit/cee901f))
* replace release-please with manual release script, graph viewport improvements, and annotation text halos ([0aaa073](https://github.com/tryopendata/openchart/commit/0aaa073))
* consolidate table stories, add gradient fills, and fix temporal scale defaults ([5a7dbf4](https://github.com/tryopendata/openchart/commit/5a7dbf4))
* scale domain, sort defaults, stacked area lines, and tooltip series fields ([e159233](https://github.com/tryopendata/openchart/commit/e159233))
* several issues found in the core engine (title calculation, formatting, etc) ([7861c0f](https://github.com/tryopendata/openchart/commit/7861c0f))

## [6.19.1](https://github.com/tryopendata/openchart/compare/core-v6.19.0...core-v6.19.1) (2026-04-10)


### Features

* add maxWidth-based text wrapping for sankey node labels ([824c446](https://github.com/tryopendata/openchart/commit/824c446))
* add nodeSort prop for explicit sankey node ordering ([dc02127](https://github.com/tryopendata/openchart/commit/dc02127))
* selective categoryColors, legend auto-suppression, tick defaults, and docs ([64595bf](https://github.com/tryopendata/openchart/commit/64595bf))


### Bug Fixes

* text width ratio, brand reserve, top legend spacing, and breakpoint annotations ([e7b98f9](https://github.com/tryopendata/openchart/commit/e7b98f9))
* explicit color ranges, loose filter equality, gradient ID collisions, and dark mode category colors ([73ef048](https://github.com/tryopendata/openchart/commit/73ef048))
* auto-orient gradients for horizontal bars and improve validation suggestion ([14a02f9](https://github.com/tryopendata/openchart/commit/14a02f9))
* create release tags via GitHub API for verified signatures ([cee901f](https://github.com/tryopendata/openchart/commit/cee901f))
* replace release-please with manual release script, graph viewport improvements, and annotation text halos ([0aaa073](https://github.com/tryopendata/openchart/commit/0aaa073))
* consolidate table stories, add gradient fills, and fix temporal scale defaults ([5a7dbf4](https://github.com/tryopendata/openchart/commit/5a7dbf4))
* scale domain, sort defaults, stacked area lines, and tooltip series fields ([e159233](https://github.com/tryopendata/openchart/commit/e159233))
* several issues found in the core engine (title calculation, formatting, etc) ([7861c0f](https://github.com/tryopendata/openchart/commit/7861c0f))
* negative value bar handling ([475b088](https://github.com/tryopendata/openchart/commit/475b088))
* add ${version} to group PR title pattern ([712affc](https://github.com/tryopendata/openchart/commit/712affc))

## [6.19.0](https://github.com/tryopendata/openchart/compare/core-v6.18.0...core-v6.19.0) (2026-04-10)


### Features

* add maxWidth-based text wrapping for sankey node labels ([824c446](https://github.com/tryopendata/openchart/commit/824c446))
* add nodeSort prop for explicit sankey node ordering ([dc02127](https://github.com/tryopendata/openchart/commit/dc02127))
* selective categoryColors, legend auto-suppression, tick defaults, and docs ([64595bf](https://github.com/tryopendata/openchart/commit/64595bf))


### Bug Fixes

* explicit color ranges, loose filter equality, gradient ID collisions, and dark mode category colors ([73ef048](https://github.com/tryopendata/openchart/commit/73ef048))
* auto-orient gradients for horizontal bars and improve validation suggestion ([14a02f9](https://github.com/tryopendata/openchart/commit/14a02f9))
* create release tags via GitHub API for verified signatures ([cee901f](https://github.com/tryopendata/openchart/commit/cee901f))
* replace release-please with manual release script, graph viewport improvements, and annotation text halos ([0aaa073](https://github.com/tryopendata/openchart/commit/0aaa073))
* consolidate table stories, add gradient fills, and fix temporal scale defaults ([5a7dbf4](https://github.com/tryopendata/openchart/commit/5a7dbf4))
* scale domain, sort defaults, stacked area lines, and tooltip series fields ([e159233](https://github.com/tryopendata/openchart/commit/e159233))
* several issues found in the core engine (title calculation, formatting, etc) ([7861c0f](https://github.com/tryopendata/openchart/commit/7861c0f))
* negative value bar handling ([475b088](https://github.com/tryopendata/openchart/commit/475b088))
* add ${version} to group PR title pattern ([712affc](https://github.com/tryopendata/openchart/commit/712affc))

## [6.18.0](https://github.com/tryopendata/openchart/compare/core-v6.17.0...core-v6.18.0) (2026-04-10)


### Features

* add nodeSort prop for explicit sankey node ordering ([dc02127](https://github.com/tryopendata/openchart/commit/dc02127))
* selective categoryColors, legend auto-suppression, tick defaults, and docs ([64595bf](https://github.com/tryopendata/openchart/commit/64595bf))
* refactor annotations and compile into focused modules ([91c6f6a](https://github.com/tryopendata/openchart/commit/91c6f6a))


### Bug Fixes

* explicit color ranges, loose filter equality, gradient ID collisions, and dark mode category colors ([73ef048](https://github.com/tryopendata/openchart/commit/73ef048))
* auto-orient gradients for horizontal bars and improve validation suggestion ([14a02f9](https://github.com/tryopendata/openchart/commit/14a02f9))
* create release tags via GitHub API for verified signatures ([cee901f](https://github.com/tryopendata/openchart/commit/cee901f))
* replace release-please with manual release script, graph viewport improvements, and annotation text halos ([0aaa073](https://github.com/tryopendata/openchart/commit/0aaa073))
* consolidate table stories, add gradient fills, and fix temporal scale defaults ([5a7dbf4](https://github.com/tryopendata/openchart/commit/5a7dbf4))
* scale domain, sort defaults, stacked area lines, and tooltip series fields ([e159233](https://github.com/tryopendata/openchart/commit/e159233))
* several issues found in the core engine (title calculation, formatting, etc) ([7861c0f](https://github.com/tryopendata/openchart/commit/7861c0f))
* negative value bar handling ([475b088](https://github.com/tryopendata/openchart/commit/475b088))
* add ${version} to group PR title pattern ([712affc](https://github.com/tryopendata/openchart/commit/712affc))

## [6.17.0](https://github.com/tryopendata/openchart/compare/core-v6.16.0...core-v6.17.0) (2026-04-10)


### Features

* selective categoryColors, legend auto-suppression, tick defaults, and docs ([64595bf](https://github.com/tryopendata/openchart/commit/64595bf))
* refactor annotations and compile into focused modules ([91c6f6a](https://github.com/tryopendata/openchart/commit/91c6f6a))
* Vega-Lite spec alignment and release readiness (#64) ([586a113](https://github.com/tryopendata/openchart/commit/586a113))


### Bug Fixes

* explicit color ranges, loose filter equality, gradient ID collisions, and dark mode category colors ([73ef048](https://github.com/tryopendata/openchart/commit/73ef048))
* auto-orient gradients for horizontal bars and improve validation suggestion ([14a02f9](https://github.com/tryopendata/openchart/commit/14a02f9))
* create release tags via GitHub API for verified signatures ([cee901f](https://github.com/tryopendata/openchart/commit/cee901f))
* replace release-please with manual release script, graph viewport improvements, and annotation text halos ([0aaa073](https://github.com/tryopendata/openchart/commit/0aaa073))
* consolidate table stories, add gradient fills, and fix temporal scale defaults ([5a7dbf4](https://github.com/tryopendata/openchart/commit/5a7dbf4))
* scale domain, sort defaults, stacked area lines, and tooltip series fields ([e159233](https://github.com/tryopendata/openchart/commit/e159233))
* several issues found in the core engine (title calculation, formatting, etc) ([7861c0f](https://github.com/tryopendata/openchart/commit/7861c0f))
* negative value bar handling ([475b088](https://github.com/tryopendata/openchart/commit/475b088))
* add ${version} to group PR title pattern ([712affc](https://github.com/tryopendata/openchart/commit/712affc))

## [6.16.0](https://github.com/tryopendata/openchart/compare/core-v6.15.1...core-v6.16.0) (2026-04-10)


### Features

* refactor annotations and compile into focused modules ([91c6f6a](https://github.com/tryopendata/openchart/commit/91c6f6a))
* Vega-Lite spec alignment and release readiness (#64) ([586a113](https://github.com/tryopendata/openchart/commit/586a113))
* add configurable watermark opt-out ([03519e1](https://github.com/tryopendata/openchart/commit/03519e1))


### Bug Fixes

* explicit color ranges, loose filter equality, gradient ID collisions, and dark mode category colors ([73ef048](https://github.com/tryopendata/openchart/commit/73ef048))
* auto-orient gradients for horizontal bars and improve validation suggestion ([14a02f9](https://github.com/tryopendata/openchart/commit/14a02f9))
* create release tags via GitHub API for verified signatures ([cee901f](https://github.com/tryopendata/openchart/commit/cee901f))
* replace release-please with manual release script, graph viewport improvements, and annotation text halos ([0aaa073](https://github.com/tryopendata/openchart/commit/0aaa073))
* consolidate table stories, add gradient fills, and fix temporal scale defaults ([5a7dbf4](https://github.com/tryopendata/openchart/commit/5a7dbf4))
* scale domain, sort defaults, stacked area lines, and tooltip series fields ([e159233](https://github.com/tryopendata/openchart/commit/e159233))
* several issues found in the core engine (title calculation, formatting, etc) ([7861c0f](https://github.com/tryopendata/openchart/commit/7861c0f))
* negative value bar handling ([475b088](https://github.com/tryopendata/openchart/commit/475b088))
* add ${version} to group PR title pattern ([712affc](https://github.com/tryopendata/openchart/commit/712affc))

## [6.15.1](https://github.com/tryopendata/openchart/compare/core-v6.15.0...core-v6.15.1) (2026-04-07)


### Bug Fixes

* auto-orient gradients for horizontal bars and improve validation suggestion ([14a02f9](https://github.com/tryopendata/openchart/commit/14a02f9))
* create release tags via GitHub API for verified signatures ([cee901f](https://github.com/tryopendata/openchart/commit/cee901f))

## [6.15.0](https://github.com/tryopendata/openchart/compare/core-v6.14.0...core-v6.15.0) (2026-04-07)


### Features

* refactor annotations and compile into focused modules ([91c6f6a](https://github.com/tryopendata/openchart/commit/91c6f6a))
* Vega-Lite spec alignment and release readiness (#64) ([586a113](https://github.com/tryopendata/openchart/commit/586a113))
* add configurable watermark opt-out ([03519e1](https://github.com/tryopendata/openchart/commit/03519e1))
* add gradient fill support for chart marks (#60) ([fee85b2](https://github.com/tryopendata/openchart/commit/fee85b2))
* add grouped/dodged bar and column charts via stack encoding ([860b499](https://github.com/tryopendata/openchart/commit/860b499))


### Bug Fixes

* replace release-please with manual release script, graph viewport improvements, and annotation text halos ([0aaa073](https://github.com/tryopendata/openchart/commit/0aaa073))
* consolidate table stories, add gradient fills, and fix temporal scale defaults ([5a7dbf4](https://github.com/tryopendata/openchart/commit/5a7dbf4))
* scale domain, sort defaults, stacked area lines, and tooltip series fields ([e159233](https://github.com/tryopendata/openchart/commit/e159233))
* several issues found in the core engine (title calculation, formatting, etc) ([7861c0f](https://github.com/tryopendata/openchart/commit/7861c0f))
* negative value bar handling ([475b088](https://github.com/tryopendata/openchart/commit/475b088))
* add ${version} to group PR title pattern ([712affc](https://github.com/tryopendata/openchart/commit/712affc))

## [6.14.0](https://github.com/tryopendata/openchart/compare/core-v6.13.1...core-v6.14.0) (2026-04-07)


### Features

* refactor annotations and compile into focused modules ([91c6f6a](https://github.com/tryopendata/openchart/commit/91c6f6a))
* Vega-Lite spec alignment and release readiness (#64) ([586a113](https://github.com/tryopendata/openchart/commit/586a113))
* add configurable watermark opt-out ([03519e1](https://github.com/tryopendata/openchart/commit/03519e1))
* add gradient fill support for chart marks (#60) ([fee85b2](https://github.com/tryopendata/openchart/commit/fee85b2))
* add grouped/dodged bar and column charts via stack encoding ([860b499](https://github.com/tryopendata/openchart/commit/860b499))
* sankey label positions spec ([77c1af8](https://github.com/tryopendata/openchart/commit/77c1af8))


### Bug Fixes

* consolidate table stories, add gradient fills, and fix temporal scale defaults ([5a7dbf4](https://github.com/tryopendata/openchart/commit/5a7dbf4))
* scale domain, sort defaults, stacked area lines, and tooltip series fields ([e159233](https://github.com/tryopendata/openchart/commit/e159233))
* several issues found in the core engine (title calculation, formatting, etc) ([7861c0f](https://github.com/tryopendata/openchart/commit/7861c0f))
* negative value bar handling ([475b088](https://github.com/tryopendata/openchart/commit/475b088))
* add ${version} to group PR title pattern ([712affc](https://github.com/tryopendata/openchart/commit/712affc))

## [6.13.1](https://github.com/tryopendata/openchart/compare/vanilla-v6.13.0...vanilla-v6.13.1) (2026-04-06)


### Bug Fixes

* several issues found in the core engine (title calculation, formatting, etc) ([7861c0f](https://github.com/tryopendata/openchart/commit/7861c0f04157f0f593c47299b7d53baf8d5ac879))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 6.13.1
    * @opendata-ai/openchart-engine bumped to 6.13.1

## [6.13.0](https://github.com/tryopendata/openchart/compare/vanilla-v6.12.0...vanilla-v6.13.0) (2026-04-05)


* **vanilla:** Synchronize openchart versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 6.13.0
    * @opendata-ai/openchart-engine bumped to 6.13.0

## [6.12.0](https://github.com/tryopendata/openchart/compare/vanilla-v6.11.0...vanilla-v6.12.0) (2026-04-05)


### Features

* add configurable watermark opt-out ([03519e1](https://github.com/tryopendata/openchart/commit/03519e116097c8103783314898a3d5c2a49cc3ac))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 6.12.0
    * @opendata-ai/openchart-engine bumped to 6.12.0

## [6.11.0](https://github.com/tryopendata/openchart/compare/vanilla-v6.10.0...vanilla-v6.11.0) (2026-04-02)


### Features

* add gradient fill support for chart marks ([#60](https://github.com/tryopendata/openchart/issues/60)) ([fee85b2](https://github.com/tryopendata/openchart/commit/fee85b2ce756e07188a3d4461a224dc395cff0f8))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 6.11.0
    * @opendata-ai/openchart-engine bumped to 6.11.0

## [6.10.0](https://github.com/tryopendata/openchart/compare/vanilla-v6.9.0...vanilla-v6.10.0) (2026-04-01)


* **vanilla:** Synchronize openchart versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 6.10.0
    * @opendata-ai/openchart-engine bumped to 6.10.0

## [6.9.0](https://github.com/tryopendata/openchart/compare/vanilla-v6.8.0...vanilla-v6.9.0) (2026-04-01)


* **vanilla:** Synchronize openchart versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 6.9.0
    * @opendata-ai/openchart-engine bumped to 6.9.0

## [6.8.0](https://github.com/tryopendata/openchart/compare/vanilla-v6.7.1...vanilla-v6.8.0) (2026-03-31)


### Features

* **sankey:** dim unconnected nodes on hover for focus ([f8f6e71](https://github.com/tryopendata/openchart/commit/f8f6e718c776768589765b361621fa3551ee4629))


### Bug Fixes

* address 6 editorial feedback issues ([96b14f2](https://github.com/tryopendata/openchart/commit/96b14f2dd67dd1af63c6fd93cdeb08383b4fa602))
* prevent sankey label clipping and excess bottom padding ([5f1c748](https://github.com/tryopendata/openchart/commit/5f1c7483b0d6e0453b2926ccd107e68f34f8f1fc))
* **sankey:** address code review findings ([33e4774](https://github.com/tryopendata/openchart/commit/33e4774328abd2daa5d5e925f9d52c91025a48fa))
* **sankey:** address devil's advocate review findings ([265823e](https://github.com/tryopendata/openchart/commit/265823e5e7a65b23c86e1438463da0165e5ad515))
* **sankey:** sanitize gradient IDs to fix broken url() references ([8e58b22](https://github.com/tryopendata/openchart/commit/8e58b220834c026dffd6460d7bdc076f04118364))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 6.8.0
    * @opendata-ai/openchart-engine bumped to 6.8.0

## [6.7.1](https://github.com/tryopendata/openchart/compare/vanilla-v6.7.0...vanilla-v6.7.1) (2026-03-30)


### Bug Fixes

* bottom-align mixed-size brand watermark tspans and update sankey brand ([a1af756](https://github.com/tryopendata/openchart/commit/a1af7565f4f5ad6e9d33fd52298d1e45fddbd638))


### Documentation

* add gentle OpenData references as a data source ([a25d8a7](https://github.com/tryopendata/openchart/commit/a25d8a76922278f166d3c00706095f0831190c99))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 6.7.1
    * @opendata-ai/openchart-engine bumped to 6.7.1

## [6.7.0](https://github.com/tryopendata/openchart/compare/vanilla-v6.6.0...vanilla-v6.7.0) (2026-03-30)


### Features

* add label prefix option and update brand watermark to tryOpenData.ai ([91e5d47](https://github.com/tryopendata/openchart/commit/91e5d4757e2d22a6ee4dabb54774e7061ce7c6c3))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 6.7.0
    * @opendata-ai/openchart-engine bumped to 6.7.0

## [6.6.0](https://github.com/tryopendata/openchart/compare/vanilla-v6.5.2...vanilla-v6.6.0) (2026-03-29)


### Features

* add sankey diagram visualization type ([#52](https://github.com/tryopendata/openchart/issues/52)) ([816ce8a](https://github.com/tryopendata/openchart/commit/816ce8a55b2a1902facc1c4d1ae5d8e7261148aa))


### Bug Fixes

* sankey link rendering, animation, watermark, and legend layout ([b60b2b5](https://github.com/tryopendata/openchart/commit/b60b2b575cab7a4095013dc987a9bf45047a6d8e))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 6.6.0
    * @opendata-ai/openchart-engine bumped to 6.6.0

## [6.5.2](https://github.com/tryopendata/openchart/compare/vanilla-v6.5.1...vanilla-v6.5.2) (2026-03-26)


### Bug Fixes

* skip annotation margin at compact breakpoints, remove caret connector, improve animation resize handling ([632e541](https://github.com/tryopendata/openchart/commit/632e541d7d681c0737c955256001ec0100aa10e5))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 6.5.2
    * @opendata-ai/openchart-engine bumped to 6.5.2

## [6.5.1](https://github.com/tryopendata/openchart/compare/vanilla-v6.5.0...vanilla-v6.5.1) (2026-03-26)


* **vanilla:** Synchronize openchart versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 6.5.1
    * @opendata-ai/openchart-engine bumped to 6.5.1

## [6.5.0](https://github.com/tryopendata/openchart/compare/vanilla-v6.4.1...vanilla-v6.5.0) (2026-03-26)


### Features

* add CSS entrance animations and modularize styles ([dff701a](https://github.com/tryopendata/openchart/commit/dff701a073e2ac2f3f591be606064a5e9a771fb8))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 6.5.0
    * @opendata-ai/openchart-engine bumped to 6.5.0

## [6.4.1](https://github.com/tryopendata/openchart/compare/vanilla-v6.4.0...vanilla-v6.4.1) (2026-03-26)


### Bug Fixes

* move ignoreDeprecations to package tsconfigs ([bba54e9](https://github.com/tryopendata/openchart/commit/bba54e9f32e71cce26e34e2ccc29db5cde2df611))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 6.4.1
    * @opendata-ai/openchart-engine bumped to 6.4.1

## [6.4.0](https://github.com/tryopendata/openchart/compare/vanilla-v6.3.0...vanilla-v6.4.0) (2026-03-26)


### Features

* add rich chart editing with selection, deletion, and inline text editing ([25d44f4](https://github.com/tryopendata/openchart/commit/25d44f4f7f747eba36cb31980f294fe1bf992b86))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 6.4.0
    * @opendata-ai/openchart-engine bumped to 6.4.0

## [6.3.0](https://github.com/tryopendata/openchart/compare/vanilla-v6.2.1...vanilla-v6.3.0) (2026-03-26)


* **vanilla:** Synchronize openchart versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 6.3.0
    * @opendata-ai/openchart-engine bumped to 6.3.0

## [6.2.1](https://github.com/tryopendata/openchart/compare/vanilla-v6.2.0...vanilla-v6.2.1) (2026-03-23)


* **vanilla:** Synchronize openchart versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 6.2.1
    * @opendata-ai/openchart-engine bumped to 6.2.1

## [6.2.0](https://github.com/tryopendata/openchart/compare/vanilla-v6.1.5...vanilla-v6.2.0) (2026-03-23)


### Bug Fixes

* only fit viewport once on first tick instead of every tick during settling ([806e9eb](https://github.com/tryopendata/openchart/commit/806e9eb3dfec212e01a3bd4af36ac828babde87f))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 6.2.0
    * @opendata-ai/openchart-engine bumped to 6.2.0

## [6.1.5](https://github.com/tryopendata/openchart/compare/vanilla-v6.1.4...vanilla-v6.1.5) (2026-03-23)


* **vanilla:** Synchronize openchart versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 6.1.5
    * @opendata-ai/openchart-engine bumped to 6.1.5

## [6.1.4](https://github.com/tryopendata/openchart/compare/vanilla-v6.1.3...vanilla-v6.1.4) (2026-03-23)


### Bug Fixes

* prevent bundlers from resolving .ts worker fallback URL ([db9c397](https://github.com/tryopendata/openchart/commit/db9c3971e7bd6a3a876e41452975a44ebdc6755e))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 6.1.4
    * @opendata-ai/openchart-engine bumped to 6.1.4

## [6.1.3](https://github.com/tryopendata/openchart/compare/vanilla-v6.1.2...vanilla-v6.1.3) (2026-03-23)


### Bug Fixes

* resolve graph worker loading failures and improve simulation UX ([de1a8e2](https://github.com/tryopendata/openchart/commit/de1a8e2a341af223df45b11b268b4d75dd706d6d))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 6.1.3
    * @opendata-ai/openchart-engine bumped to 6.1.3

## [6.1.2](https://github.com/tryopendata/openchart/compare/vanilla-v6.1.1...vanilla-v6.1.2) (2026-03-23)


### Bug Fixes

* reserve bottom space for brand watermark in chrome layout ([ca72868](https://github.com/tryopendata/openchart/commit/ca7286808edace47c020a07e4bbd1cac6f221e55))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 6.1.2
    * @opendata-ai/openchart-engine bumped to 6.1.2

## [6.1.1](https://github.com/tryopendata/openchart/compare/vanilla-v6.1.0...vanilla-v6.1.1) (2026-03-22)


### Bug Fixes

* **vanilla:** handle carriage returns in CSV export escaping ([137fde7](https://github.com/tryopendata/openchart/commit/137fde70752c10b928c422ede97152ccf41e505b))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 6.1.1
    * @opendata-ai/openchart-engine bumped to 6.1.1

## [6.0.0](https://github.com/tryopendata/openchart/compare/vanilla-v5.0.0...vanilla-v6.0.0) (2026-03-21)


### ⚠ BREAKING CHANGES

* `createChart` and `ChartInstance.update()` now accept `ChartSpec | GraphSpec` instead of `VizSpec`. Passing a `TableSpec` to `createChart` was always a runtime error - this makes it a compile error. The same narrowing applies to `<Chart>` component props and `useChart` hooks across React, Vue, and Svelte.

### Features

* add format strings, label anchors, series styles, and dark mode docs ([f4af8d6](https://github.com/tryopendata/openchart/commit/f4af8d6e53c7525193e7e35e29006f33e403cbef))
* add hiddenSeries filtering, graph edge hover/styles, JPG export, and simulation config ([52cd15e](https://github.com/tryopendata/openchart/commit/52cd15e292b11ced6a8e0f680e78cb4a5cd22fd6))
* add responsive overrides, legend hiding, and chrome text wrapping ([2eb0236](https://github.com/tryopendata/openchart/commit/2eb02366bfbd51b15341708c912da8897adbc98a))
* coderbbit and npm publish ([b857251](https://github.com/tryopendata/openchart/commit/b85725110f3ef05d94707b4f92e91811bd7acb20))
* export styles.css from all framework packages ([358f8e3](https://github.com/tryopendata/openchart/commit/358f8e32fdddd60a3917200111a8d1b1fe717ca8))
* **export:** embed fonts and fix dimension/background bugs ([65556cc](https://github.com/tryopendata/openchart/commit/65556ccabdcd04911fea4ab705eb9f0018d34e53))
* **layout:** prevent annotation/label/brand overlap with improved obstacle detection ([74650ae](https://github.com/tryopendata/openchart/commit/74650aeef1bb386f90f5f1c0c81a9255ed3b21e2))
* narrow createChart types, fix remount bugs, add Visualization component ([d7e0c3f](https://github.com/tryopendata/openchart/commit/d7e0c3f52041686206afb18542f18ca6318ed1a3))
* rename packages from @opendata-ai/* to @opendata-ai/openchart-* ([26f3e48](https://github.com/tryopendata/openchart/commit/26f3e484c58d43ee51b8dbd909f93765c14c8360))
* **responsive:** height-aware layout, chrome compression, and legend overflow ([41362f5](https://github.com/tryopendata/openchart/commit/41362f5dc08077a9e2661415e370c58972be089b))
* space-aware axis tick density and rotated label support ([5a39a02](https://github.com/tryopendata/openchart/commit/5a39a02fa684736bf73ffaacde0032400d7c7796))
* unified chart element editing system ([9fd5521](https://github.com/tryopendata/openchart/commit/9fd5521f809c6932a4060b7b47b43001a0111dfc))
* visual QA audit fixes and documentation improvements ([5b77092](https://github.com/tryopendata/openchart/commit/5b77092d4f8bcf91b736e5ec1f391af4a762528e))


### Bug Fixes

* add missing font-weight to table brand watermark ([f651ec7](https://github.com/tryopendata/openchart/commit/f651ec78cc2b8774059c955464a87138e139d7e1))
* align canvas brand watermark opacity with SVG and table renderers ([0aaa19b](https://github.com/tryopendata/openchart/commit/0aaa19b269bdf109e8d05bdcaa6d74aac981c9b8))
* consolidate brand watermark into single tspan-based text element ([91fbca7](https://github.com/tryopendata/openchart/commit/91fbca78ff050a793e308c355117dbd236b525d5))
* dark-mode theme preservation, graph visual tuning, and tooltip/legend toggle ([6a746cc](https://github.com/tryopendata/openchart/commit/6a746cc1c984a55ea2c0887f0790b20d96e9e5f7))
* extract brand constants in table renderer ([1a504ad](https://github.com/tryopendata/openchart/commit/1a504ad7cbde1f559d6046c70dadb403ba499391))
* extract brand min-width constant in canvas renderer ([34b0c57](https://github.com/tryopendata/openchart/commit/34b0c578b1fe9129f03f8347c8b0c2cfdd8e9ce2))
* **graph:** apply theme colors and dark mode class to graph wrapper ([eac120b](https://github.com/tryopendata/openchart/commit/eac120bd3432c66c292927aeff7c8ac73a805c3a))
* **graph:** support viz-dark class on wrapper element in CSS selectors ([9fff114](https://github.com/tryopendata/openchart/commit/9fff1146ab24c24ff34baa980107c4dc3218056d))
* **graph:** top-align fitBounds to eliminate dead space on mobile ([d879597](https://github.com/tryopendata/openchart/commit/d879597d5659811d7347d0926edf8b4ff75cba3a))
* **graph:** use fit-content to collapse container after canvas shrink ([1d477fd](https://github.com/tryopendata/openchart/commit/1d477fd35c30410e090494be79e37b616425ebda))
* increase bottom padding on graph watermark to match right padding ([904bb3c](https://github.com/tryopendata/openchart/commit/904bb3c55b01918f70cfc4bd8808f65247c7a8b6))
* inline SR-only styles and center range annotation labels ([46064fe](https://github.com/tryopendata/openchart/commit/46064fed4f3a3b617c11809a18ce7c3d4e5a3346))
* move bun-symlink-resolver to scripts/ so it's not gitignored ([c2cee52](https://github.com/tryopendata/openchart/commit/c2cee5275480ef36e11ea81aa195068875f375e5))
* **svg:** prevent chart title clipping on iOS Safari ([dee6431](https://github.com/tryopendata/openchart/commit/dee643182491ba1570bb50429fe48b33404ae08b))
* **svg:** replace dominant-baseline:hanging with dy offset for WebKit ([dc05dda](https://github.com/tryopendata/openchart/commit/dc05dda351ca4c58c36e4c64e57ae9597cf531e0))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 6.0.0
    * @opendata-ai/openchart-engine bumped to 6.0.0

## [5.0.0](https://github.com/tryopendata/openchart/compare/vanilla-v4.0.0...vanilla-v5.0.0) (2026-03-21)


### ⚠ BREAKING CHANGES

* `createChart` and `ChartInstance.update()` now accept `ChartSpec | GraphSpec` instead of `VizSpec`. Passing a `TableSpec` to `createChart` was always a runtime error - this makes it a compile error. The same narrowing applies to `<Chart>` component props and `useChart` hooks across React, Vue, and Svelte.

### Features

* add format strings, label anchors, series styles, and dark mode docs ([f4af8d6](https://github.com/tryopendata/openchart/commit/f4af8d6e53c7525193e7e35e29006f33e403cbef))
* add hiddenSeries filtering, graph edge hover/styles, JPG export, and simulation config ([52cd15e](https://github.com/tryopendata/openchart/commit/52cd15e292b11ced6a8e0f680e78cb4a5cd22fd6))
* add responsive overrides, legend hiding, and chrome text wrapping ([2eb0236](https://github.com/tryopendata/openchart/commit/2eb02366bfbd51b15341708c912da8897adbc98a))
* coderbbit and npm publish ([b857251](https://github.com/tryopendata/openchart/commit/b85725110f3ef05d94707b4f92e91811bd7acb20))
* export styles.css from all framework packages ([358f8e3](https://github.com/tryopendata/openchart/commit/358f8e32fdddd60a3917200111a8d1b1fe717ca8))
* **export:** embed fonts and fix dimension/background bugs ([65556cc](https://github.com/tryopendata/openchart/commit/65556ccabdcd04911fea4ab705eb9f0018d34e53))
* **layout:** prevent annotation/label/brand overlap with improved obstacle detection ([74650ae](https://github.com/tryopendata/openchart/commit/74650aeef1bb386f90f5f1c0c81a9255ed3b21e2))
* narrow createChart types, fix remount bugs, add Visualization component ([d7e0c3f](https://github.com/tryopendata/openchart/commit/d7e0c3f52041686206afb18542f18ca6318ed1a3))
* rename packages from @opendata-ai/* to @opendata-ai/openchart-* ([26f3e48](https://github.com/tryopendata/openchart/commit/26f3e484c58d43ee51b8dbd909f93765c14c8360))
* **responsive:** height-aware layout, chrome compression, and legend overflow ([41362f5](https://github.com/tryopendata/openchart/commit/41362f5dc08077a9e2661415e370c58972be089b))
* space-aware axis tick density and rotated label support ([5a39a02](https://github.com/tryopendata/openchart/commit/5a39a02fa684736bf73ffaacde0032400d7c7796))
* unified chart element editing system ([9fd5521](https://github.com/tryopendata/openchart/commit/9fd5521f809c6932a4060b7b47b43001a0111dfc))
* visual QA audit fixes and documentation improvements ([5b77092](https://github.com/tryopendata/openchart/commit/5b77092d4f8bcf91b736e5ec1f391af4a762528e))


### Bug Fixes

* add missing font-weight to table brand watermark ([f651ec7](https://github.com/tryopendata/openchart/commit/f651ec78cc2b8774059c955464a87138e139d7e1))
* align canvas brand watermark opacity with SVG and table renderers ([0aaa19b](https://github.com/tryopendata/openchart/commit/0aaa19b269bdf109e8d05bdcaa6d74aac981c9b8))
* consolidate brand watermark into single tspan-based text element ([91fbca7](https://github.com/tryopendata/openchart/commit/91fbca78ff050a793e308c355117dbd236b525d5))
* dark-mode theme preservation, graph visual tuning, and tooltip/legend toggle ([6a746cc](https://github.com/tryopendata/openchart/commit/6a746cc1c984a55ea2c0887f0790b20d96e9e5f7))
* extract brand constants in table renderer ([1a504ad](https://github.com/tryopendata/openchart/commit/1a504ad7cbde1f559d6046c70dadb403ba499391))
* extract brand min-width constant in canvas renderer ([34b0c57](https://github.com/tryopendata/openchart/commit/34b0c578b1fe9129f03f8347c8b0c2cfdd8e9ce2))
* **graph:** apply theme colors and dark mode class to graph wrapper ([eac120b](https://github.com/tryopendata/openchart/commit/eac120bd3432c66c292927aeff7c8ac73a805c3a))
* **graph:** support viz-dark class on wrapper element in CSS selectors ([9fff114](https://github.com/tryopendata/openchart/commit/9fff1146ab24c24ff34baa980107c4dc3218056d))
* **graph:** top-align fitBounds to eliminate dead space on mobile ([d879597](https://github.com/tryopendata/openchart/commit/d879597d5659811d7347d0926edf8b4ff75cba3a))
* **graph:** use fit-content to collapse container after canvas shrink ([1d477fd](https://github.com/tryopendata/openchart/commit/1d477fd35c30410e090494be79e37b616425ebda))
* increase bottom padding on graph watermark to match right padding ([904bb3c](https://github.com/tryopendata/openchart/commit/904bb3c55b01918f70cfc4bd8808f65247c7a8b6))
* inline SR-only styles and center range annotation labels ([46064fe](https://github.com/tryopendata/openchart/commit/46064fed4f3a3b617c11809a18ce7c3d4e5a3346))
* move bun-symlink-resolver to scripts/ so it's not gitignored ([c2cee52](https://github.com/tryopendata/openchart/commit/c2cee5275480ef36e11ea81aa195068875f375e5))
* **svg:** prevent chart title clipping on iOS Safari ([dee6431](https://github.com/tryopendata/openchart/commit/dee643182491ba1570bb50429fe48b33404ae08b))
* **svg:** replace dominant-baseline:hanging with dy offset for WebKit ([dc05dda](https://github.com/tryopendata/openchart/commit/dc05dda351ca4c58c36e4c64e57ae9597cf531e0))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 5.0.0
    * @opendata-ai/openchart-engine bumped to 5.0.0

## [4.0.0](https://github.com/tryopendata/openchart/compare/vanilla-v3.0.0...vanilla-v4.0.0) (2026-03-21)


### ⚠ BREAKING CHANGES

* `createChart` and `ChartInstance.update()` now accept `ChartSpec | GraphSpec` instead of `VizSpec`. Passing a `TableSpec` to `createChart` was always a runtime error - this makes it a compile error. The same narrowing applies to `<Chart>` component props and `useChart` hooks across React, Vue, and Svelte.

### Features

* add format strings, label anchors, series styles, and dark mode docs ([f4af8d6](https://github.com/tryopendata/openchart/commit/f4af8d6e53c7525193e7e35e29006f33e403cbef))
* add hiddenSeries filtering, graph edge hover/styles, JPG export, and simulation config ([52cd15e](https://github.com/tryopendata/openchart/commit/52cd15e292b11ced6a8e0f680e78cb4a5cd22fd6))
* add responsive overrides, legend hiding, and chrome text wrapping ([2eb0236](https://github.com/tryopendata/openchart/commit/2eb02366bfbd51b15341708c912da8897adbc98a))
* coderbbit and npm publish ([b857251](https://github.com/tryopendata/openchart/commit/b85725110f3ef05d94707b4f92e91811bd7acb20))
* export styles.css from all framework packages ([358f8e3](https://github.com/tryopendata/openchart/commit/358f8e32fdddd60a3917200111a8d1b1fe717ca8))
* **export:** embed fonts and fix dimension/background bugs ([65556cc](https://github.com/tryopendata/openchart/commit/65556ccabdcd04911fea4ab705eb9f0018d34e53))
* **layout:** prevent annotation/label/brand overlap with improved obstacle detection ([74650ae](https://github.com/tryopendata/openchart/commit/74650aeef1bb386f90f5f1c0c81a9255ed3b21e2))
* narrow createChart types, fix remount bugs, add Visualization component ([d7e0c3f](https://github.com/tryopendata/openchart/commit/d7e0c3f52041686206afb18542f18ca6318ed1a3))
* rename packages from @opendata-ai/* to @opendata-ai/openchart-* ([26f3e48](https://github.com/tryopendata/openchart/commit/26f3e484c58d43ee51b8dbd909f93765c14c8360))
* **responsive:** height-aware layout, chrome compression, and legend overflow ([41362f5](https://github.com/tryopendata/openchart/commit/41362f5dc08077a9e2661415e370c58972be089b))
* space-aware axis tick density and rotated label support ([5a39a02](https://github.com/tryopendata/openchart/commit/5a39a02fa684736bf73ffaacde0032400d7c7796))
* unified chart element editing system ([9fd5521](https://github.com/tryopendata/openchart/commit/9fd5521f809c6932a4060b7b47b43001a0111dfc))
* visual QA audit fixes and documentation improvements ([5b77092](https://github.com/tryopendata/openchart/commit/5b77092d4f8bcf91b736e5ec1f391af4a762528e))


### Bug Fixes

* add missing font-weight to table brand watermark ([f651ec7](https://github.com/tryopendata/openchart/commit/f651ec78cc2b8774059c955464a87138e139d7e1))
* align canvas brand watermark opacity with SVG and table renderers ([0aaa19b](https://github.com/tryopendata/openchart/commit/0aaa19b269bdf109e8d05bdcaa6d74aac981c9b8))
* consolidate brand watermark into single tspan-based text element ([91fbca7](https://github.com/tryopendata/openchart/commit/91fbca78ff050a793e308c355117dbd236b525d5))
* dark-mode theme preservation, graph visual tuning, and tooltip/legend toggle ([6a746cc](https://github.com/tryopendata/openchart/commit/6a746cc1c984a55ea2c0887f0790b20d96e9e5f7))
* extract brand constants in table renderer ([1a504ad](https://github.com/tryopendata/openchart/commit/1a504ad7cbde1f559d6046c70dadb403ba499391))
* extract brand min-width constant in canvas renderer ([34b0c57](https://github.com/tryopendata/openchart/commit/34b0c578b1fe9129f03f8347c8b0c2cfdd8e9ce2))
* **graph:** apply theme colors and dark mode class to graph wrapper ([eac120b](https://github.com/tryopendata/openchart/commit/eac120bd3432c66c292927aeff7c8ac73a805c3a))
* **graph:** support viz-dark class on wrapper element in CSS selectors ([9fff114](https://github.com/tryopendata/openchart/commit/9fff1146ab24c24ff34baa980107c4dc3218056d))
* **graph:** top-align fitBounds to eliminate dead space on mobile ([d879597](https://github.com/tryopendata/openchart/commit/d879597d5659811d7347d0926edf8b4ff75cba3a))
* **graph:** use fit-content to collapse container after canvas shrink ([1d477fd](https://github.com/tryopendata/openchart/commit/1d477fd35c30410e090494be79e37b616425ebda))
* increase bottom padding on graph watermark to match right padding ([904bb3c](https://github.com/tryopendata/openchart/commit/904bb3c55b01918f70cfc4bd8808f65247c7a8b6))
* inline SR-only styles and center range annotation labels ([46064fe](https://github.com/tryopendata/openchart/commit/46064fed4f3a3b617c11809a18ce7c3d4e5a3346))
* move bun-symlink-resolver to scripts/ so it's not gitignored ([c2cee52](https://github.com/tryopendata/openchart/commit/c2cee5275480ef36e11ea81aa195068875f375e5))
* **svg:** prevent chart title clipping on iOS Safari ([dee6431](https://github.com/tryopendata/openchart/commit/dee643182491ba1570bb50429fe48b33404ae08b))
* **svg:** replace dominant-baseline:hanging with dy offset for WebKit ([dc05dda](https://github.com/tryopendata/openchart/commit/dc05dda351ca4c58c36e4c64e57ae9597cf531e0))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 4.0.0
    * @opendata-ai/openchart-engine bumped to 4.0.0

## [3.0.0](https://github.com/tryopendata/openchart/compare/vanilla-v2.13.2...vanilla-v3.0.0) (2026-03-21)


### ⚠ BREAKING CHANGES

* `createChart` and `ChartInstance.update()` now accept `ChartSpec | GraphSpec` instead of `VizSpec`. Passing a `TableSpec` to `createChart` was always a runtime error - this makes it a compile error. The same narrowing applies to `<Chart>` component props and `useChart` hooks across React, Vue, and Svelte.

### Features

* add format strings, label anchors, series styles, and dark mode docs ([f4af8d6](https://github.com/tryopendata/openchart/commit/f4af8d6e53c7525193e7e35e29006f33e403cbef))
* add hiddenSeries filtering, graph edge hover/styles, JPG export, and simulation config ([52cd15e](https://github.com/tryopendata/openchart/commit/52cd15e292b11ced6a8e0f680e78cb4a5cd22fd6))
* add responsive overrides, legend hiding, and chrome text wrapping ([2eb0236](https://github.com/tryopendata/openchart/commit/2eb02366bfbd51b15341708c912da8897adbc98a))
* coderbbit and npm publish ([b857251](https://github.com/tryopendata/openchart/commit/b85725110f3ef05d94707b4f92e91811bd7acb20))
* export styles.css from all framework packages ([358f8e3](https://github.com/tryopendata/openchart/commit/358f8e32fdddd60a3917200111a8d1b1fe717ca8))
* **export:** embed fonts and fix dimension/background bugs ([65556cc](https://github.com/tryopendata/openchart/commit/65556ccabdcd04911fea4ab705eb9f0018d34e53))
* **layout:** prevent annotation/label/brand overlap with improved obstacle detection ([74650ae](https://github.com/tryopendata/openchart/commit/74650aeef1bb386f90f5f1c0c81a9255ed3b21e2))
* narrow createChart types, fix remount bugs, add Visualization component ([d7e0c3f](https://github.com/tryopendata/openchart/commit/d7e0c3f52041686206afb18542f18ca6318ed1a3))
* rename packages from @opendata-ai/* to @opendata-ai/openchart-* ([26f3e48](https://github.com/tryopendata/openchart/commit/26f3e484c58d43ee51b8dbd909f93765c14c8360))
* **responsive:** height-aware layout, chrome compression, and legend overflow ([41362f5](https://github.com/tryopendata/openchart/commit/41362f5dc08077a9e2661415e370c58972be089b))
* space-aware axis tick density and rotated label support ([5a39a02](https://github.com/tryopendata/openchart/commit/5a39a02fa684736bf73ffaacde0032400d7c7796))
* unified chart element editing system ([9fd5521](https://github.com/tryopendata/openchart/commit/9fd5521f809c6932a4060b7b47b43001a0111dfc))
* visual QA audit fixes and documentation improvements ([5b77092](https://github.com/tryopendata/openchart/commit/5b77092d4f8bcf91b736e5ec1f391af4a762528e))


### Bug Fixes

* add missing font-weight to table brand watermark ([f651ec7](https://github.com/tryopendata/openchart/commit/f651ec78cc2b8774059c955464a87138e139d7e1))
* align canvas brand watermark opacity with SVG and table renderers ([0aaa19b](https://github.com/tryopendata/openchart/commit/0aaa19b269bdf109e8d05bdcaa6d74aac981c9b8))
* consolidate brand watermark into single tspan-based text element ([91fbca7](https://github.com/tryopendata/openchart/commit/91fbca78ff050a793e308c355117dbd236b525d5))
* dark-mode theme preservation, graph visual tuning, and tooltip/legend toggle ([6a746cc](https://github.com/tryopendata/openchart/commit/6a746cc1c984a55ea2c0887f0790b20d96e9e5f7))
* extract brand constants in table renderer ([1a504ad](https://github.com/tryopendata/openchart/commit/1a504ad7cbde1f559d6046c70dadb403ba499391))
* extract brand min-width constant in canvas renderer ([34b0c57](https://github.com/tryopendata/openchart/commit/34b0c578b1fe9129f03f8347c8b0c2cfdd8e9ce2))
* **graph:** apply theme colors and dark mode class to graph wrapper ([eac120b](https://github.com/tryopendata/openchart/commit/eac120bd3432c66c292927aeff7c8ac73a805c3a))
* **graph:** support viz-dark class on wrapper element in CSS selectors ([9fff114](https://github.com/tryopendata/openchart/commit/9fff1146ab24c24ff34baa980107c4dc3218056d))
* **graph:** top-align fitBounds to eliminate dead space on mobile ([d879597](https://github.com/tryopendata/openchart/commit/d879597d5659811d7347d0926edf8b4ff75cba3a))
* **graph:** use fit-content to collapse container after canvas shrink ([1d477fd](https://github.com/tryopendata/openchart/commit/1d477fd35c30410e090494be79e37b616425ebda))
* increase bottom padding on graph watermark to match right padding ([904bb3c](https://github.com/tryopendata/openchart/commit/904bb3c55b01918f70cfc4bd8808f65247c7a8b6))
* inline SR-only styles and center range annotation labels ([46064fe](https://github.com/tryopendata/openchart/commit/46064fed4f3a3b617c11809a18ce7c3d4e5a3346))
* move bun-symlink-resolver to scripts/ so it's not gitignored ([c2cee52](https://github.com/tryopendata/openchart/commit/c2cee5275480ef36e11ea81aa195068875f375e5))
* **svg:** prevent chart title clipping on iOS Safari ([dee6431](https://github.com/tryopendata/openchart/commit/dee643182491ba1570bb50429fe48b33404ae08b))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 3.0.0
    * @opendata-ai/openchart-engine bumped to 3.0.0

## [2.13.2](https://github.com/tryopendata/openchart/compare/vanilla-v2.13.1...vanilla-v2.13.2) (2026-03-21)


* **vanilla:** Synchronize openchart versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 2.13.2
    * @opendata-ai/openchart-engine bumped to 2.13.2

## [2.13.1](https://github.com/tryopendata/openchart/compare/vanilla-v2.13.0...vanilla-v2.13.1) (2026-03-21)


### Bug Fixes

* **svg:** prevent chart title clipping on iOS Safari ([dee6431](https://github.com/tryopendata/openchart/commit/dee643182491ba1570bb50429fe48b33404ae08b))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 2.13.1
    * @opendata-ai/openchart-engine bumped to 2.13.1

## [2.13.0](https://github.com/tryopendata/openchart/compare/vanilla-v2.12.2...vanilla-v2.13.0) (2026-03-21)


### Features

* **export:** embed fonts and fix dimension/background bugs ([65556cc](https://github.com/tryopendata/openchart/commit/65556ccabdcd04911fea4ab705eb9f0018d34e53))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 2.13.0
    * @opendata-ai/openchart-engine bumped to 2.13.0

## [2.12.2](https://github.com/tryopendata/openchart/compare/vanilla-v2.12.1...vanilla-v2.12.2) (2026-03-20)


* **vanilla:** Synchronize openchart versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 2.12.2
    * @opendata-ai/openchart-engine bumped to 2.12.2

## [2.12.1](https://github.com/tryopendata/openchart/compare/vanilla-v2.12.0...vanilla-v2.12.1) (2026-03-18)


### Bug Fixes

* inline SR-only styles and center range annotation labels ([46064fe](https://github.com/tryopendata/openchart/commit/46064fed4f3a3b617c11809a18ce7c3d4e5a3346))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 2.12.1
    * @opendata-ai/openchart-engine bumped to 2.12.1

## [2.12.0](https://github.com/tryopendata/openchart/compare/vanilla-v2.11.0...vanilla-v2.12.0) (2026-03-18)


* **vanilla:** Synchronize openchart versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 2.12.0
    * @opendata-ai/openchart-engine bumped to 2.12.0

## [2.11.0](https://github.com/tryopendata/openchart/compare/vanilla-v2.10.0...vanilla-v2.11.0) (2026-03-14)


### Features

* **layout:** prevent annotation/label/brand overlap with improved obstacle detection ([74650ae](https://github.com/tryopendata/openchart/commit/74650aeef1bb386f90f5f1c0c81a9255ed3b21e2))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 2.11.0
    * @opendata-ai/openchart-engine bumped to 2.11.0

## [2.10.0](https://github.com/tryopendata/openchart/compare/vanilla-v2.9.1...vanilla-v2.10.0) (2026-03-12)


### Features

* **responsive:** height-aware layout, chrome compression, and legend overflow ([41362f5](https://github.com/tryopendata/openchart/commit/41362f5dc08077a9e2661415e370c58972be089b))


### Bug Fixes

* **graph:** use fit-content to collapse container after canvas shrink ([1d477fd](https://github.com/tryopendata/openchart/commit/1d477fd35c30410e090494be79e37b616425ebda))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 2.10.0
    * @opendata-ai/openchart-engine bumped to 2.10.0

## [2.9.1](https://github.com/tryopendata/openchart/compare/vanilla-v2.9.0...vanilla-v2.9.1) (2026-03-12)


### Bug Fixes

* **graph:** top-align fitBounds to eliminate dead space on mobile ([d879597](https://github.com/tryopendata/openchart/commit/d879597d5659811d7347d0926edf8b4ff75cba3a))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 2.9.1
    * @opendata-ai/openchart-engine bumped to 2.9.1

## [2.9.0](https://github.com/tryopendata/openchart/compare/vanilla-v2.8.1...vanilla-v2.9.0) (2026-03-12)


* **vanilla:** Synchronize openchart versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 2.9.0
    * @opendata-ai/openchart-engine bumped to 2.9.0

## [2.8.1](https://github.com/tryopendata/openchart/compare/vanilla-v2.8.0...vanilla-v2.8.1) (2026-03-12)


### Bug Fixes

* **graph:** apply theme colors and dark mode class to graph wrapper ([eac120b](https://github.com/tryopendata/openchart/commit/eac120bd3432c66c292927aeff7c8ac73a805c3a))
* **graph:** support viz-dark class on wrapper element in CSS selectors ([9fff114](https://github.com/tryopendata/openchart/commit/9fff1146ab24c24ff34baa980107c4dc3218056d))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 2.8.1
    * @opendata-ai/openchart-engine bumped to 2.8.1

## [2.8.0](https://github.com/tryopendata/openchart/compare/vanilla-v2.7.0...vanilla-v2.8.0) (2026-03-09)


### Features

* add responsive overrides, legend hiding, and chrome text wrapping ([2eb0236](https://github.com/tryopendata/openchart/commit/2eb02366bfbd51b15341708c912da8897adbc98a))


### Bug Fixes

* move bun-symlink-resolver to scripts/ so it's not gitignored ([c2cee52](https://github.com/tryopendata/openchart/commit/c2cee5275480ef36e11ea81aa195068875f375e5))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 2.8.0
    * @opendata-ai/openchart-engine bumped to 2.8.0

## [2.7.0](https://github.com/tryopendata/openchart/compare/vanilla-v2.6.0...vanilla-v2.7.0) (2026-03-09)


* **vanilla:** Synchronize openchart versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 2.7.0
    * @opendata-ai/openchart-engine bumped to 2.7.0

## [2.6.0](https://github.com/tryopendata/openchart/compare/vanilla-v2.5.0...vanilla-v2.6.0) (2026-03-09)


### Features

* add format strings, label anchors, series styles, and dark mode docs ([f4af8d6](https://github.com/tryopendata/openchart/commit/f4af8d6e53c7525193e7e35e29006f33e403cbef))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 2.6.0
    * @opendata-ai/openchart-engine bumped to 2.6.0

## [2.5.0](https://github.com/tryopendata/openchart/compare/vanilla-v2.4.0...vanilla-v2.5.0) (2026-03-09)


### Features

* export styles.css from all framework packages ([358f8e3](https://github.com/tryopendata/openchart/commit/358f8e32fdddd60a3917200111a8d1b1fe717ca8))


### Bug Fixes

* consolidate brand watermark into single tspan-based text element ([91fbca7](https://github.com/tryopendata/openchart/commit/91fbca78ff050a793e308c355117dbd236b525d5))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 2.5.0
    * @opendata-ai/openchart-engine bumped to 2.5.0

## [2.4.0](https://github.com/tryopendata/openchart/compare/vanilla-v2.3.5...vanilla-v2.4.0) (2026-03-08)


### Features

* space-aware axis tick density and rotated label support ([5a39a02](https://github.com/tryopendata/openchart/commit/5a39a02fa684736bf73ffaacde0032400d7c7796))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 2.4.0
    * @opendata-ai/openchart-engine bumped to 2.4.0

## [2.3.5](https://github.com/tryopendata/openchart/compare/vanilla-v2.3.4...vanilla-v2.3.5) (2026-03-06)


### Bug Fixes

* extract brand constants in table renderer ([1a504ad](https://github.com/tryopendata/openchart/commit/1a504ad7cbde1f559d6046c70dadb403ba499391))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 2.3.5
    * @opendata-ai/openchart-engine bumped to 2.3.5

## [2.3.4](https://github.com/tryopendata/openchart/compare/vanilla-v2.3.3...vanilla-v2.3.4) (2026-03-06)


### Bug Fixes

* align canvas brand watermark opacity with SVG and table renderers ([0aaa19b](https://github.com/tryopendata/openchart/commit/0aaa19b269bdf109e8d05bdcaa6d74aac981c9b8))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 2.3.4
    * @opendata-ai/openchart-engine bumped to 2.3.4

## [2.3.3](https://github.com/tryopendata/openchart/compare/vanilla-v2.3.2...vanilla-v2.3.3) (2026-03-06)


### Bug Fixes

* extract brand min-width constant in canvas renderer ([34b0c57](https://github.com/tryopendata/openchart/commit/34b0c578b1fe9129f03f8347c8b0c2cfdd8e9ce2))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 2.3.3
    * @opendata-ai/openchart-engine bumped to 2.3.3

## [2.3.2](https://github.com/tryopendata/openchart/compare/vanilla-v2.3.1...vanilla-v2.3.2) (2026-03-06)


### Bug Fixes

* add missing font-weight to table brand watermark ([f651ec7](https://github.com/tryopendata/openchart/commit/f651ec78cc2b8774059c955464a87138e139d7e1))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 2.3.2
    * @opendata-ai/openchart-engine bumped to 2.3.2

## [2.3.1](https://github.com/tryopendata/openchart/compare/v2.3.0...v2.3.1) (2026-03-06)


### Bug Fixes

* increase bottom padding on graph watermark to match right padding ([904bb3c](https://github.com/tryopendata/openchart/commit/904bb3c55b01918f70cfc4bd8808f65247c7a8b6))

## [2.3.0](https://github.com/tryopendata/openchart/compare/v2.2.1...v2.3.0) (2026-03-06)

### Features

* export core and engine dependencies from client libs so consumers only need a single dependency ([7ae2e41](https://github.com/tryopendata/openchart/commit/7ae2e41))

## [2.2.1](https://github.com/tryopendata/openchart/compare/v2.2.0...v2.2.1) (2026-03-06)

### Bug Fixes

* preserve user-provided colors when theme is already dark ([6a746cc](https://github.com/tryopendata/openchart/commit/6a746cc))
* support transparent backgrounds in dark-mode adapter ([6a746cc](https://github.com/tryopendata/openchart/commit/6a746cc))
* add tooltip and legend toggle props to Graph components ([6a746cc](https://github.com/tryopendata/openchart/commit/6a746cc))
* reduce max node radius, label font sizes, and glow intensity ([6a746cc](https://github.com/tryopendata/openchart/commit/6a746cc))

## [2.1.0](https://github.com/tryopendata/openchart/compare/v2.0.0...v2.1.0) (2026-03-04)

### Features

* visual QA audit fixes and documentation improvements ([5b77092](https://github.com/tryopendata/openchart/commit/5b77092))
* auto-sort line and area chart data by x-axis ([186b81f](https://github.com/tryopendata/openchart/commit/186b81f))

### Bug Fixes

* make publish workflow idempotent for re-runs ([1e5cb43](https://github.com/tryopendata/openchart/commit/1e5cb43))

## [2.0.0](https://github.com/tryopendata/openchart/compare/v1.1.0...v2.0.0) (2026-03-03)


### ⚠ BREAKING CHANGES

* `createChart` and `ChartInstance.update()` now accept `ChartSpec | GraphSpec` instead of `VizSpec`. Passing a `TableSpec` to `createChart` was always a runtime error - this makes it a compile error. The same narrowing applies to `<Chart>` component props and `useChart` hooks across React, Vue, and Svelte.

### Features

* narrow createChart types, fix remount bugs, add Visualization component ([d7e0c3f](https://github.com/tryopendata/openchart/commit/d7e0c3f52041686206afb18542f18ca6318ed1a3))
* rename packages from @opendata-ai/* to @opendata-ai/openchart-* ([26f3e48](https://github.com/tryopendata/openchart/commit/26f3e484c58d43ee51b8dbd909f93765c14c8360))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 2.0.0
    * @opendata-ai/openchart-engine bumped to 1.2.0

## [1.1.0](https://github.com/tryopendata/openchart/compare/v1.0.0...v1.1.0) (2026-03-02)


### Features

* coderbbit and npm publish ([b857251](https://github.com/tryopendata/openchart/commit/b85725110f3ef05d94707b4f92e91811bd7acb20))
* unified chart element editing system ([9fd5521](https://github.com/tryopendata/openchart/commit/9fd5521f809c6932a4060b7b47b43001a0111dfc))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @opendata-ai/openchart-core bumped to 1.1.0
    * @opendata-ai/openchart-engine bumped to 1.1.0
