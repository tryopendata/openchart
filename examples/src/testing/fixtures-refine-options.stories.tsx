import type { ChartSpec } from '@opendata-ai/openchart-core';
import { Chart } from '@opendata-ai/openchart-react';
import './testing.css';

export default { title: 'Testing / Fixtures' };

const revenue = [
  { year: '2022', revenue: 120, series: 'Revenue' },
  { year: '2023', revenue: 360, series: 'Revenue' },
  { year: '2024', revenue: 638, series: 'Revenue' },
];

const domainSpec: ChartSpec = {
  animation: false,
  mark: 'line',
  data: revenue,
  encoding: {
    x: { field: 'year', type: 'temporal' },
    y: { field: 'revenue', type: 'quantitative', scale: { domainMin: 0 } },
  },
  chrome: { title: 'Revenue reached 638', subtitle: 'A fixed lower end with a fitted upper end' },
};

const affixesSpec: ChartSpec = {
  ...domainSpec,
  data: [
    ...revenue,
    { year: '2022', revenue: 100, series: 'Comparison' },
    { year: '2023', revenue: 280, series: 'Comparison' },
    { year: '2024', revenue: 500, series: 'Comparison' },
  ],
  encoding: {
    ...domainSpec.encoding,
    color: { field: 'series', type: 'nominal' },
    y: {
      field: 'revenue',
      type: 'quantitative',
      scale: { domainMin: 0 },
      axis: { labelPrefix: '$', labelSuffix: 'bn', format: ',.0f', tickStep: 100 },
    },
  },
  endpointLabels: { prefix: '$', suffix: 'bn', content: 'value', format: ',.0f' },
  chrome: { title: 'Revenue reached $638bn', subtitle: 'Axis, tooltip and endpoint value units' },
};

const highlightSpec: ChartSpec = {
  animation: false,
  mark: 'bar',
  data: [
    { country: 'France', value: 42 },
    { country: 'Germany', value: 64 },
    { country: 'Italy', value: 38 },
    { country: 'Spain', value: 55 },
  ],
  encoding: {
    x: { field: 'value', type: 'quantitative' },
    y: { field: 'country', type: 'nominal' },
    color: {
      field: 'country',
      type: 'nominal',
      highlight: ['Germany', 'Spain'],
      scale: {
        domain: ['France', 'Germany', 'Italy', 'Spain'],
        range: ['#2563eb', '#059669', '#9333ea', '#d97706'],
      },
    },
  },
  labels: { highlightedOnly: true },
  theme: { colors: { muted: '#b8b8c0' } },
  chrome: {
    title: 'Germany and Spain lead',
    subtitle: 'Explicit colors with highlight-only labels',
  },
};

const donutSpec: ChartSpec = {
  animation: false,
  mark: { type: 'arc', innerRadius: 0.3 },
  data: [
    { group: 'North', value: 38 },
    { group: 'South', value: 27 },
    { group: 'East', value: 21 },
    { group: 'West', value: 14 },
  ],
  encoding: {
    theta: { field: 'value', type: 'quantitative' },
    color: { field: 'group', type: 'nominal' },
  },
  labels: { suffix: ' share' },
  chrome: { title: 'North has the largest share', subtitle: 'Fractional hole and label leaders' },
};

const halfDonutSpec: ChartSpec = {
  ...donutSpec,
  mark: { type: 'arc', innerRadius: 0.3, startAngle: -Math.PI / 2, endAngle: Math.PI / 2 },
  chrome: { title: 'Shares across four regions', subtitle: 'Half-sweep label fitting' },
};

/** Five fixtures for axis options, value units, highlighted labels and arc geometry. */
export const RefineOptions = () => (
  <div>
    {[domainSpec, affixesSpec, highlightSpec, donutSpec, halfDonutSpec].map((spec) => (
      <div key={spec.chrome?.title?.toString()} className="tfix-chart tfix-h-400">
        <Chart spec={spec} />
      </div>
    ))}
  </div>
);
