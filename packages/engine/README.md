# @opendata-ai/openchart-engine

Headless compiler for OpenChart. Takes a spec (plain JSON), validates it, and produces a fully resolved layout with computed positions, scales, marks, and accessibility metadata. No DOM dependency.

## Install

```bash
npm install @opendata-ai/openchart-engine@next
```

You typically don't install this directly. The framework packages (`openchart-react`, `openchart-vue`, `openchart-svelte`) and the vanilla adapter include it as a dependency.

## Core API

### compile()

`compile` validates the document and returns its normalized spec and warnings. Invalid documents throw an `INVALID_SPEC` error with field paths in `error.errors`. For layers this inspection helper returns the first normalized leaf and warns about any additional leaves. Use `compileChart` to draw the whole figure.

```typescript
import { compile, migrateSpecV9 } from '@opendata-ai/openchart-engine';

const { spec, warnings } = compile(input);

// Review repairs to a saved v9 document before replacing the original.
const report = migrateSpecV9(savedDocument);
if (report.valid) console.log(report.spec, report.repairs);
else console.log(report.errors);
```

### compileChart()

Compiles a `ChartSpec` into a `ChartLayout` with positioned marks, axes, gridlines, legends, and annotations:

```typescript
import { compileChart } from '@opendata-ai/openchart-engine';

const layout = compileChart(chartSpec, { width: 600, height: 400 });
// layout.marks: positioned line paths, bar rects, arc segments, etc.
// layout.axes: tick positions, labels, format strings
// layout.legend: entries, position, dimensions
// layout.annotations: pixel-positioned annotation elements
// layout.theme: fully resolved theme with all defaults filled
```

### compileTable()

Compiles a `TableSpec` into a `TableLayout` with resolved columns, formatted cells, and visual enhancements:

```typescript
import { compileTable } from '@opendata-ai/openchart-engine';

const layout = compileTable(tableSpec, { width: 600, height: 400 });
```

### compileGraph()

Compiles a `GraphSpec` into a `GraphCompilation` with resolved node/edge visuals and simulation config. Note: the engine doesn't compute node positions. That happens at runtime via a force simulation in the vanilla adapter.

```typescript
import { compileGraph } from '@opendata-ai/openchart-engine';

const compilation = compileGraph(graphSpec, { width: 600, height: 400 });
// compilation.nodes: visual properties (size, color, label) resolved
// compilation.edges: visual properties (width, color) resolved
// compilation.simulationConfig: force parameters for the layout engine
```

### validateSpec()

On success, `result.spec` is the authored `VizInput`. It preserves wrapped rows and inherited channels. On failure, `result.spec` is null and each error includes a path and suggestion.

```typescript
import { validateSpec } from '@opendata-ai/openchart-engine';

const result = validateSpec(spec);
if (!result.valid) {
  for (const error of result.errors) {
    console.log(`${error.path}: ${error.message}`);
    console.log(`  Suggestion: ${error.suggestion}`);
  }
}
```

### prepareChartGeneration()

The `@opendata-ai/openchart-engine/generation` entry builds a compact JSON Schema for one bar or line chart from the field names you allow. A model fills it in, and `decode` attaches your rows and runs `validateSpec`. `anthropicFormat` and `openAIFormat` wrap the schema for each provider without loading an SDK. See [Generating specs](../../docs/generating-specs.md#let-the-model-choose-the-whole-chart).

### normalizeSpec()

Fills in defaults on canonical specs without validation. For authored input with shorthand, use `compile` for inspection or the family compiler for rendering.

```typescript
import { normalizeSpec } from '@opendata-ai/openchart-engine';

const normalized = normalizeSpec(spec);
// All optional fields resolved to their defaults
```

## Chart renderer registry

Use `registerChartRenderer(key, renderer)` to override how an existing mark draws. The compiler selects a `ChartRendererKey` after expanding shorthand and resolving the encoding. Registration cannot add a new mark to the spec grammar. To draw one, expand it into built-in layers as shown in [Custom marks](../../docs/custom-marks.md). Unknown keys and nonfunction renderers throw a `TypeError` at registration. `getChartRenderer(key)` accepts any string and returns the active `ChartRenderer` or `undefined`.

| Authored mark or configuration | Renderer key |
| --- | --- |
| Horizontal `bar` | `bar` |
| Vertical `bar` with nominal, ordinal or temporal x and quantitative y | `bar:vertical` |
| `histogram` or binned `bar` with quantitative x and y and an x2 channel | `bar:binned` |
| `bar` with `mirror: true` | `bar-mirror` |
| `arc` with a positive `innerRadius` | `arc:donut` |
| Other `arc` | `arc` |
| `area` or `density` | `area` |
| `beeswarm`, `calendar`, `circle`, `errorbar`, `line`, `lollipop`, `parliament`, `point`, `range`, `rect`, `rule`, `text`, `tick`, `waffle` | Same as the mark name |

The registry rejects `histogram` and `density` as keys. Overriding `bar:binned` also affects bars with quantitative x, x2 and quantitative y. Ordinal bins use `bar:vertical`. Overriding `area` also affects ordinary areas.

The latest active registration for each key wins. Each call returns its own disposer, even when you register the same function twice. Calling the disposer again is safe. Removing the current override reveals the previous active renderer or the built-in. For example, to recolor vertical bars during a local export, capture the current renderer before registering the override.

```typescript
import { compileChart, getChartRenderer, registerChartRenderer } from '@opendata-ai/openchart-engine';

const draw = getChartRenderer('bar:vertical');
if (!draw) throw new Error('Missing vertical bar renderer');
const dispose = registerChartRenderer('bar:vertical', (...args) =>
  draw(...args).map(mark => mark.type === 'rect' ? { ...mark, fill: '#005588' } : mark),
);
try {
  const layout = compileChart(chartSpec, { width: 600, height: 400 });
  // Use layout.marks here.
} finally {
  dispose();
}
```

Registrations live until disposed or cleared. The deprecated `clearRenderers()` removes every override in the current engine module instance and leaves built-ins intact. Prefer disposing only your own registration. All callers sharing that instance see the same overrides, so never register per-request renderers during server-side rendering. Concurrent requests could use each other's renderers.

## Re-exports

The engine re-exports selected core types. Import spec types directly from `@opendata-ai/openchart-core` for the full set.

## Related docs

- [Architecture](../../docs/architecture.md) for how the compilation pipeline works
- [Spec reference](../../docs/spec-reference.md) for field-by-field type details
