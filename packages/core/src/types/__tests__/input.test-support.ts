/**
 * Consumer examples checked by core's tsc (which excludes *.test.ts).
 * These declarations only describe calls. Vitest exercises the runtime guards in spec.test.ts.
 */
import { expectTypeOf } from 'vitest';
import {
  type BarListSpec,
  type ChartInput,
  type ChartSpec,
  type DataRow,
  type FieldType,
  type GeoMapSpec,
  type GraphSpec,
  isBarListSpec,
  isChartSpec,
  isEncodingChannel,
  isGeoMapSpec,
  isGraphSpec,
  isLayerSpec,
  isRaceSpec,
  isSankeySpec,
  isTableSpec,
  isTileMapSpec,
  type LayerInput,
  type LayerSpec,
  type RaceSpec,
  type SankeySpec,
  type TableSpec,
  type TileMapSpec,
  type VizInput,
  type VizSpec,
} from '../../index';

type Sale = { region: string; amount: number };
const rows = [{ region: 'West', amount: 120 }];
const data = { values: rows };
const x = { field: 'region' } as const;
const y = { field: 'amount' } as const;
const calculate = { calculate: { op: '*', field: 'amount', value: 2 }, as: 'double' } as const;
declare function accepts<T>(value: T): void;

accepts<ChartInput<Sale>>({
  mark: 'bar',
  data,
  encoding: { x, y: { aggregate: 'count' }, tooltip: [x, y], color: { value: 'red' }, facet: x },
});
accepts<ChartInput<Sale>>({
  mark: 'bar',
  data: rows,
  encoding: { x: { aggregate: 'count' }, y: x },
});
accepts<ChartInput>({
  mark: { type: 'density', bandwidth: 2 },
  data,
  encoding: { x: y, y: { axis: false } },
});
accepts<ChartInput<Sale>>({
  mark: 'line',
  data,
  transform: [calculate],
  encoding: { x, y: { field: 'double' } },
});
accepts<LayerInput<Sale>>({
  data,
  transform: [calculate],
  encoding: { x },
  layer: [{ encoding: { y: { field: 'double' } }, layer: [{ mark: 'line' }, { mark: 'point' }] }],
});
accepts<VizInput>({
  encoding: { order: { field: 'amount' }, x },
  layer: [{ mark: 'area', data, encoding: { y } }],
});
accepts<VizInput<Sale>>({
  mark: 'point',
  data,
  encoding: { x, y, time: y },
} satisfies ChartInput<Sale>);

accepts<ChartInput<Sale>>({
  mark: 'bar',
  data,
  encoding: {
    x,
    y,
    color: { condition: { test: { field: 'region', equal: 'West' }, field: 'region' } },
  },
});

accepts<ChartInput<Sale>>({
  mark: 'bar',
  data,
  transform: [{ timeUnit: 'yearweek', field: 'region', as: 'period', week: 'sunday' }],
  encoding: { x: { field: 'region', timeUnit: { unit: 'yearweek', week: 'iso', utc: true } }, y },
});

type X = typeof x;
type Y = typeof y;
type Rows = typeof data;
type Bar<E> = { mark: 'bar'; data: Rows; encoding: E };
type Line<E> = { mark: 'line'; data: Rows; encoding: E };

expectTypeOf<{ mark: 'line'; encoding: { x: X; y: Y } }>().not.toExtend<ChartInput>();
expectTypeOf<Line<{ x: X }>>().not.toExtend<ChartInput>();
expectTypeOf<{
  mark: { type: 'arc' };
  data: Rows;
  encoding: { color: X };
}>().not.toExtend<ChartInput>();
expectTypeOf<{ mark: 'column'; data: Rows; encoding: { x: X; y: Y } }>().not.toExtend<VizInput>();
type LineOptions = Extract<ChartInput['mark'], { type: 'line' }>;
expectTypeOf<'trendline'>().not.toExtend<keyof LineOptions>();
expectTypeOf<keyof Exclude<ChartInput['data'], DataRow[]>>().toEqualTypeOf<'values'>();
expectTypeOf<
  Bar<{ x: X & { timeUnit: { unit: 'yearweek'; week: 'monday' } }; y: Y }>
