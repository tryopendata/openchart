/** One corpus for client type checks, JSON Schema, validation and rendering. */
import type { ChartInput, LayerInput, VizInput } from '@opendata-ai/openchart-core';
import {
  isChartSpec,
  isLayerSpec,
  isRaceSpec,
  isEncodingChannel,
} from '@opendata-ai/openchart-core';
import {
  compileLayer,
  type InspectedChart,
  type InspectedNode,
  inspectSpec,
  validateSpec,
} from '@opendata-ai/openchart-engine';
const rows = [
  { region: 'East', v: 6 },
  { region: 'West', v: 2 },
  { region: 'West', v: 3 },
];
const data = { values: rows };
const x = { field: 'region' } as const;
const y = { field: 'v' } as const;
const encoding = { x, y };
type Row = (typeof rows)[number];
export const charts = [
  { data, mark: 'bar', encoding },
  { data: rows, mark: 'bar', encoding: { x, y: { aggregate: 'count' } } },
  { data, mark: 'bar', encoding: { x, y: { ...y, aggregate: 'sum' } } },
  { data, mark: 'point', encoding: { x, y, facet: { field: 'region' } } },
  {
    data,
    mark: 'point',
    transform: [{ calculate: { op: '*', field: 'v', value: 2 }, as: 'twice' }],
    encoding: { x, y: { field: 'twice' } },
  },
  { data, mark: { type: 'density', steps: 20 }, encoding: { x: y, y: { axis: false } } },
] satisfies ChartInput<Row>[];
export const layers = [
  { data, encoding, layer: [{ layer: [{ mark: 'point' }] }] },
  {
    data,
    encoding: { x },
    layer: [{ encoding: { y: { aggregate: 'count' } }, layer: [{ mark: 'bar' }] }],
  },
] satisfies LayerInput<Row>[];
export const malformed = [
  // @ts-expect-error Standalone charts require rows.
  { mark: 'bar', encoding },
  // @ts-expect-error A wrapper accepts only values.
  { mark: 'point', data: { values: rows, url: 'remote' }, encoding },
  // @ts-expect-error Count is the only fieldless aggregate.
  { data, mark: 'bar', encoding: { x, y: { aggregate: 'sum' } } },
  // @ts-expect-error Unknown mark.
  { data, mark: 'column', encoding },
  // @ts-expect-error Order belongs to area marks.
  { data, mark: 'line', encoding: { x, y, order: y } },
] satisfies VizInput[];
export const semantic = [
  { data, mark: 'bar', encoding: { x, y: { field: 'missing' } } },
] satisfies ChartInput[];
// @ts-expect-error A typed row without transforms has no such key.
const typo: ChartInput<Row> = { data, mark: 'bar', encoding: { x, y: { field: 'typo' } } };
export function inspect(input: unknown) {
  const result = validateSpec(input);
  const errors = result.errors;
  // @ts-expect-error Validated input is not a canonical projection.
  void result.normalized;
  if (!result.valid) return errors;
  const doc = result.spec;
  if (isChartSpec(doc)) {
    // @ts-expect-error A row wrapper is still possible.
    doc.data.map(String);
    if (isEncodingChannel(doc.encoding.color)) {
      // @ts-expect-error Inferred channel types are optional.
      doc.encoding.color.type.toUpperCase();
    }
    return (Array.isArray(doc.data) ? doc.data : doc.data.values).map((row) => row.v);
  }
  if (isLayerSpec(doc)) {
    const child = doc.layer[0];
    // @ts-expect-error A child can inherit its entire encoding.
    void child.encoding.x;
    return compileLayer(doc, { width: 480, height: 320 });
  }
  if (isRaceSpec(doc)) return doc.data.map((row) => row.v);
  return doc.type;
}

/** Find the pointer to edit for a chart's y field, and the source of that column. */
export function yFieldSources(input: unknown) {
  // @ts-expect-error A width picks its own breakpoint.
  void inspectSpec(input, { width: 360, breakpoint: 'compact' });
  const result = inspectSpec(input, { breakpoint: 'compact' });
  // @ts-expect-error An invalid document has no tree.
  void result.root.kind;
  if (!result.valid) return result.errors.map((error) => error.path);
  const charts = (node: InspectedNode): InspectedChart[] =>
    node.kind === 'chart' ? [node] : node.children.flatMap(charts);
  return charts(result.root).map(({ channels, fields, mark }) => {
    // @ts-expect-error The tree is readonly.
    mark.authored = 'bar';
    const y = channels.y;
    const column = fields.find(({ field }) => field === y?.definition.field);
    // @ts-expect-error A channel has an origin only for the properties it resolves.
    void y?.origins['/field'].pointer;
    return [y?.origins['/field']?.pointer, column?.pointer, ...(column?.inputs ?? [])];
  });
}
