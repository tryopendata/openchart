<!--
  Visualization routing component: renders the component for the spec's family. Use this
  when rendering arbitrary VizSpec values.

  A draft for the mounted family goes straight to that component, which keeps its last
  valid view if it rejects the draft. A draft for another family is checked with that
  family's compiler first, so a rejected switch (including a misspelled `type`) leaves the
  current component and view in place and the error reaches the flush that applied it.

  For event handlers, use the specific component (Chart, DataTable, Graph) directly.
-->
<script lang="ts">
import type {
  BarListSpec,
  DarkMode,
  GeoMapSpec,
  GraphSpec,
  RaceSpec,
  SankeySpec,
  TableSpec,
  ThemeConfig,
  TileMapSpec,
  VizSpec,
} from '@opendata-ai/openchart-core';
import type { MountOptions } from '@opendata-ai/openchart-vanilla';
import { untrack } from 'svelte';
import BarList from './BarList.svelte';
import { familyOf, preflightFamily } from './binding/visualization.js';
import Chart from './Chart.svelte';
import DataTable from './DataTable.svelte';
import GeoMap from './GeoMap.svelte';
import Graph from './Graph.svelte';
import Race from './Race.svelte';
import Sankey from './Sankey.svelte';
import TileMap from './TileMap.svelte';

let {
  spec,
  sequence,
  onSequenceDiagnostic,
  theme,
  darkMode,
  onWarn,
  onDiagnostic,
  class: className,
  style,
}: {
  spec: VizSpec;
  /** Chart only. Use Chart directly to control playback through its instance. */
  sequence?: MountOptions['sequence'];
  onSequenceDiagnostic?: MountOptions['onSequenceDiagnostic'];
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  /** Receives compile warnings instead of the console. */
  onWarn?: MountOptions['onWarn'];
  /** Receives structured theme diagnostics in place of `onWarn`. */
  onDiagnostic?: MountOptions['onDiagnostic'];
  class?: string;
  style?: string;
} = $props();

// The family on screen and the spec its component receives. A switch commits only after
// the new family's compiler accepts the draft.
let shownFamily = $state(untrack(() => familyOf(spec)));
let shown = $state.raw(untrack(() => spec));

$effect.pre(() => {
  const next = spec;
  const family = familyOf(next);
  untrack(() => {
    if (family !== shownFamily) preflightFamily(family, next);
    shownFamily = family;
    shown = next;
  });
});
</script>

{#if shownFamily === 'table'}
  <DataTable spec={shown as TableSpec} {theme} {darkMode} {onWarn} {onDiagnostic} class={className} {style} />
{:else if shownFamily === 'graph'}
  <Graph spec={shown as GraphSpec} {theme} {darkMode} {onWarn} {onDiagnostic} class={className} {style} />
{:else if shownFamily === 'sankey'}
  <Sankey spec={shown as SankeySpec} {theme} {darkMode} {onWarn} {onDiagnostic} class={className} {style} />
{:else if shownFamily === 'tilemap'}
  <TileMap spec={shown as TileMapSpec} {theme} {darkMode} {onWarn} {onDiagnostic} class={className} {style} />
{:else if shownFamily === 'barlist'}
  <BarList spec={shown as BarListSpec} {theme} {darkMode} {onWarn} {onDiagnostic} class={className} {style} />
{:else if shownFamily === 'geomap'}
  <GeoMap spec={shown as GeoMapSpec} {theme} {darkMode} {onWarn} {onDiagnostic} class={className} {style} />
{:else if shownFamily === 'race'}
  <Race spec={shown as RaceSpec} {theme} {darkMode} {onWarn} {onDiagnostic} class={className} {style} />
{:else}
  <Chart
    spec={shown as Exclude<VizSpec, TableSpec | GraphSpec | SankeySpec | TileMapSpec | BarListSpec | GeoMapSpec | RaceSpec>}
    {sequence}
    {onSequenceDiagnostic}
    {theme}
    {darkMode}
    {onWarn}
    {onDiagnostic}
    class={className}
    {style}
  />
{/if}
