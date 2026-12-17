/** Record compile time and visible label output for dense lines and a simple control. */
import { createHash } from 'node:crypto';
import { compileChart } from '@opendata-ai/openchart-engine';
import fixtures from './inputs.json' with { type: 'json' };

const chart = (id) => fixtures.find(fixture => fixture.id === id).spec;
const { mark, encoding, endpointLabels } = chart('change-over-time/line-series');
const line = {
  mark, encoding, endpointLabels,
  chrome: { title: 'Quarterly outlook', subtitle: 'Daily change in six markets' },
  data: Array.from({ length: 6000 }, (_, index) => {
    const series = index % 6;
    const day = Math.floor(index / 6);
    return {
      country: 'Market ' + (series + 1),
      date: new Date(Date.UTC(2020, 0, 1 + day)).toISOString(),
      gdp: series * 2 + Math.sin(day / 50),
    };
  }),
};

function measure(spec) {
  const durations = [];
  const options = { width: 680, height: 400 };
  let layout;
  for (let trial = -5; trial < 25; trial++) {
    const start = performance.now();
    layout = compileChart(spec, options);
    if (trial >= 0) durations.push(performance.now() - start);
  }
  durations.sort((a, b) => a - b);
  const { area, endpointLabels, axes, marks } = layout;
  return {
    medianMs: durations[12], p95Ms: durations[23],
    labels: endpointLabels?.entries.map(entry => [entry.seriesKey, entry.value]),
    geometry: createHash('sha256').update(JSON.stringify({ area, endpointLabels, axes, marks })).digest('hex'),
  };
}

console.log(JSON.stringify({
  runtime: process.version,
  line: measure(line),
  bar: measure(chart('comparison/bar-basic')),
}, null, 2));
