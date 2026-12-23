import type { LayerInput } from '@opendata-ai/openchart-core';
import { Chart } from '@opendata-ai/openchart-react';

export default { title: 'Layers' };

const WARM = '#c2410c';
const COOL = '#0e7490';

const monthly = (year: number, values: number[]) =>
  values.map((index, month) => ({
    date: new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10),
    index,
  }));

const depths = [0, 10, 20, 30, 40, 60, 80, 100, 150, 200];
const water = {
  temperature: [22.1, 21.8, 19.4, 16.2, 14.1, 12, 11.1, 10.4, 9.2, 8.1],
  salinity: [33.1, 33.2, 33.6, 34.1, 34.4, 34.7, 34.8, 34.9, 35, 35],
};

const profile: LayerInput = {
  animation: false,
  data: depths.map((depth, i) => ({
    depth,
    temperature: water.temperature[i],
    salinity: water.salinity[i],
  })),
  resolve: { scale: { x: 'independent' } },
  encoding: {
    y: {
      field: 'depth',
      type: 'quantitative',
      scale: { reverse: true },
      axis: { title: 'Depth (m)' },
    },
  },
  layer: [
    {
      mark: { type: 'point', fill: WARM },
      encoding: {
        x: {
          field: 'temperature',
          type: 'quantitative',
          axis: { title: 'Temperature (°C)', labelColor: WARM },
        },
      },
    },
    {
      mark: { type: 'point', fill: COOL },
      encoding: {
        x: {
          field: 'salinity',
          type: 'quantitative',
          axis: { title: 'Salinity (PSU)', labelColor: COOL },
        },
      },
    },
  ],
  chrome: {
    title: 'Water gets colder and saltier with depth',
    subtitle: 'Illustrative readings at ten depths',
  },
};

const periods: LayerInput = {
  animation: false,
  resolve: { scale: { x: 'independent' } },
  encoding: { y: { field: 'index', type: 'quantitative', axis: { title: 'Index' } } },
  layer: [
    {
      mark: { type: 'line', stroke: WARM },
      data: monthly(2007, [100, 99, 97, 98, 94, 91, 92, 87, 84, 80, 78, 76]),
      encoding: {
        x: { field: 'date', type: 'temporal', axis: { title: '2007', labelColor: WARM } },
      },
    },
    {
      mark: { type: 'line', stroke: COOL },
      data: monthly(2020, [100, 98, 86, 79, 83, 87, 90, 91, 93, 94, 96, 97]),
      encoding: {
        x: { field: 'date', type: 'temporal', axis: { title: '2020', labelColor: COOL } },
      },
    },
  ],
  chrome: {
    title: 'The second fall was faster and shorter',
    subtitle: 'Illustrative index, first month of each year = 100',
  },
};

export const IndependentX = () => (
  <main className="story-chart" style={{ maxWidth: 680 }}>
    {(['off', 'force'] as const).map((darkMode) => (
      <div key={darkMode} style={{ background: darkMode === 'force' ? '#111' : '#fff' }}>
        <Chart spec={profile} darkMode={darkMode} style={{ height: 420 }} />
        <Chart spec={periods} darkMode={darkMode} style={{ height: 380 }} />
      </div>
    ))}
  </main>
);
