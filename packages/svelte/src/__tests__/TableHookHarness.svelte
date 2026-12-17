<!-- Exercise useTable through its action, showing the state the hook reports. -->
<script lang="ts">
import type { TableSpec } from '@opendata-ai/openchart-core';
import type { TableMountOptions } from '@opendata-ai/openchart-vanilla';
import { type UseTableReturn, useTable } from '../composables/useTable.svelte.js';

let { spec, ...options }: { spec: TableSpec } & TableMountOptions = $props();
const hook = useTable(
  () => spec,
  () => options,
);
const { action } = hook;

/** The hook itself, so a test can read it after the component is gone. */
export function getHook(): UseTableReturn {
  return hook;
}
</script>

<div use:action></div>
<output data-testid="state">{JSON.stringify(hook.state)}</output>
