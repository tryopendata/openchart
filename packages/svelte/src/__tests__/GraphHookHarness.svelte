<!-- Exercise useGraph through its action. -->
<script lang="ts">
import type { GraphSpec } from '@opendata-ai/openchart-core';
import {
  type UseGraphOptions,
  type UseGraphReturn,
  useGraph,
} from '../composables/useGraph.svelte.js';

let { spec, ...options }: { spec: GraphSpec } & UseGraphOptions = $props();
const hook = useGraph(
  () => spec,
  () => options,
);
const { action } = hook;

/** The hook itself, so a test can call its methods. */
export function getHook(): UseGraphReturn {
  return hook;
}
</script>

<div use:action></div>