>().not.toExtend<ChartInput>();
expectTypeOf<Bar<{ x: X & { timeUnit: { week: 'iso' } }; y: Y }>>().not.toExtend<ChartInput>();
expectTypeOf<Bar<{ x: X; y: { field: 'ammount' } }>>().not.toExtend<ChartInput<Sale>>();
expectTypeOf<{
  data: Rows;
  layer: [{ mark: 'bar'; encoding: { x: { field: 'regoin' } } }];
}>().not.toExtend<LayerInput<Sale>>();
expectTypeOf<Bar<{ x: X; y: Y; facet: X & { type: 'quantitative' } }>>().not.toExtend<ChartInput>();
expectTypeOf<Bar<{ x: X; y: Y; color: { aggregate: 'count' } }>>().not.toExtend<ChartInput>();
expectTypeOf<Bar<{ x: X; y: { aggregate: 'sum' } }>>().not.toExtend<ChartInput>();
expectTypeOf<Line<{ x: X; y: { axis: false } }>>().not.toExtend<ChartInput>();
expectTypeOf<{ type: 'table'; data: Rows; columns: [] }>().not.toExtend<VizInput>();
expectTypeOf<Bar<{ x: X; y: Y & { type: 'money' } }>>().not.toExtend<ChartInput>();
type WrongCondition = { condition: { test: { field: 'region'; equal: 'West' }; field: 'amt' } };
expectTypeOf<Bar<{ x: X; y: Y; color: WrongCondition }>>().not.toExtend<ChartInput<Sale>>();

declare const input: VizInput<Sale>;
if (isChartSpec(input)) {
  accepts<ChartInput<Sale>>(input);
  expectTypeOf<'map'>().not.toExtend<keyof typeof input.data>();
  const source = Array.isArray(input.data) ? input.data : input.data.values;
  accepts<number[]>(source.map((row) => row.amount));
  expectTypeOf<'double'>().not.toExtend<keyof (typeof source)[number]>();
  if (isEncodingChannel(input.encoding.color)) {
    accepts<FieldType | undefined>(input.encoding.color.type);
    expectTypeOf(input.encoding.color.type).not.toExtend<FieldType>();
  }
}
if (isLayerSpec(input)) {
  accepts<LayerInput<Sale>>(input);
  const child = input.layer[0];
  if (isChartSpec(child)) {
    expectTypeOf<undefined>().toExtend<typeof child.encoding>();
    expectTypeOf<undefined>().toExtend<typeof child.data>();
    accepts<string | undefined>(child.encoding?.x?.field);
  } else {
    accepts<unknown[]>(child.layer);
  }
}

declare const canonical: VizSpec;
accepts<VizInput>(canonical);
if (isChartSpec(canonical)) {
  accepts<ChartSpec>(canonical);
  accepts<DataRow[]>(canonical.data.map((row) => row));
  if (isEncodingChannel(canonical.encoding.color))
    accepts<FieldType>(canonical.encoding.color.type);
}
if (isLayerSpec(canonical)) accepts<LayerSpec>(canonical);
if (isRaceSpec(canonical)) accepts<RaceSpec>(canonical);

declare const spec: VizInput;
if (isChartSpec(spec)) {
  expectTypeOf<'map'>().not.toExtend<keyof typeof spec.data>();
}
if (isTableSpec(spec)) accepts<TableSpec>(spec);
if (isGraphSpec(spec)) accepts<GraphSpec>(spec);
if (isSankeySpec(spec)) accepts<SankeySpec>(spec);
if (isTileMapSpec(spec)) accepts<TileMapSpec>(spec);
if (isGeoMapSpec(spec)) accepts<GeoMapSpec>(spec);
if (isBarListSpec(spec)) accepts<BarListSpec>(spec);
if (isRaceSpec(spec)) accepts<RaceSpec>(spec);

