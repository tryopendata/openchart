/** Documents that cover the ways a channel can be inherited, patched, expanded or generated. */

const data = [
  { team: 'North', day: '2024-01-08', sales: 120, cost: 40, size: 3 },
  { team: 'South', day: '2024-01-15', sales: 80, cost: 30, size: 9 },
  { team: 'North', day: '2024-02-05', sales: 150, cost: 55, size: 5 },
  { team: 'South', day: '2024-02-12', sales: 95, cost: 35, size: 7 },
];
const team = { field: 'team', type: 'nominal' };
const day = { field: 'day', type: 'temporal' };
const sales = { field: 'sales', type: 'quantitative' };
const double = { calculate: { op: '*', field: 'sales', value: 2 }, as: 'double' };

/** A line and points that read a calculated measure through two levels of layers. */
export function nestedLayers() {
  return {
    data: { values: structuredClone(data) },
    encoding: { x: { ...day }, y: { ...sales, axis: { grid: false } } },
    layer: [
      {
        transform: [structuredClone(double)],
        encoding: { y: { field: 'double', type: 'quantitative' } },
        layer: [
          { mark: 'line' },
          {
            mark: { type: 'point', size: 4 },
            transform: [{ filter: { field: 'sales', gt: 90 } }],
            encoding: { color: { field: 'team' } },
          },
        ],
      },
    ],
  };
}

/** Charts and layers by name. Every one compiles at phone, tablet and desktop widths. */
export const DOCUMENTS: Record<string, Record<string, unknown>> = {
  'nested layers': nestedLayers(),
  'inferred types': {
    data,
    mark: 'point',
    encoding: { x: { field: 'sales' }, y: { field: 'cost' }, color: { field: 'team' } },
  },
  'inline sum with a matching tooltip': {
    data,
    mark: 'bar',
    encoding: {
      x: { field: 'team', sort: '-y' },
      y: { aggregate: 'sum', field: 'sales', axis: { title: 'Sales', grid: false } },
      tooltip: [team, { aggregate: 'sum', field: 'sales' }],
    },
  },
  'fieldless count': {
    data,
    mark: 'bar',
    encoding: { x: { aggregate: 'count' }, y: team },
  },
  'binned bar': {
    data,
    mark: 'bar',
    encoding: { x: { field: 'sales', bin: { maxbins: 4 } }, y: { aggregate: 'count' } },
  },
  'normalized histogram': {
    data,
    mark: { type: 'histogram', binCount: 4, normalize: true },
    encoding: { x: { field: 'sales' }, color: team },
  },
  density: { data, mark: 'density', encoding: { x: { field: 'sales' }, color: team } },
  'time units with a tooltip list': {
    data,
    mark: 'line',
    encoding: {
      x: { field: 'day', timeUnit: 'yearmonthdate' },
      y: { field: 'sales' },
      tooltip: [{ field: 'day', timeUnit: 'yearmonth' }, { field: 'sales' }],
    },
  },
  'theta alias': { data, mark: 'arc', encoding: { theta: { field: 'sales' }, color: team } },
  'an arc value under an inherited y': {
    data,
    encoding: { y: sales, color: team },
    layer: [{ mark: 'arc', encoding: { theta: { field: 'cost' } } }],
  },
  'conditions that read other columns': {
    data,
    mark: 'point',
    encoding: {
      x: sales,
      y: { field: 'cost' },
      color: { condition: { test: { field: 'size', gt: 4 }, value: '#c44' }, value: '#999' },
    },
  },
  'constants, schemes and a legend orient': {
    data,
    mark: 'point',
    encoding: {
      x: sales,
      y: { field: 'cost', axis: null },
      size: { value: 80, sizeUnit: 'area' },
      opacity: { value: 0.5 },
      color: {
        field: 'size',
        scale: { scheme: 'blues', reverse: true },
        legend: { orient: 'top' },
      },
    },
  },
  'row facet': {
    data,
    mark: 'point',
    encoding: { x: sales, y: { field: 'cost' }, row: { field: 'team' } },
  },
  'faceted layer': {
    data,
    encoding: { x: day, y: sales, facet: { field: 'team' } },
    layer: [{ mark: 'line' }, { mark: 'point' }],
  },
  'independent y axes': {
    data,
    encoding: { x: team },
    resolve: { scale: { y: 'independent' } },
    layer: [
      { mark: 'bar', encoding: { y: { aggregate: 'sum', field: 'sales' } } },
      { mark: 'point', encoding: { y: { aggregate: 'mean', field: 'cost' } } },
    ],
  },
  'an area order that a line drops': {
    data,
    encoding: { x: day, y: sales, order: { field: 'sales' } },
    layer: [{ mark: 'area' }, { mark: 'line' }],
  },
  'one leaf in a layer': { data, layer: [{ mark: 'bar', encoding: { x: team, y: sales } }] },
  'mirrored bars': {
    data,
    mark: { type: 'bar', mirror: true },
    encoding: { x: sales, y: day, color: team },
  },
  playback: {
    data,
    mark: 'point',
    encoding: {
      x: sales,
      y: { field: 'cost' },
      key: { field: 'team' },
      time: { field: 'day', timeUnit: 'yearmonth' },
    },
  },
  'breakpoint patches': {
    data,
    mark: 'point',
    encoding: {
      x: sales,
      y: { field: 'cost', axis: { grid: false, title: 'Cost' } },
      size: { field: 'size', scale: { range: [2, 8] } },
    },
    overrides: {
      compact: {
        chrome: { title: 'Sales' },
        encoding: {
          y: { field: 'size', axis: { grid: true, tickCount: 3 } },
          size: { sizeUnit: 'area', scale: { range: [10, 90] } },
        },
      },
      medium: { encoding: { x: { field: 'size', scale: { zero: false } } } },
    },
  },
  'a patched field under a bin and an aggregate': {
    data,
    mark: 'bar',
    encoding: { x: { field: 'sales', bin: true }, y: { aggregate: 'sum', field: 'cost' } },
    overrides: { compact: { encoding: { x: { field: 'size' }, y: { field: 'sales' } } } },
  },
  'a fixed width leaf in a layer': {
    data,
    encoding: { x: day, y: sales },
    layer: [
      { mark: 'line' },
      {
        mark: 'point',
        width: 380,
        overrides: { compact: { encoding: { y: { axis: { title: 'Phone' } } } } },
      },
    ],
  },
};
