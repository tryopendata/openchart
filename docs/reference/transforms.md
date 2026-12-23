---
title: "Transforms"
description: "The filter, bin, calculate, timeUnit, aggregate, joinaggregate, fold, window and density transforms."
section: spec
order: 7
---

# Transforms

`transform` reshapes rows inside the spec before they are drawn: filter them, bin values, aggregate groups, fold a wide table into a long one or compute running totals. Use it when the rows you have aren't the rows the chart needs.

See it: [Transforms](https://openchart.steamfield.io/docs/the-spec/transforms/), [Histogram](https://openchart.steamfield.io/docs/distribution/histogram/) and [Density](https://openchart.steamfield.io/docs/distribution/density/).

## Transforms

`transform` is an ordered array run against the data before scales and layout. Each entry produces a new array that feeds the next. Check each field against the columns available at that step. `aggregate` and `density` retain only grouping columns and their outputs. `fold` replaces the folded fields with a key and value. `joinaggregate` and `window` keep the input columns. Sibling operations in one step read the same input.

OpenChart supports the following subset of [Vega-Lite transforms](https://vega.github.io/vega-lite/docs/transform.html). Use structured predicates such as `{ filter: { field: "status", equal: "open" } }`. String expressions are unsupported.

| Transform | Shape | What it does |
| --------- | ----- | ------------ |
| `filter` | `{ filter: Predicate }` | Keeps rows matching a predicate (field/op/value, or a relative time reference). |
| `bin` | `{ bin: true \| BinParams, field, as }` | Buckets a quantitative field. `BinParams` is `{ maxbins, step, nice, extent }`. `as` takes a string for the bin start, or `[start, end]` for both edges. |
| `calculate` | `{ calculate: { op, field, field2? \| value? }, as }` | Arithmetic between two fields or a field and a constant. |
| `timeUnit` | `{ timeUnit, field, as, week?, utc?, output? }` | Truncates a temporal field to a unit (year, month, week, day...). See [weeks](#weeks) for `week`. |
| `aggregate` | `{ aggregate: [{ op, field, as }], groupby }` | Collapses each group to one row. Ops: `count`, `sum`, `mean`, `median`, `min`, `max`, `variancep`, `stdevp`, `sampleVariance`, `sampleStdev`, `variance`, `stdev`, `distinct`, `q1`, `q3`. |
| `joinaggregate` | `{ joinaggregate: [{ op, field, as }], groupby }` | Same ops, but keeps every row and writes the group's summary onto each. This is what expresses "this row's share of its group's total". |
| `fold` | `{ fold: [fields], as }` | Wide to long: one row per (row, field) pair. |
| `window` | `{ window: [{ op, field, as }], groupby, sort, frame }` | Running/ordered computations over a moving frame. |
| `downsample` | `{ downsample: { points, x, y, groupby? } }` | Thins a series to a target of at least three points. |
| `density` | `{ density, groupby?, bandwidth?, extent?, cumulative?, counts?, steps?, as? }` | Gaussian kernel density estimate. Replaces the rows with one row per evaluation point per group, defaulting to fields `value` and `density`. Groups share one extent so the curves are comparable. |

For `lag`, `lead`, `diff` and `pct_change`, `offset` must be a nonnegative safe integer. It defaults to 1. Zero selects the current row. A position outside the group gives `null`, as does a percentage change with a zero denominator. Window frame bounds can be signed.

Encoding bins and time units run after the transform array. A histogram can use a calculated column. If a transform needs the bin edges, add an earlier explicit bin and name both outputs. The compiler chooses unused names for automatic outputs, so avoid referring to generated aliases.

For `aggregate` and `joinaggregate`, choose a [population or sample statistic](#population-and-sample-spread) by name. All ops except `count` and `distinct` skip missing and nonnumeric values and return `null` for a group with no valid values.

For `timeUnit`, an unset `utc` defaults to true when every usable value of the field is date-only ISO text (`2024`, `2024-03`, or `2024-03-15`), matching the temporal axis. Null, blank and unparseable text values are ignored for this test. Datetimes, Date objects and numbers use local time by default. Set `utc: false` for local time or `utc: true` for UTC explicitly.

Linear bins start at the minimum of the data or the supplied `extent`. OpenChart rounds the computed width to a multiple of 1, 2 or 5 times a power of ten. Set `nice: true` to also align the boundaries to multiples of that width. With a minimum of 20 and `step: 50`, the first bin spans 20 to 70 by default and 0 to 50 with `nice: true`. Each bin includes its lower edge and excludes its upper edge. Set `nice: false` to use the exact computed width from the minimum. An explicit `step` always sets the width.

A histogram is a bin plus a count aggregate, which is what `mark: 'histogram'` desugars to:

```ts
transform: [
  { bin: { maxbins: 24 }, field: "amount", as: ["bin_amount", "bin_amount_end"] },
  { aggregate: [{ op: "count", field: "amount", as: "frequency" }], groupby: ["bin_amount", "bin_amount_end"] },
];
```

Carrying both bin edges matters: the end edge goes to `x2`, which is what puts the bars on a continuous axis instead of one equal-width slot per bin.

## Weeks

A weekly total depends on which day starts the week, so choose the convention before you group. Changing a tick label afterwards leaves rows in the wrong week. Set `week` on a `timeUnit` step whose unit is `week` or `yearweek`:

| `week` | Weeks start on | Week 1 | Early January |
| ------ | -------------- | ------ | ------------- |
| `"iso"` | Monday | Holds the year's first Thursday | Can belong to week 52 or 53 of the previous year |
| `"sunday"` | Sunday | Starts on the first Sunday of the calendar year | Days before that Sunday are week 0 |

The same dates land in different weeks. `start` is the value with `output: "start"`:

| Date | `iso` | `iso` start | `sunday` | `sunday` start |
| ---- | ----- | ----------- | -------- | -------------- |
| 2020-12-28 | `2020-W53` | 2020-12-28 | `2020-W52` | 2020-12-27 |
| 2021-01-01 | `2020-W53` | 2020-12-28 | `2021-W00` | 2020-12-27 |
| 2021-01-03 | `2020-W53` | 2020-12-28 | `2021-W01` | 2021-01-03 |
| 2021-01-04 | `2021-W01` | 2021-01-04 | `2021-W01` | 2021-01-03 |

Under `"sunday"`, a label and a start can group rows differently at New Year. The first two dates above share the start 2020-12-27, but their labels split the week between `2020-W52` and `2021-W00`. Group by the start for seven-day totals.

To total revenue by week, extract the week first and aggregate second:

```ts
transform: [
  { timeUnit: "yearweek", field: "date", as: "week_start", week: "sunday", output: "start" },
  { aggregate: [{ op: "sum", field: "revenue", as: "total" }], groupby: ["week_start"] },
],
encoding: {
  x: { field: "week_start", type: "temporal" },
  y: { field: "total", type: "quantitative" },
}
```

The object form of the channel shorthand draws the same bars:

```ts
encoding: {
  x: { field: "date", type: "temporal", timeUnit: { unit: "yearweek", week: "sunday", output: "start" } },
  y: { field: "revenue", type: "quantitative", aggregate: "sum" },
}
```

Weekly ticks on a time axis always fall on Sundays. For ISO weeks, use the labels, or list the Mondays in `axis.values`.

`week` doesn't affect how a date is read. `utc` still decides which calendar day a timestamp falls on, and the convention then applies to that day.

Without `week`, weeks are ISO weeks, with one exception kept for existing charts: the `week` unit in local time can be one higher than the ISO number where the clocks change during the year, as in Sydney in winter 2021. Set `week: "iso"` for ISO numbers everywhere. Vega-Lite's `week` unit counts from the first Sunday, which is `week: "sunday"` here.

## Population and sample spread

Use `variancep` and `stdevp` when the rows are the whole population: every state, every month of the year. Use `sampleVariance` and `sampleStdev` when the rows are a sample of something larger. The population forms divide the squared deviations by the number of valid values n, and the sample forms divide by n − 1.

| Op | Divides by | For 100 and 200 | One valid value |
| -- | ---------- | --------------- | --------------- |
| `variancep` | n | 2,500 | 0 |
| `stdevp` | n | 50 | 0 |
| `sampleVariance` | n − 1 | 5,000 | `null` |
| `sampleStdev` | n − 1 | about 70.71 | `null` |

The same names work in a transform, in `encoding.y.aggregate` and in a sort:

```ts
transform: [
  { aggregate: [{ op: "sampleStdev", field: "score", as: "spread" }], groupby: ["team"] },
];
```

```ts
x: { field: "team", type: "nominal", sort: { field: "score", op: "sampleStdev", order: "descending" } }
```

The choice can change a ranking when group sizes differ, because dividing by n − 1 raises a small group more than a large one.

A sample statistic needs two values, so a group with one is `null`. It draws no mark. A sort places it after every measured group in both directions, and several of them keep the order of the data. Later steps treat it as unknown: a `calculate` on it gives `null`, a window `sum` or `cumsum` is `null` until a measured value enters it, and `lt`, `lte`, `gt`, `gte` and `range` tests leave it out, inside `not` as well. A measured zero, from equal values, still draws and sorts as zero.

### Rewrite variance and stdev

`variance` and `stdev` are the population statistics and keep that meaning. In [Vega-Lite](https://vega.github.io/vega-lite/docs/aggregate.html#ops) the same two names mean the sample statistics, so check where a spec came from before choosing a replacement.

| Spec written for | Replace | With |
| ---------------- | ------- | ---- |
| OpenChart | `variance` | `variancep` |
| OpenChart | `stdev` | `stdevp` |
| Vega-Lite | `variance` | `sampleVariance` |
| Vega-Lite | `stdev` | `sampleStdev` |
| Vega-Lite | `variancep`, `stdevp` | No change |

The two OpenChart rows keep the chart's values, order and generated labels ("Variance of score", "Stdev of score"). The sample ops are labeled "Sample variance of score" and "Sample stdev of score".
