<!--
  Sankey component: Svelte 5 wrapper around the vanilla adapter.

  Mounts a sankey instance on render, updates when spec changes,
  and cleans up on unmount. All heavy lifting is done by the vanilla
  createSankey() function.
-->
<script lang="ts">
import type { DarkMode, SankeySpec, ThemeConfig } from '@opendata-ai/openchart-core';
import type { SankeyMountOptions } from '@opendata-ai/openchart-vanilla';
import { providedAppearance } from './binding/appearance.js';
import { bindMount } from './binding/mount.svelte.js';
import { sankeyFamily } from './binding/sankey.js';

let {
  spec,
  theme,
  darkMode,
  onnodeclick,
  onlinkclick,
  onnodehover,
  onlinkhover,
  onWarn,
  onDiagnostic,
  class: className,
  style,
}: {
  spec: SankeySpec;
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  onnodeclick?: (node: Record<string, unknown>) => void;
  onlinkclick?: (link: Record<string, unknown>) => void;
  onnodehover?: (node: Record<string, unknown> | null) => void;
  onlinkhover?: (link: Record<string, unknown> | null) => void;
  /** Receives compile warnings instead of the console. */
  onWarn?: SankeyMountOptions['onWarn'];
  /** Receives structured theme diagnostics in place of `onWarn`. */
  onDiagnostic?: SankeyMountOptions['onDiagnostic'];
  class?: string;
  style?: string;
} = $props();

let containerEl: HTMLDivElement;
const appearanceOf = providedAppearance();

const mount = bindMount(
  (latest) => sankeyFamily(latest, () => containerEl),
  () => ({
    spec,
    appearance: appearanceOf({ theme, darkMode }),
    callbacks: {
      onNodeClick: onnodeclick,
      onLinkClick: onlinkclick,
      onNodeHover: onnodehover,
      onLinkHover: onlinkhover,
      onWarn,
      onDiagnostic,
    },
  }),
);

/** Re-read publisher CSS the diagram can't observe, keeping explicit theme props. */
export function refreshTheme(): void {
  mount.instance?.refreshTheme();
}
</script>

<div
  bind:this={containerEl}
  class={className ? `oc-sankey-root ${className}` : 'oc-sankey-root'}
  {style}
></div>
