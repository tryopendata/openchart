<!-- Exercise the public chart action with a reactive options getter. -->
<script lang="ts">
import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { ChartInstance } from '@opendata-ai/openchart-vanilla';
import { type UseChartOptions, useChart } from '../composables/useChart.svelte.js';

let { spec, sequence, ...options }: { spec: ChartSpec } & UseChartOptions = $props();
// The test renderer replaces the props object on every edit. Assign to deep
// state only when the binding changes, so Svelte keeps the same proxy.
const source = $derived(sequence);
let binding = $state<UseChartOptions['sequence']>();
$effect.pre(() => {
  binding = source;
});
const chart = useChart(
  () => spec,
  () => ({ ...options, sequence: binding }),
);
const { action } = chart;
let time = $state(0);
$effect(() =>
  chart.chart?.sequence?.subscribe((frame) => {
    time = frame.timeMs;
  }),
);

/** Expose the current action instance to the host. */
export function getInstance(): ChartInstance | null {
  return chart.chart;
}
</script>

<div use:action></div>
<output>{time}</output>
