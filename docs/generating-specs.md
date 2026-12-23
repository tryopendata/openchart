---
title: "Generating specs"
description: "Let a model choose fields, attach trusted rows in your application and check the resulting OpenChart spec before drawing it."
section: agents
order: 1
---

# Generating OpenChart specs with an LLM

If your application already has the data, give the model a list of fields it can use. Keep the rows in your application. This lets you check the model's choices before it can change a number or invent a column.

## Build a chart with host-owned rows

Suppose the user asks for sales by team, split by store. The model can choose `sales` or `orders` as the measure. The host owns the grouping, the calculation and the data. Save this example as `sales.mjs` and run `node sales.mjs` with `@opendata-ai/openchart-core` and `@opendata-ai/openchart-engine` installed.

```js
import { isChartSpec } from '@opendata-ai/openchart-core';
import { compileChart, validateSpec } from '@opendata-ai/openchart-engine';

const rows = [
  { team: 'Blue', store: 'North', sales: 40, orders: 2 },
  { team: 'Blue', store: 'North', sales: null, orders: 1 },
  { team: 'Blue', store: 'South', sales: 35, orders: 4 },
  { team: 'Gold', store: 'North', sales: 55, orders: 3 },
];
const measures = ['sales', 'orders'];
const choiceSchema = { type: 'string', enum: measures };

function byTeam(choice) {
  if (!choiceSchema.enum.includes(choice)) {
    throw new TypeError(`Choose a measure from ${measures.join(', ')}.`);
  }
  const validation = validateSpec({
    mark: 'bar',
    data: { values: rows },
    encoding: {
      x: { field: 'team', type: 'nominal' },
      y: {
        field: choice, type: 'quantitative', aggregate: 'sum',
        stack: null, axis: { title: choice },
      },
      color: { field: 'store', type: 'nominal' },
    },
    chrome: { title: `Total ${choice} by team and store` },
  });
  if (!validation.valid) return { errors: validation.errors };
  if (!isChartSpec(validation.spec)) throw new TypeError('Expected a single chart.');
  const layout = compileChart(validation.spec, { width: 640, height: 400 });
  return { spec: validation.spec, table: layout.a11y.dataTableFallback };
}

console.log(byTeam('sales'));
```

Pass the model's parsed choice to `byTeam`. Blue has 40 in reported sales at North and 35 at South. The missing sale stays `null` in the source. For orders, both North rows contribute, for a total of 3. Keep `stack: null` too. It puts the two stores side by side. Removing that null would stack them.

If a provider requires a particular tool schema, test that schema with the provider. Making every optional property nullable and deleting nulls afterward can change a chart. A null channel legend hides that key, for example. Attach trusted rows to a data-stripped `StoredVizSpec` before validation as well.

## Let the model choose the whole chart

`@opendata-ai/openchart-engine/generation` builds a schema from your field names, so the model can also pick the mark, the axes, the filters and the stacking. The rows still stay in your application. Save this as `revenue.mjs`. `response` stands in for the text a model returns.

```js
import { compileChart } from '@opendata-ai/openchart-engine';
import { anthropicFormat, prepareChartGeneration } from '@opendata-ai/openchart-engine/generation';

const rows = [
  { region: 'West', revenue: 42000 },
  { region: 'West', revenue: 38000 },
  { region: 'East', revenue: 55000 },
  { region: 'East', revenue: 48000 },
  { region: 'Central', revenue: 31000 },
  { region: 'Central', revenue: 29000 },
];
const generation = prepareChartGeneration({
  fields: [
    { name: 'region', type: 'nominal' },
    { name: 'revenue', type: 'quantitative' },
  ],
  marks: ['bar', 'line'],
});
if (!generation.ok) throw new TypeError(generation.errors[0].message);

// Send this as output_config.format. For OpenAI, use openAIFormat and text.format.
const format = anthropicFormat(generation.value.schema);
if (!format.ok) throw new TypeError(format.errors[0].message);

const response = `{"chart": {
  "mark": "bar",
  "title": "East leads in total revenue",
  "x": {"role": "category", "field": "region", "axis": "default"},
  "y": {"role": "value", "field": "revenue", "aggregate": "sum", "axis": "default", "stack": "unset"},
  "color": {"split": "none"},
  "filter": []
}}`;

const result = generation.value.decode(JSON.parse(response), rows);
if (!result.ok) console.log(result.errors);
else if (result.value.kind === 'unsupported') console.log(result.value.reason);
else {
  const layout = compileChart(result.value.spec, { width: 640, height: 400 });
  console.log(layout.a11y.dataTableFallback);
}
```

