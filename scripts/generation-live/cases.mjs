/**
 * Chart requests with the rows a host would hold, a response in the compact format and the values
 * the finished chart must plot. The offline test decodes `response`, which was written by hand.
 * The live checks send `prompt` to a provider and hold its own response to the same values.
 */

/** The rows of recipe 10 in docs/agent-patterns.md. */
const revenueRows = [
  { region: 'West', revenue: 42000 },
  { region: 'West', revenue: 38000 },
  { region: 'East', revenue: 55000 },
  { region: 'East', revenue: 48000 },
  { region: 'Central', revenue: 31000 },
  { region: 'Central', revenue: 29000 },
];
const revenueFields = [
  { name: 'region', type: 'nominal' },
  { name: 'revenue', type: 'quantitative' },
];

const orderRows = [
  { month: '2024-01-01', region: 'West', channel: 'Online', returned: false, revenue: 40 },
  { month: '2024-01-01', region: 'West', channel: 'Store', returned: true, revenue: 25 },
  { month: '2024-02-01', region: 'West', channel: 'Store', returned: false, revenue: 30 },
  { month: '2024-01-01', region: 'East', channel: 'Online', returned: true, revenue: 60 },
  { month: '2024-02-01', region: 'East', channel: 'Store', returned: true, revenue: 15 },
];
const orderFields = [
  { name: 'month', type: 'temporal' },
  { name: 'region', type: 'nominal' },
  { name: 'channel', type: 'nominal' },
  { name: 'returned', type: 'nominal' },
  { name: 'revenue', type: 'quantitative' },
];

const region = { role: 'category', field: 'region', axis: 'default' };
const revenue = { role: 'value', field: 'revenue', aggregate: 'sum', axis: 'default' };
const none = { split: 'none' };

/**
 * `plotted` lists the values of each mark in any order. `encoding` lists the values an option may
 * have on the measure, category or color channel, where null is not the same as undefined. A case
 * with neither must be declined.
 */
export const CASES = [
  {
    id: 'revenue-by-region',
    prompt: 'Show total revenue by region as a bar chart.',
    fields: revenueFields,
    rows: revenueRows,
    response: {
      chart: {
        mark: 'bar', title: 'East leads in total revenue',
        x: { ...revenue, stack: 'unset' }, y: region, color: none, filter: [],
      },
    },
    plotted: [['West', 80000], ['East', 103000], ['Central', 60000]],
  },
  {
    id: 'grouped-bars',
    prompt: 'Compare total revenue by region, with a separate bar for each channel side by side.',
    fields: orderFields,
    rows: orderRows,
    response: {
      chart: {
        mark: 'bar', title: 'Revenue by region and channel',
        x: region, y: { ...revenue, stack: 'null' },
        color: { split: 'series', field: 'channel', legend: 'default' }, filter: [],
      },
    },
    plotted: [['West', 'Online', 40], ['West', 'Store', 55], ['East', 'Online', 60], ['East', 'Store', 15]],
    encoding: { measure: { stack: [null, 'group'] } },
  },
  {
    id: 'stacked-without-guides',
    prompt:
      'Stack total revenue by region, one color per channel, with the default stacking. Hide the revenue axis and the color legend.',
    fields: orderFields,
    rows: orderRows,
    response: {
      chart: {
        mark: 'bar', title: 'Revenue by region',
        x: region, y: { ...revenue, axis: 'hidden', stack: 'unset' },
        color: { split: 'series', field: 'channel', legend: 'hidden' }, filter: [],
      },
    },
    plotted: [['West', 'Online', 40], ['West', 'Store', 55], ['East', 'Online', 60], ['East', 'Store', 15]],
    encoding: {
      measure: { stack: [undefined, 'zero'], axis: [false] },
      category: { axis: [undefined] },
      color: { legend: [null] },
    },
  },
  {
    id: 'nested-filter',
    prompt:
      'Show total revenue by region as bars. Count an order only if it was sold online or was not returned.',
    fields: orderFields,
    rows: orderRows,
    response: {
      chart: {
        mark: 'bar', title: 'Revenue from online or kept orders',
        x: region, y: { ...revenue, stack: 'unset' }, color: none,
        filter: [
          { op: 'or', id: 'g1', parent: 'root' },
          { op: 'equal', field: 'channel', value: 'Online', parent: 'g1' },
          { op: 'not', id: 'g2', parent: 'g1' },
          { op: 'equal', field: 'returned', value: true, parent: 'g2' },
        ],
      },
    },
    plotted: [['West', 70], ['East', 60]],
  },
  {
    id: 'count',
    prompt: 'How many orders did each region have? Use bars.',
    fields: orderFields,
    rows: orderRows,
    response: {
      chart: {
        mark: 'bar', title: 'Orders by region',
        x: region, y: { role: 'count', axis: 'default', stack: 'unset' }, color: none, filter: [],
      },
    },
    plotted: [['West', 3], ['East', 2]],
  },
  {
    id: 'layered-marks',
    prompt:
      'In one chart, draw revenue by month as bars and the number of orders as a line on a second axis.',
    fields: orderFields,
    rows: orderRows,
    response: {
      chart: { mark: 'unsupported', reason: 'Bars and a line on a second axis need two layers.' },
    },
  },
];
