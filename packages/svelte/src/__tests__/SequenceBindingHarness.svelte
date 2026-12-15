<script lang="ts">
import type { ChartInstance } from '@opendata-ai/openchart-vanilla';
import { chartSequence } from '@opendata-ai/openchart-vanilla/sequence';
import { rates, sequence } from '../../../../examples/src/data/chart-sequences';
import Chart from '../Chart.svelte';

const spec = rates();
const binding = chartSequence({ ...sequence(), start: 'manual' });
let options = $state({ sequence: binding, dark: false });
let component: { getInstance(): ChartInstance | null };

function restyle() {
  options = { sequence: binding, dark: true };
}
</script>
<button type="button" onclick={()=>component.getInstance()?.sequence?.goTo('zoom')}>Zoom</button>
<button type="button" onclick={restyle}>Restyle</button>
<Chart bind:this={component} {spec} sequence={options.sequence} darkMode={options.dark ? 'force' : 'off'} autoResize={false} />