`decode` checks the response against the compact schema, attaches your rows and runs `validateSpec`. On failure, send `errors` back for [one repair](#the-validate-and-repair-loop). A path that starts with `/chart` points into the response. Any other path points into the finished chart, such as `/encoding/y/field`.

The model does not see how the rows store booleans and dates. If a filter compares with `"true"` and the rows hold `true`, or with `"2024-01-01"` and the rows hold `Date` objects or milliseconds, `decode` returns an error that names the stored form. For text spelled another way, such as `"TRUE"`, the error quotes it. A value with no counterpart in the rows is allowed. The format can only write text and booleans here, so store dates as text if the model should filter on them.

The compact schema for these two fields is 6.2 kB as minified JSON, while `chart.schema.json` is 329 kB. It contains your field names, grouped by where they can go, and none of your values. Providers can cache a schema apart from the prompt, so leave out columns whose names are sensitive.

### What the compact format holds

| Choice | Written as |
| --- | --- |
| Position | `category`, `value` with an aggregate or `none`, `count`, or `distinct` |
| Stack, on bars | `unset` leaves `stack` out, `null` writes `stack: null`, and the other words are the [stack values](reference/encoding.md) |
| Axis or color legend | `default` leaves the key out, `hidden` turns the guide off |
| Color | `none`, or `series` with a nominal or ordinal field |
| Filter | A flat list. Each condition names its parent, which is `root` or an earlier `and`, `or` or `not` group. Groups nest up to 32 deep |

Every key is required, so the model has to choose between leaving something out and setting it to null. The two draw different bars when there is a color series.

It covers one bar or line chart. Layers, facets, other marks, axis formats, date ranges and transforms other than filters are outside it. A request for one of these fails in `prepareChartGeneration` with the path of the option. The model can answer `unsupported` with a reason, which `decode` passes on. `encode` writes an existing chart in the compact format for a prompt example or an edit, and returns an error for each part that does not fit. Use the full schema for those charts.

### Provider support

The formats follow each provider's published schema rules as read on 2026-12-23. Live checks have not been run against either provider, so no model is listed as tested.

| Provider | Format | Rules | Default model of the live check | Live result |
| --- | --- | --- | --- | --- |
| Anthropic | `anthropicFormat` | [Schema rules](https://platform.claude.com/docs/en/build-with-claude/structured-outputs/schema-rules) | `claude-opus-5-5` | Not run |
| OpenAI | `openAIFormat` | [Supported schemas](https://developers.openai.com/api/docs/guides/structured-outputs#supported-schemas) | `gpt-6.3-astra` | Not run |

`anthropicFormat` rejects field names that differ only in capitalization, because Claude 5.5 and earlier models can change the case of an enum value. It does so for every model, since the schema does not say which one will read it. `openAIFormat` rejects a field list over OpenAI's size limits. Check the stop reason before you parse a response, since a refusal or a token limit can cut it short.

To run a live check, clone the repository, run `bun install && bun run build`, then use your own key. Each run makes six paid requests and writes the provider, model, date, schema sizes and results to `scripts/generation-live/results/`.

```bash
bun add --no-save @anthropic-ai/sdk openai
ANTHROPIC_API_KEY=... node scripts/generation-live/anthropic.mjs
OPENAI_API_KEY=... node scripts/generation-live/openai.mjs
```

Add `--model <id>` to check another model. Without its key, a check says so and sends nothing.

## The published schema

Use the draft-07 JSON Schema to check document structure. Choose the file that matches the document your host accepts.

| Import from `@opendata-ai/openchart-core` | Document |
| --- | --- |
| `/schema` | Any visualization, including a layer |
| `/schema/chart.schema.json` | A single chart |
| `/schema/table.schema.json` | A table |
| `/schema/sequence.schema.json` | A version 1 sequence companion |

Without a local install, replace `<version>` in `https://unpkg.com/@opendata-ai/openchart-core@<version>/schema/vizspec.schema.json` with the exact version your renderer uses.

## The validate-and-repair loop

1. Call `validateSpec(input)` with the complete document. The engine checks column references, field types and combinations that the schema alone cannot check.
2. On failure, `validation.spec` is `null`. Send the model the `path`, `code`, `message` and `suggestion` from each entry in `validation.errors`. The path is a JSON Pointer into the original document, such as `/encoding/y/field`. Allow one repair, attach the rows again and revalidate. If it still fails, show the errors.
3. On success, `validation.errors` is empty and `validation.spec` is the authored `VizInput`. Narrow the family before reading data. For a chart, read `Array.isArray(spec.data) ? spec.data : spec.data.values`. A layer child can inherit its rows and channels. A race has both `type` and `mark`, so checking for `mark` alone is insufficient.
4. Use `compileChart` for a chart or a whole layer, `compileGraph` for a graph and `compileTable` for a table. Compilation can still fail on the actual values or available space. A valid filter can also leave nothing to draw. Keep the last good view when a replacement fails.

To find which layer, breakpoint patch or transform to change, use [`inspectSpec`](reference/layer-spec.md#inspect-a-document). It returns every leaf with a JSON Pointer for each value. `compile(input).spec` keeps the source rows even when a transform creates a field. On a layer it returns only the first normalized leaf and warns. Read the layout for plotted values.

## Choose the right grammar

| Request | OpenChart input |
| --- | --- |
| Title for any family | `chrome.title` for the figure. Use `encoding.x.axis.title` for an x-axis caption. |
| Strip plot or stems | `point` for individual observations, `lollipop` for a stem from zero. Point size is a radius in pixels. |
| Scatter with a fitted line | `mark: { type: "point", trendline: true }`. The fit uses screen coordinates and defaults to off. |
| Estimate with bounds | [Layer a point on an errorbar](agent-patterns.md#12-estimates-with-intervals) with caller-supplied bounds. |
| Network | [A graph](agent-patterns.md#network-graphs) takes nodes and edges. Use `layout.type: "force"`. |
| Motion across periods | Put timing on [`playback`](agent-patterns.md#13-playback). A timed point needs a stable key. |

OpenChart supports a subset of Vega-Lite. Compare [aggregate](https://vega.github.io/vega-lite/docs/aggregate.html) with [inline measures](reference/encoding.md#aggregateop), [transform](https://vega.github.io/vega-lite/docs/transform.html) with [ordered transforms](reference/transforms.md), [bar](https://vega.github.io/vega-lite/docs/bar.html) with [OpenChart marks](reference/marks.md) and [resolve](https://vega.github.io/vega-lite/docs/resolve.html) with [layer resolution](reference/layer-spec.md).

## Focus on one series

To focus on wind in [recipe 1's multi-series chart](agent-patterns.md#1-trend-over-time), keep the chart unchanged. Save this separate sequence document alongside it.

```json
{
  "version": 1,
  "steps": [
    {
      "id": "wind", "atMs": 1000, "durationMs": 500,
      "spec": {"transform": [{"filter": {"field": "fuel", "equal": "Wind"}}]}
    },
    {"id": "all", "atMs": 3000, "durationMs": 500, "spec": {}}
  ]
}
```

Call `validateSequence(input)` for structure and timing, then `prepareSequence(base, input, { width: 640, height: 400 })` for the chart and its views. Check `ok` on each result. Failures include `diagnostics`. On success, `plan.value.resolveStep('wind')` isolates Wind and the empty step restores Coal, Solar and Wind. See [Chart sequences](chart-sequences.md) for playback controls.

Open a finished visualization in the [playground](https://openchart.steamfield.io/playground/) to inspect its marks and diagnostics. [Playground links](playground-links.md) explains how to share it.
