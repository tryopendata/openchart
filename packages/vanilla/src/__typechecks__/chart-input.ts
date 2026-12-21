/** Check authored and canonical calls against the vanilla public entries. */
import type { ChartSpec, DataRow, LayerSpec, TableSpec } from '@opendata-ai/openchart-core';
import { expectTypeOf } from 'vitest';
import {
  type ChartInput,
  createChart,
  createReader,
  exportSpecSequence,
  type LayerInput,
  type SpecSequenceOptions,
} from '../index';
import { chartSequence } from '../sequence';
import { renderStaticSVG } from '../static';
import { createChartStory } from '../story';

/** A publisher can forward its own row type without losing canonical calls. */
export function canonicalChart<T extends DataRow>(
  host: HTMLElement,
  spec: ChartSpec<T> | LayerSpec<T>,
) {
  const chart = createChart<T>(host, spec);
  chart.update(spec);
  createChart(host, spec);
  createChartStory<T>(host, { spec, steps: [] });
  renderStaticSVG(spec);
}

/** Exercise the authored inputs and prevent specialized families from leaking into the mount. */
export function authoredChart(host: HTMLElement, options: SpecSequenceOptions) {
  type Row = { year: number; amount: number };
  const spec = {
    mark: 'line',
    data: { values: [{ year: 2025, amount: 3 }] },
    encoding: { x: { field: 'year' }, y: { field: 'amount' } },
  } satisfies ChartInput<Row>;
  const layer = {
    data: spec.data,
    encoding: spec.encoding,
    layer: [{ layer: [{ mark: 'line' }] }],
  } satisfies LayerInput<Row>;
  const chart = createChart<Row>(host, spec, {
    sequence: chartSequence({ steps: [] }),
    onMarkClick: (event) => event.datum.amount,
  });
  const highlight = ['A'] as const;
  chart.update(spec, { highlight });
  chart.update(layer, { sequence: null });
  chart.beginManualUpdate(spec);
  createReader(host, chart, layer, (selection) => selection.pinned).update(spec);
  createChartStory(host, { spec: layer, steps: [] });
  renderStaticSVG(layer);
  void exportSpecSequence([spec, layer], options);
  type Update = Parameters<typeof chart.update>[0];
  type Create = Parameters<typeof createChart<Row>>[1];
  const wrongField = { ...spec, encoding: { ...spec.encoding, y: { field: 'cost' as const } } };
  expectTypeOf(wrongField).not.toExtend<Create>();
  expectTypeOf<Omit<typeof spec, 'encoding'>>().not.toExtend<Update>();
  expectTypeOf<TableSpec>().not.toExtend<Update>();
}
