---
title: "Events"
description: "Chart and table event handlers with their payloads and framework spellings, interaction modes, edit persistence and common patterns."
section: api
order: 5
---

# Events

Event handlers report what a reader does to a mounted chart or table: clicking or hovering a mark, toggling a legend entry, selecting or editing an element. Pass them as mount options to `createChart` and `createTable`, or as props and listeners on the framework components. Every handler is optional. Static SVG has no events.

See it: [Interaction and events](https://openchart.steamfield.io/docs/behavior/interaction/) and [Edit mode](https://openchart.steamfield.io/docs/behavior/edit-mode/).

## Event handlers

Source: `core/src/types/events.ts`. Vanilla mount options and React props use the `onX` name. Vue components emit kebab-case events (`@mark-click`), and Svelte components take lowercase callback props (`onmarkclick`).

### ChartEventHandlers

| Handler | Vue | Svelte | Payload | When it fires |
| --- | --- | --- | --- | --- |
| `onMarkClick` | `@mark-click` | `onmarkclick` | `MarkEvent` | The reader clicks a mark in any mode, including `read`. See [MarkEvent](#markevent) for clicks near a line. |
| `onMarkHover` | `@mark-hover` | `onmarkhover` | `MarkEvent` | The mouse enters a data mark or comes near a line. |
| `onMarkLeave` | `@mark-leave` | `onmarkleave` | none | The mouse leaves the hovered mark, or the mark goes away. |
| `onMarkFocus` | `@mark-focus` | `onmarkfocus` | `MarkFocusEvent` | Keyboard navigation reaches a different data mark. |
| `onLegendToggle` | `@legend-toggle` | `onlegendtoggle` | `(series: string, visible: boolean)` | The reader clicks a legend entry to show or hide a series. |
| `onHighlightChange` | `@highlight-change` | `onhighlightchange` | `(values: string[])` | Series search (`seriesSearch`) changes the highlight set. The array includes the authored `encoding.color.highlight` values. |
| `onAnnotationClick` | `@annotation-click` | `onannotationclick` | `(annotation: Annotation, event: MouseEvent, element: ElementRef)` | The reader clicks an annotation. |
| `onSelect` | `@select` | `onselect` | `ElementRef` | An element is selected by click, Tab or `select()`. Needs `interaction` `'select'` or `'edit'`. |
| `onDeselect` | `@deselect` | `ondeselect` | `ElementRef` | The selected element is deselected: a click on empty space, Escape, or a new selection. |
| `onEdit` | `@edit` | `onedit` | `EditTransaction` | One committed edit gesture. Apply it atomically with `applyEditTransaction` and keep its inverse for undo. |
| `onPlacementToolChange` | `@placement-tool-change` | `onplacementtoolchange` | `AnnotationPlacementTool \| null` | Placement completes, Escape disarms the tool, or the chart leaves edit mode. Host calls to `setPlacementTool` do not fire it. |
| `onReveal` | `@reveal` | `onreveal` | `Array<{ x: string \| number; y: number }>` | A `youDrawIt` chart reveals its data, by button or `revealDrawing()`. The payload is the reader's guess in data coordinates, ordered by x. |
| `onReaderChange` | `@reader-change` | `onreaderchange` | `(selection, meta: ReaderChangeMeta)` | The reader's pinned observations or slices change. Framework components with a `reader` prop only; vanilla passes the callback to `createReader`. |

`ChartEventHandlers` also carries `revision` (`string | number`), not a handler: a source revision the chart stamps on each `EditTransaction` it emits, so a host can tell which version of the spec an edit was made against.

The `interaction` mount option (`'read' | 'select' | 'edit'`) gates selection and editing; when omitted, `onEdit` implies `'edit'` and `onSelect`/`onDeselect` imply `'select'`. See [Interaction mode](#interaction-mode) for the full table.

### ElementRef

In select and edit modes, clicking a data mark selects its whole series by default. Set `markSelection: 'mark'` to select one SVG bar, stacked segment, point, slice or heatmap cell. Clicking a lollipop stem selects its dot, and clicking a value label selects its bar. Lines and areas still select their series. A mark without a key selects its series unless another mark for that row has a key. Canvas points don't support individual selection.

```ts
type AxisRef = { type: 'axis'; axis: 'x' | 'y' | 'y2' | 'x2'; path?: string };
type SeriesRef = { type: 'series'; series: string | null; path?: string };
type MarkRef = { type: 'mark'; key: string; series?: string; facetInstance?: string; path?: string };
```

Clicking an axis selects it. The x and y axes emit `/encoding/x/axis` and `/encoding/y/axis`. The right and top axes of a layered chart have no path. Series and mark refs use `/encoding/color` when color is encoded, otherwise `/mark`. An unnamed series has `series: null` on a series ref. A mark ref names its `series` when a color field groups the marks. The other variants identify annotations, chrome, legends, legend entries and table columns.

A mark's `key` is its SVG `data-key`, also available as `MarkFocusEvent.key`. OpenChart derives it from encoded row values. A grouped bar uses the series and category, for example `Solar|2023`. For scatter points, set `encoding.key` to a unique ID field to keep the key stable when positions change. Duplicate keys get numbered in order, so reordering those rows can change which one a key identifies.

Use `chart.select(elementRef.mark(key, facetInstance))` with either `markSelection` setting. The key and facet panel identify the mark. Omit `facetInstance` to select the first match. An unknown key leaves the selection alone. An update keeps the selection as long as the key exists in that panel. Use `onMarkClick` for the row and `onSelect` for the ref.

For axes and series, use `elementRef.axis(axis, path?)` and `elementRef.series(series, path?)`. [`chart.select(ref, options?)`](./vanilla.md#interaction-and-placement) focuses the SVG unless you pass `{ focus: false }`. [`selectionColor`](./vanilla.md#mountoptions) sets the outline color.

Tab steps through chart text, annotations, the legend and axes. It skips marks and series. At either end, Tab or Shift+Tab resumes browser navigation, even when a link or legend entry has focus. Enter and Delete have no effect on a selected mark, series or axis. Dragging a selected mark emits no edit.

### MarkEvent

A click near a line or area selects the closest series in select or edit mode. The reader overlay snaps to the nearest x value and checks up to 18 chart pixels above and below the pointer, even during the entrance animation. A nearby series takes priority over an area fill under the pointer. Clicking empty space beyond that distance clears the selection.

Hover uses the same rule. An isolated point reports its own row. `onMarkHover` fires once when the mouse enters a mark. Moving to another mark fires `onMarkLeave` before the next `onMarkHover`. Moving out of reach fires `onMarkLeave` once.

Updating the chart from a hover callback is safe: the mark stays hovered as long as the update keeps its key. An update that removes it fires `onMarkLeave` after the chart redraws. `destroy()` fires it too.

| Field      | Type                       | Description                                                                                      |
| ---------- | -------------------------- | ------------------------------------------------------------------------------------------------ |
| `datum`    | `DataRow`                  | The data row associated with the mark. For line/area marks, this is the first row of the series. |
| `series`   | `string \| undefined`      | The mark's value in the color field (or a colorless line's dash field), or `''` for a row without one. `undefined` when neither groups the marks. |
| `position` | `{ x: number, y: number }` | Click/hover position relative to the chart container.                                            |
| `event`    | `MouseEvent`               | The raw browser MouseEvent.                                                                      |

### MarkFocusEvent

| Field | Type | Description |
| --- | --- | --- |
| `datum` | `DataRow` | Data row associated with the focused mark. |
| `series` | `string \| undefined` | The same value as `MarkEvent.series`. |
| `key` | `string` | For individual SVG marks, the [key used for selection](#elementref). |
| `description` | `string \| undefined` | The navigated element's current `aria-label`: authored description when supplied, otherwise its generated mark label. Undefined only when that element has no label. |
| `element` | `SVGElement` | Navigated element selected by `data-mark-id`; it may be a wrapper `<g>` for bar, line or area marks rather than the inner data shape. |
| `event` | `FocusEvent \| KeyboardEvent` | Event that moved focus; not a `MouseEvent`. |

Use `onMarkFocus` to update a host-owned live region; see the [accessibility example](../accessibility.md#keyboard-inspection-and-host-announcements).

### Table event handlers

| Handler | Vue | Svelte | Payload | When it fires |
| --- | --- | --- | --- | --- |
| `onRowClick` | `@row-click` | `onrowclick` | `Record<string, unknown>` | The reader clicks a table row. |
| `onSortChange` | `@update:sort` | `onsortchange` | `SortState \| null` | The sort changes. Framework `DataTable` only. |
| `onSearchChange` | `@update:search` | `onsearchchange` | `string` | The search query changes. Framework `DataTable` only. |
| `onPageChange` | `@update:page` | `onpagechange` | `number` | The page changes. Framework `DataTable` only. |
| `onStateChange` | none | none | `TableState` | Any of sort, search or page changes. Vanilla `createTable` only. |

The Vue `update:` events pair with the `sort`, `search` and `page` props, so `v-model:sort` works. See [Table state](./table-state.md) for controlled tables.

### Interaction mode

The `interaction` mount option (and wrapper prop) sets what a reader can do with
chart elements:

| Mode | Selection | Edit gestures (drag, nudge, delete, text) | Arrow keys |
| --- | --- | --- | --- |
| `'read'` | None | None | Reader data navigation |
| `'select'` | Click and Tab; `onSelect`/`onDeselect` fire | None | Reader data navigation |
| `'edit'` | Click and Tab | All, emitted through `onEdit` | Nudge the selection |

When `interaction` is omitted on a vanilla mount it is inferred once: an `onEdit` handler
gives `'edit'`, otherwise `onSelect`/`onDeselect` give `'select'`, otherwise
`'read'`. Selection callbacks alone never enable text editing. Call
`chart.setInteraction(mode)` to switch a mounted chart in place; `getInteraction()`
returns its current mode. Framework components also update the inferred mode when
these handlers are added or removed, without recreating the chart.

```tsx
<Chart spec={spec} interaction="edit" onEdit={persist} />
```

Vue uses `:interaction="'edit'"`, Svelte uses `interaction="edit"`. Every
`ElementRef` passed to `onSelect`, `onDeselect` and `onAnnotationClick`, or
returned by `getSelectedElement()`, can carry a JSON Pointer `path` (`/chrome/<key>`
for chrome, `/legend` for the legend and its entries); the y2 axis has none. `chart.isTextEditing` is
true while the inline text editor is open.

### Persisting edits

In edit mode, `onEdit` receives one `EditTransaction` per committed gesture.
Apply it atomically with `applyEditTransaction` from core, persist the returned
spec, and retain the inverse for undo. A rejected transaction leaves the original
unchanged. Do not persist transient selection, note emphasis, or legend visibility
as gesture edits. Cancelled pointer gestures emit nothing. Set `revision` (a mount
option and component prop) to have it stamped on each emitted transaction.

React uses `onEdit`, Vue uses `@edit`, and Svelte uses `onedit`. The former
`onEditTransaction` and element-edit callbacks are removed. See the complete
[persistence example and keyboard contract](../migrating-v9.md#editing-and-keyboard-navigation).

## Patterns

### Chart mark events

Handle clicks on data marks (bars, points, lines, arcs). All three frameworks expose the same event handlers:

**React:**

```tsx
<Chart
  spec={spec}
  onMarkClick={(event) => console.log(event.datum)}
  onMarkHover={(event) => setHighlighted(event.datum)}
  onMarkLeave={() => setHighlighted(null)}
/>
```

**Vue:**

```vue
<Chart
  :spec="spec"
  @mark-click="(event) => console.log(event.datum)"
  @mark-hover="(event) => highlighted = event.datum"
  @mark-leave="() => highlighted = null"
/>
```

**Svelte:**

```svelte
<Chart
  {spec}
  onmarkclick={(event) => console.log(event.datum)}
  onmarkhover={(event) => highlighted = event.datum}
  onmarkleave={() => highlighted = null}
/>
```

### Click-to-drill-down pattern

```tsx
import { useState, useMemo } from "react";
import { Chart } from "@opendata-ai/openchart-react";
import type { MarkEvent, ChartSpec } from "@opendata-ai/openchart-core";

interface SalesData {
  region: string;
  city?: string;
  revenue: number;
}

function DrillDownChart({ data }: { data: SalesData[] }) {
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);

  const spec = useMemo((): ChartSpec => {
    if (selectedRegion) {
      // Drilled-down view: cities within the selected region
      const cityData = data.filter(
        (d) => d.region === selectedRegion && d.city,
      );
      return {
        mark: "bar",
        data: cityData,
        encoding: {
          x: { field: "revenue", type: "quantitative" },
          y: { field: "city", type: "nominal" },
        },
        chrome: {
          title: `Revenue: ${selectedRegion}`,
          subtitle: "Click a bar for details. Press back to return.",
        },
      };
    }

    // Top-level view: revenue by region
    const regionData = data.filter((d) => !d.city);
    return {
      mark: "bar",
      data: regionData,
      encoding: {
        x: { field: "revenue", type: "quantitative" },
        y: { field: "region", type: "nominal" },
      },
      chrome: {
        title: "Revenue by region",
        subtitle: "Click a bar to drill down",
      },
    };
  }, [data, selectedRegion]);

  const handleClick = (event: MarkEvent) => {
    if (!selectedRegion) {
      setSelectedRegion(event.datum.region as string);
    }
  };

  return (
    <div>
      {selectedRegion && (
        <button onClick={() => setSelectedRegion(null)}>Back to regions</button>
      )}
      <div style={{ width: "100%", height: 400 }}>
        <Chart spec={spec} onMarkClick={handleClick} />
      </div>
    </div>
  );
}
```

### Legend toggle

Legend entries are interactive by default. Clicking a legend swatch hides/shows the corresponding series. To react to these toggles:

```tsx
<Chart
  spec={spec}
  onLegendToggle={(series, visible) => {
    console.log(`${series} is now ${visible ? "visible" : "hidden"}`);
  }}
/>
```

A click triggers a full recompile through the engine's `hiddenSeries` filter. The y-axis rebalances to the visible series, endpoint labels and series-bound chrome refresh, the color scale stays locked to the original palette indices (visible series don't shift colors), and text annotations are suppressed while any series is hidden (range and refline annotations remain since they anchor to constant axis values). Toggling off the last visible series is a no-op rather than producing an empty chart. The callback fires with the post-toggle visible state so external UI can mirror it.

### Annotation click

```tsx
<Chart
  spec={spec}
  onAnnotationClick={(annotation, event) => {
    // Open a detail panel for the clicked annotation
    if (annotation.type === "text") {
      showDetailPanel(annotation.label);
    }
  }}
/>
```
