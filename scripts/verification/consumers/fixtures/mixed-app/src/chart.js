import { createChart } from '@opendata-ai/openchart-vanilla';

export function mount(host, spec) {
  return createChart(host, spec, { autoResize: false });
}
