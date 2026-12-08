/**
 * One valid chart spec per rewrite in the engine's `spec-sugar.ts`, written the
 * way a reader coming from Vega-Lite would author it. The check and parity tests
 * use them to prove the playground judges sugar like the compiler does.
 */

const CATEGORY_ROWS = [
  { category: "A", group: "north", value: 3 },
  { category: "B", group: "south", value: 7 },
  { category: "C", group: "north", value: 5 },
];

const DATED_ROWS = [
  { date: "2021-03-01", value: 3 },
  { date: "2022-03-01", value: 7 },
  { date: "2023-03-01", value: 5 },
  { date: "2023-09-01", value: 6 },
];

const BAR_ENCODING = {
  x: { field: "category", type: "nominal" },
  y: { field: "value", type: "quantitative" },
};

/** A named sugar spec: `id` names the rewrite it exercises. */
export type SugarFixture = { id: string; spec: Record<string, unknown> };

/** Every fixture compiles with `compileChart` at 600x400 without throwing. */
export const sugarSpecs: readonly SugarFixture[] = [
  {
    id: "data-values",
    spec: { data: { values: CATEGORY_ROWS }, mark: "bar", encoding: BAR_ENCODING },
  },
  {
    id: "top-level-title-subtitle",
    spec: {
      title: "Sales by category",
      subtitle: "Units sold",
      data: CATEGORY_ROWS,
      mark: "bar",
      encoding: BAR_ENCODING,
    },
  },
  {
    id: "top-level-description",
    spec: {
      description: "Bars of units sold per category.",
      data: CATEGORY_ROWS,
      mark: "bar",
      encoding: BAR_ENCODING,
    },
  },
  {
    id: "color-value-def",
    spec: {
      data: CATEGORY_ROWS,
      mark: "bar",
      encoding: { ...BAR_ENCODING, color: { value: "#c0392b" } },
    },
  },
  {
    id: "legend-null",
    spec: {
      data: CATEGORY_ROWS,
      mark: "bar",
      encoding: { ...BAR_ENCODING, color: { field: "group", type: "nominal", legend: null } },
    },
  },
  {
    id: "axis-null",
    spec: {
      data: CATEGORY_ROWS,
      mark: "bar",
      encoding: { x: { field: "category", type: "nominal", axis: null }, y: BAR_ENCODING.y },
    },
  },
  {
    id: "scale-scheme",
    spec: {
      data: CATEGORY_ROWS,
      mark: "bar",
      encoding: {
        ...BAR_ENCODING,
        color: { field: "group", type: "nominal", scale: { scheme: "category10" } },
      },
    },
  },
  {
    id: "theta-channel",
    spec: {
      data: CATEGORY_ROWS,
      mark: "arc",
      encoding: {
        theta: { field: "value", type: "quantitative" },
        color: { field: "category", type: "nominal" },
      },
    },
  },
  {
    id: "aggregate-count",
    spec: {
      data: CATEGORY_ROWS,
      mark: "bar",
      encoding: {
        x: { field: "group", type: "nominal" },
        y: { aggregate: "count", type: "quantitative" },
      },
    },
  },
  {
    id: "sort-by-value",
    spec: {
      data: CATEGORY_ROWS,
      mark: "bar",
      encoding: { x: { field: "category", type: "nominal", sort: "-y" }, y: BAR_ENCODING.y },
    },
  },
  {
    id: "bin",
    spec: {
      data: CATEGORY_ROWS,
      mark: "bar",
      encoding: {
        x: { field: "value", type: "quantitative", bin: true },
        y: { aggregate: "count", type: "quantitative" },
      },
    },
  },
  {
    id: "time-unit",
    spec: {
      data: DATED_ROWS,
      mark: "line",
      encoding: {
        x: { field: "date", type: "temporal", timeUnit: "year" },
        y: { field: "value", type: "quantitative", aggregate: "sum" },
      },
    },
  },
];
