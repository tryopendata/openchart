<!--
  TileMap component: Svelte 5 wrapper around the vanilla adapter.

  Mounts a tilemap instance on render, updates when spec changes,
  and cleans up on unmount. All heavy lifting is done by the vanilla
  createTileMap() function.
-->
<script lang="ts">
import type { DarkMode, ThemeConfig, TileMapSpec } from '@opendata-ai/openchart-core';
import type { TileMapMountOptions } from '@opendata-ai/openchart-vanilla';
import { providedAppearance } from './binding/appearance.js';
import { bindMount } from './binding/mount.svelte.js';
import { tileMapFamily } from './binding/tilemap.js';

let {
  spec,
  theme,
  darkMode,
  ontileclick,
  ontilehover,
  onWarn,
  onDiagnostic,
  class: className,
  style,
}: {
  spec: TileMapSpec;
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  ontileclick?: (tile: {
    stateCode: string;
    stateName: string;
    value: number | null;
    data: Record<string, unknown>;
  }) => void;
  ontilehover?: (
    tile: {
      stateCode: string;
      stateName: string;
      value: number | null;
      data: Record<string, unknown>;
    } | null,
  ) => void;
  /** Receives compile warnings instead of the console. */
  onWarn?: TileMapMountOptions['onWarn'];
  /** Receives structured theme diagnostics in place of `onWarn`. */
  onDiagnostic?: TileMapMountOptions['onDiagnostic'];
  class?: string;
  style?: string;
} = $props();

let containerEl: HTMLDivElement;
const appearanceOf = providedAppearance();

const mount = bindMount(
  (latest) => tileMapFamily(latest, () => containerEl),
  () => ({
    spec,
    appearance: appearanceOf({ theme, darkMode }),
    callbacks: { onTileClick: ontileclick, onTileHover: ontilehover, onWarn, onDiagnostic },
  }),
);

/** Re-read publisher CSS the tile map can't observe, keeping explicit theme props. */
export function refreshTheme(): void {
  mount.instance?.refreshTheme();
}
</script>

<div
  bind:this={containerEl}
  class={className ? `oc-tilemap-root ${className}` : 'oc-tilemap-root'}
  {style}
></div>
