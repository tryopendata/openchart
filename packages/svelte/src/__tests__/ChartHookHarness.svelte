<!-- Exercise useChart through its action, showing the layout the hook publishes. -->
<script lang="ts">
import type { ChartSpec } from '@opendata-ai/openchart-core';
import {
  type UseChartOptions,
  type UseChartReturn,
  useChart,
} from '../composables/useChart.svelte.js';

let { spec, ...options }: { spec: ChartSpec } & UseChartOptions = $props();
const hook = useChart(
  () => spec,
  () => options,
);
const { action } = hook;

/** The hook itself, so a test can read it after the component is gone. */
export function getHook(): UseChartReturn {
  return hook;
}
</script>

<div use:action></div>
<output data-testid="title-size">{hook.layout?.theme.chrome.title.fontSize}</output>
<output data-testid="width">{hook.layout?.dimensions.width}</output>
