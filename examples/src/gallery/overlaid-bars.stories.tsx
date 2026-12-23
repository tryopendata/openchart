import type { ChartSpec } from '@opendata-ai/openchart-core';
import { Chart } from '@opendata-ai/openchart-react';

export default { title: 'Bar' };

const rows = (values: Record<string, [number, number]>) =>
  Object.entries(values).flatMap(([team, [plan, actual]]) => [
    { team, series: 'Plan', hours: plan },
    { team, series: 'Actual', hours: actual },
  ]);

const team = { field: 'team', type: 'nominal' } as const;
const hours = {
  field: 'hours',
  type: 'quantitative',
  stack: 'overlay',
  axis: { title: 'Hours' },
} as const;
const color = { field: 'series', type: 'nominal' } as const;

const columns: ChartSpec = {
  mark: 'bar',
  animation: false,
  data: rows({ Design: [30, 42], Build: [64, 48], Test: [25, 25], Launch: [18, 9] }),
  encoding: { x: team, y: hours, color },
  labels: { density: 'all' },
  chrome: {
    title: 'Design took longer than planned',
    subtitle: 'Illustrative hours; test matched its plan exactly',
  },
};

const signed: ChartSpec = {
  mark: 'bar',
  animation: false,
  data: rows({ North: [12, -8], South: [-6, -15], East: [9, 14] }),
  encoding: { x: hours, y: team, color },
  labels: { density: 'all' },
  chrome: {
    title: 'South fell further than planned',
    subtitle: 'Illustrative change in hours, both directions from zero',
  },
};

export const OverlaidBars = () => (
  <main className="story-chart" style={{ maxWidth: 680 }}>
    {(['off', 'force'] as const).map((darkMode) => (
      <div key={darkMode} style={{ background: darkMode === 'force' ? '#111' : '#fff' }}>
        <Chart spec={columns} darkMode={darkMode} style={{ height: 360 }} />
        <Chart spec={signed} darkMode={darkMode} style={{ height: 300 }} />
      </div>
    ))}
  </main>
);
