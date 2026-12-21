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
| `timeUnit` | `{ timeUnit, field, as }` | Truncates a temporal field to a unit (year, month, week, day...). |
| `aggregate` | `{ aggregate: [{ op, field, as }], groupby }` | Collapses each group to one row. Ops: `count`, `sum`, `mean`, `median`, `min`, `max`, `variance`, `stdev`, `distinct`, `q1`, `q3`. |
| `joinaggregate` | `{ joinaggregate: [{ op, field, as }], groupby }` | Same ops, but keeps every row and writes the group's summary onto each. This is what expresses "this row's share of its group's total". |
| `fold` | `{ fold: [fields], as }` | Wide to long: one row per (row, field) pair. |
| `window` | `{ window: [{ op, field, as }], groupby, sort, frame }` | Running/ordered computations over a moving frame. |
| `downsample` | `{ downsample: { points, x, y, groupby? } }` | Thins a series to a target of at least three points. |
| `density` | `{ density, groupby?, bandwidth?, extent?, cumulative?, counts?, steps?, as? }` | Gaussian kernel density estimate. Replaces the rows with one row per evaluation point per group, defaulting to fields `value` and `density`. Groups share one extent so the curves are comparable. |

For `lag`, `lead`, `diff` and `pct_change`, `offset` must be a nonnegative safe integer. It defaults to 1. Zero selects the current row. A position outside the group gives `null`, as does a percentage change with a zero denominator. Window frame bounds can be signed.

Encoding bins and time units run after the transform array. A histogram can use a calculated column. If a transform needs the bin edges, add an earlier explicit bin and name both outputs. The compiler chooses unused names for automatic outputs, so avoid referring to generated aliases.

For `aggregate` and `joinaggregate`, `variance` and `stdev` describe the population of valid values in each group. The variance divides the sum of squared deviations by the number of valid values. For 100 and 200, the variance is 2,500 and the standard deviation is 50. Both operations return zero for one valid value and `null` for a group with none.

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
