<!--
  Test harness: drives Visualization from one $state object, so a test can edit the spec
  or theme in place as an app holding reactive state would.
-->
<script lang="ts">
import type { ThemeConfig, VizSpec } from '@opendata-ai/openchart-core';
import { untrack } from 'svelte';
import Visualization from '../Visualization.svelte';

type Inputs = { spec: VizSpec; theme?: ThemeConfig };

let { initial, controller }: { initial: Inputs; controller: { inputs?: Inputs } } = $props();

// untrack: both props are read once, at setup.
const inputs = $state(untrack(() => initial));
untrack(() => {
  controller.inputs = inputs;
});
</script>

<Visualization spec={inputs.spec} theme={inputs.theme} />
