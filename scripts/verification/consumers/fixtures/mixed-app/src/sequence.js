import { createChart } from '@opendata-ai/openchart-vanilla';
import { chartSequence } from '@opendata-ai/openchart-vanilla/sequence';

export function mount(host, spec, sequence) {
  return createChart(host, spec, { autoResize: false, sequence: chartSequence(sequence) });
}
