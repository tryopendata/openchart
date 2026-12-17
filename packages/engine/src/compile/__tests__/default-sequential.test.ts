import type { ChartSpec, GraphEncoding, ScaleType } from '@opendata-ai/openchart-core';
import { adaptTheme, resolveTheme } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart, compileTileMap } from '../../compile';
import { resolveEdgeVisuals, resolveNodeVisuals } from '../../graphs/encoding';
import { computeHeatmapColors } from '../../tables/heatmap';
import { computeChartScales } from '../chart-scales';
import { prepareChartSpec } from '../prepare';

const ocean = ['#eeffff', '#003344'];
const darkOcean = ['#112233', '#88ccdd'];
const config = {
  colors: {
    defaultSequential: 'ocean',
    sequential: { ocean: ocean.map((light, i) => ({ light, dark: darkOcean[i] })) },
  },
};
const spec: ChartSpec = {
  mark: 'bar',
  data: [
    { x: 'a', y: 0 },
    { x: 'b', y: 50 },
    { x: 'c', y: 100 },
  ],
  encoding: {
    x: { field: 'x', type: 'nominal' },
    y: { field: 'y', type: 'quantitative' },
    color: { field: 'y', type: 'quantitative' },
  },
};
const options = { width: 600, height: 400 };

describe('default sequential ramp consumers', () => {
  it.each([
    false,
    true,
  ])('colors a continuous chart scale and legend with the selected ramp (dark: %s)', (dark) => {
    const theme = dark ? adaptTheme(resolveTheme(config)) : resolveTheme(config);
    const expected = dark ? darkOcean : ocean;
    const { chartSpec } = prepareChartSpec(spec, options);
    const { scales } = computeChartScales(chartSpec, { x: 0, y: 0, ...options }, theme, chartSpec);
    expect(scales.color?.scale.range()).toEqual(expected);
    const layout = compileChart(spec, { ...options, theme: config, darkMode: dark });
    if (layout.legend.type !== 'continuous') throw new Error('Expected a continuous legend');
    expect(layout.legend.colorStops).toEqual(expected.map((color, offset) => ({ offset, color })));
    expect(layout.marks.map((mark) => 'fill' in mark && mark.fill)).toEqual([
      dark ? 'rgb(17, 34, 51)' : 'rgb(238, 255, 255)',
      dark ? 'rgb(77, 119, 136)' : 'rgb(119, 153, 162)',
      dark ? 'rgb(136, 204, 221)' : 'rgb(0, 51, 68)',
    ]);
  });

  it.each<ScaleType>([
    'quantile',
    'quantize',
    'threshold',
  ])('uses the selected ramp for %s scales and legends', (type) => {
    const themed = compileChart(
      {
        ...spec,
        theme: config,
        encoding: {
          ...spec.encoding,
          color: { field: 'y', type: 'quantitative', scale: { type } },
        },
      },
      options,
    );
    const expected = compileChart(
      {
        ...spec,
        theme: { colors: { sequential: { blue: ocean } } },
        encoding: {
          ...spec.encoding,
          color: { field: 'y', type: 'quantitative', scale: { type } },
        },
      },
      options,
    );
    expect(themed.marks).toEqual(expected.marks);
    expect(themed.legend).toEqual(expected.legend);
  });

  it('uses the named ramp for graph nodes', () => {
    const theme = resolveTheme(config);
    const nodes = [
      { id: 'a', value: 0 },
      { id: 'b', value: 100 },
    ];
    const edges = [{ source: 'a', target: 'b' }];
    const encoding: GraphEncoding = { nodeColor: { field: 'value', type: 'quantitative' } };
    expect(resolveNodeVisuals(nodes, encoding, edges, theme).map((node) => node.fill)).toEqual([
      'rgb(238, 255, 255)',
      'rgb(0, 51, 68)',
    ]);
  });
  it('uses the named ramp and adjusts its faint end for graph edge contrast', () => {
    const theme = resolveTheme(config);
    const edges = [
      { source: 'a', target: 'b', value: 0 },
      { source: 'b', target: 'a', value: 100 },
    ];
    const encoding: GraphEncoding = { edgeColor: { field: 'value', type: 'quantitative' } };
    expect(resolveEdgeVisuals(edges, encoding, theme).map((edge) => edge.stroke)).toEqual([
      'rgb(140, 151, 151)',
      'rgb(0, 51, 68)',
    ]);
  });
  it('uses the named ramp for table heatmaps', () => {
    const theme = resolveTheme(config);
    const data = [{ value: 0 }, { value: 50 }, { value: 100 }];
    expect(computeHeatmapColors(data, { key: 'value', heatmap: {} }, theme, false)).toEqual(
      computeHeatmapColors(data, { key: 'value', heatmap: { palette: ocean } }, theme, false),
    );
  });

  it.each([
    false,
    true,
  ])('uses the selected ramp for tile colors and legends (dark: %s)', (darkMode) => {
    const layout = compileTileMap(
      { type: 'tilemap', data: { CA: 0, TX: 100 } },
      {
        ...options,
        theme: config,
        darkMode,
      },
    );
    const color = darkMode ? darkOcean[0] : ocean[1];
    expect(layout.tiles.filter((tile) => tile.hasData).map((tile) => tile.fill)).toEqual([
      color,
      color,
    ]);
    if (layout.gradientLegend?.type !== 'gradient')
      throw new Error('Expected tile gradient legend');
    expect(layout.gradientLegend.colorStops.map((stop) => stop.color)).toEqual([
      color,
      color,
      color,
      color,
      color,
    ]);
    const explicit = compileTileMap(
      { type: 'tilemap', data: { CA: 0, TX: 100 }, palette: 'green' },
      {
        ...options,
        theme: config,
        darkMode,
      },
    );
    const baseline = compileTileMap(
      { type: 'tilemap', data: { CA: 0, TX: 100 }, palette: 'green' },
      {
        ...options,
        darkMode,
      },
    );
    expect(explicit.tiles).toEqual(baseline.tiles);
    expect(explicit.gradientLegend).toEqual(baseline.gradientLegend);
  });

  it('keeps explicit schemes and ranges ahead of the default ramp', () => {
    const compile = (theme: typeof config | undefined) =>
      compileChart(
        {
          ...spec,
          encoding: {
            ...spec.encoding,
            color: {
              field: 'y',
              type: 'quantitative',
              scale: { scheme: 'redBlue', range: ['#fff', '#000'] },
            },
          },
        },
        { ...options, theme },
      );
    const actual = compile(config);
    const expected = compile(undefined);
    expect(actual.marks).toEqual(expected.marks);
    expect(actual.legend).toEqual(expected.legend);
  });
});
