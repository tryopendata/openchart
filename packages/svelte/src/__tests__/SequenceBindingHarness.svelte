<script lang="ts">
import type { ChartInput } from '@opendata-ai/openchart-core';
import type { ChartInstance } from '@opendata-ai/openchart-vanilla';
import type { SequenceBinding } from '@opendata-ai/openchart-vanilla/sequence';
import { untrack } from 'svelte';
import Chart from '../Chart.svelte';

let { spec, initial }: { spec: ChartInput; initial: SequenceBinding } = $props();
const highlight = ['North'] as const;
const binding = untrack(() => initial);
let options = $state<{ sequence?: SequenceBinding; dark: boolean }>({
  sequence: binding,
  dark: false,
});
let color = $state('#333333');
let component: { getInstance(): ChartInstance | null };

function restyle() {
  options = { sequence: binding, dark: true };
}
</script>
<button type="button" onclick={() => component.getInstance()?.sequence?.goTo('zoom')}>Zoom</button>
<button type="button" onclick={restyle}>Restyle</button>
<button type="button" onclick={() => (options = { dark: true })}>Remove</button>
<button type="button" onclick={() => (color = "#116633")}>Recreate</button>
<Chart
  selectionColor={color}
  bind:this={component}
  {spec}
  {highlight}
  sequence={options.sequence}
  darkMode={options.dark ? 'force' : 'off'}
  autoResize={false}
/>
