<!--
  BarList component: Svelte 5 wrapper around the vanilla adapter.
-->
<script lang="ts">
import type { BarListSpec, DarkMode, ThemeConfig } from '@opendata-ai/openchart-core';
import type { BarListMountOptions } from '@opendata-ai/openchart-vanilla';
import { providedAppearance } from './binding/appearance.js';
import { barListFamily } from './binding/barlist.js';
import { bindMount } from './binding/mount.svelte.js';

let {
  spec,
  theme,
  darkMode,
  onrowclick,
  onrowhover,
  onWarn,
  onDiagnostic,
  class: className,
  style,
}: {
  spec: BarListSpec;
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  onrowclick?: (row: { label: string; value: number; data: Record<string, unknown> }) => void;
  onrowhover?: (
    row: {
      label: string;
      value: number;
      data: Record<string, unknown>;
    } | null,
  ) => void;
  /** Receives compile warnings instead of the console. */
  onWarn?: BarListMountOptions['onWarn'];
  /** Receives structured theme diagnostics in place of `onWarn`. */
  onDiagnostic?: BarListMountOptions['onDiagnostic'];
  class?: string;
  style?: string;
} = $props();

let containerEl: HTMLDivElement;
const appearanceOf = providedAppearance();

const mount = bindMount(
  (latest) => barListFamily(latest, () => containerEl),
  () => ({
    spec,
    appearance: appearanceOf({ theme, darkMode }),
    callbacks: { onRowClick: onrowclick, onRowHover: onrowhover, onWarn, onDiagnostic },
  }),
);

/** Re-read publisher CSS the bar list can't observe, keeping explicit theme props. */
export function refreshTheme(): void {
  mount.instance?.refreshTheme();
}
</script>

<div
  bind:this={containerEl}
  class={className ? `oc-barlist-root ${className}` : 'oc-barlist-root'}
  {style}
></div>
