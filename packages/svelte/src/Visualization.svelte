<!--
  Visualization routing component: renders the component for the spec's family. Use this
  when rendering arbitrary VizSpec values.

  A draft for the mounted family goes straight to that component, which keeps its last
  valid view if it rejects the draft. A draft for another family is checked with that
  family's compiler first, so a rejected switch (including a misspelled `type`) leaves the
  current component, spec and appearance in place and the error reaches the flush that
  applied it. While the refused draft is unchanged, a later theme or dark mode change
  restyles the current component without reporting the draft again; any edit to the draft,
  in place included, checks it again.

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
import { captureMountDraft, type MountOptions } from '@opendata-ai/openchart-vanilla';
import { untrack } from 'svelte';
import BarList from './BarList.svelte';
import { trackPlainData } from './binding/mount.svelte.js';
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

// The family on screen and the inputs its component receives. A switch commits the spec and
// appearance together, only after the new family's compiler accepts the draft.
let shownFamily = $state(untrack(() => familyOf(spec)));
let shown = $state.raw(untrack(() => ({ spec, theme, darkMode })));
// The refused switch, compared by content so an equal draft is not checked again.
let held: ReturnType<typeof captureMountDraft> | undefined;

$effect.pre(() => {
  const next = { spec, theme, darkMode };
  const family = familyOf(next.spec);
  const switching = family !== untrack(() => shownFamily);
  // An edit made in place to a pending draft or its theme must check it again. Within the
  // family the mounted component tracks its own inputs.
  if (switching) trackPlainData(next);
  untrack(() => {
    if (switching) {
      const look = { theme: next.theme, darkMode: next.darkMode };
      if (held?.matchesSpec(next.spec)) {
        // Only a restyle made after the refusal reaches the current component.
        if (!held.matchesAppearance(look)) {
          held = captureMountDraft(next.spec, look);
          shown = { ...shown, ...look };
        }
        return;
      }
      try {
        preflightFamily(family, next.spec);
      } catch (error) {
        held = captureMountDraft(next.spec, look);
        throw error;
      }
    }
    held = undefined;
    shownFamily = family;
    shown = next;
  });
});
</script>

{#if shownFamily === 'table'}
  <DataTable spec={shown.spec as TableSpec} theme={shown.theme} darkMode={shown.darkMode} {onWarn} {onDiagnostic} class={className} {style} />
{:else if shownFamily === 'graph'}
  <Graph spec={shown.spec as GraphSpec} theme={shown.theme} darkMode={shown.darkMode} {onWarn} {onDiagnostic} class={className} {style} />
{:else if shownFamily === 'sankey'}
  <Sankey spec={shown.spec as SankeySpec} theme={shown.theme} darkMode={shown.darkMode} {onWarn} {onDiagnostic} class={className} {style} />
{:else if shownFamily === 'tilemap'}
  <TileMap spec={shown.spec as TileMapSpec} theme={shown.theme} darkMode={shown.darkMode} {onWarn} {onDiagnostic} class={className} {style} />
{:else if shownFamily === 'barlist'}
  <BarList spec={shown.spec as BarListSpec} theme={shown.theme} darkMode={shown.darkMode} {onWarn} {onDiagnostic} class={className} {style} />
{:else if shownFamily === 'geomap'}
  <GeoMap spec={shown.spec as GeoMapSpec} theme={shown.theme} darkMode={shown.darkMode} {onWarn} {onDiagnostic} class={className} {style} />
{:else if shownFamily === 'race'}
  <Race spec={shown.spec as RaceSpec} theme={shown.theme} darkMode={shown.darkMode} {onWarn} {onDiagnostic} class={className} {style} />
{:else}
  <Chart
    spec={shown.spec as Exclude<VizSpec, TableSpec | GraphSpec | SankeySpec | TileMapSpec | BarListSpec | GeoMapSpec | RaceSpec>}
    {sequence}
    {onSequenceDiagnostic}
    theme={shown.theme}
    darkMode={shown.darkMode}
    {onWarn}
    {onDiagnostic}
    class={className}
    {style}
  />
{/if}