declare const raw: Record<string, unknown>;
if (isChartSpec(raw)) expectTypeOf(raw).not.toExtend<ChartInput>();
if (isLayerSpec(raw)) expectTypeOf(raw).not.toExtend<LayerInput>();
if (isRaceSpec(raw)) {
  accepts<'race'>(raw.type);
  expectTypeOf(raw).not.toExtend<RaceSpec>();
}
if (isTableSpec(raw)) expectTypeOf(raw).not.toExtend<TableSpec>();
if (isGraphSpec(raw)) expectTypeOf(raw).not.toExtend<GraphSpec>();
if (isSankeySpec(raw)) expectTypeOf(raw).not.toExtend<SankeySpec>();
if (isTileMapSpec(raw)) expectTypeOf(raw).not.toExtend<TileMapSpec>();
if (isGeoMapSpec(raw)) expectTypeOf(raw).not.toExtend<GeoMapSpec>();
if (isBarListSpec(raw)) expectTypeOf(raw).not.toExtend<BarListSpec>();

accepts<VizInput>(input);
declare const layer: LayerInput<Sale>;
declare const chart: ChartInput<Sale>;
accepts<LayerInput>(layer);
accepts<ChartInput>(chart);

declare const typed: ChartSpec<Sale> | LayerSpec<Sale>;
accepts<VizInput<Sale>>(typed);
if (isChartSpec(typed)) accepts<ChartSpec<Sale>>(typed);
if (isLayerSpec(typed)) accepts<LayerSpec<Sale>>(typed);
if (isLayerSpec(spec)) {
  const child = spec.layer[0];
  if (isLayerSpec(child)) accepts<LayerInput>(child);
  else {
    expectTypeOf<undefined>().toExtend<typeof child.encoding>();
  }
}
if (isRaceSpec(input)) accepts<RaceSpec>(input);
if (isTableSpec(input)) accepts<TableSpec>(input);

accepts<ChartSpec[]>([canonical].filter(isChartSpec));
accepts<ChartInput[]>([spec].filter(isChartSpec));
accepts<LayerSpec[]>([canonical].filter(isLayerSpec));
accepts<RaceSpec[]>([canonical].filter(isRaceSpec));

function sourceRows<TData extends DataRow>(viz: VizInput<TData>): TData[] {
  if (isChartSpec(viz)) {
    accepts<ChartInput<TData>>(viz);
    return Array.isArray(viz.data) ? viz.data : viz.data.values;
  }
  if (isLayerSpec(viz) && viz.data) {
    accepts<LayerInput<TData>>(viz);
    return Array.isArray(viz.data) ? viz.data : viz.data.values;
  }
  return [];
}
accepts<Sale[]>(sourceRows(input));

// @ts-expect-error A race cannot carry wrapped chart data and chart channels.
accepts<VizInput>({ type: 'race', mark: 'bar', data, encoding: { x, y } });
// @ts-expect-error Only points support a time channel.
accepts<ChartInput<Sale>>({ mark: 'line', data, encoding: { x, y, time: x } });
// @ts-expect-error Only an area may declare a leaf order channel.
accepts<LayerInput<Sale>>({ data, layer: [{ mark: 'line', encoding: { x, y, order: x } }] });
declare const incomplete: { type: 'race' | 'table' } | RaceSpec;
if (isRaceSpec(incomplete)) {
  // @ts-expect-error Checking one discriminator cannot prove the rest of a partial branch.
  incomplete.data.map(String);
}
const mixed = { field: 'amount', value: 1 };
if (isEncodingChannel(mixed)) {
  // @ts-expect-error The value shape does not guarantee a field type.
  mixed.type.toUpperCase();
}
function forward<T extends DataRow>(v: VizInput<T>): VizInput {
  return v;
}
accepts<VizInput>(forward(input));
