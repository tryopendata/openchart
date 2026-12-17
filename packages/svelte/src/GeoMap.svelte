<!--
  Map component: Svelte 5 wrapper around the vanilla adapter.

  Mounts a map instance on render, updates when spec changes,
  and cleans up on unmount. All heavy lifting is done by the vanilla
  createGeoMap() function.
-->
<script lang="ts">
import type {
  DarkMode,
  GeoMapSpec,
  GeoReaderSelection,
  ReaderChangeMeta,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import {
  type Camera,
  createGeoReaderBinding,
  type GeoMapCameraChangeMeta,
  type GeoMapInstance,
  type GeoMapMarkEvent,
  type GeoMapMountOptions,
  type GeoReaderOptions,
} from '@opendata-ai/openchart-vanilla';
import { untrack } from 'svelte';
import { providedAppearance } from './binding/appearance.js';
import { geoMapFamily } from './binding/geomap.js';
import { bindMount } from './binding/mount.svelte.js';

let {
  spec,
  reader,
  readerSelection,
  onreaderchange,
  theme,
  darkMode,
  labelInventory,
  onmarkclick,
  onmarkhover,
  oncamerachange,
  onWarn,
  onDiagnostic,
  class: className,
  style,
}: {
  reader?: false | GeoReaderOptions;
  readerSelection?: GeoReaderSelection;
  onreaderchange?: (selection: GeoReaderSelection, meta: ReaderChangeMeta) => void;
  spec: GeoMapSpec;
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  labelInventory?: GeoMapMountOptions['labelInventory'];
  onmarkclick?: (event: GeoMapMarkEvent) => void;
  onmarkhover?: (event: GeoMapMarkEvent | null) => void;
  oncamerachange?: (camera: Camera, meta?: GeoMapCameraChangeMeta) => void;
  /** Receives compile warnings instead of the console. */
  onWarn?: GeoMapMountOptions['onWarn'];
  /** Receives structured theme and map diagnostics in place of `onWarn`. */
  onDiagnostic?: GeoMapMountOptions['onDiagnostic'];
  class?: string;
  style?: string;
} = $props();

let containerEl: HTMLDivElement;
const readerBinding = createGeoReaderBinding();
const appearanceOf = providedAppearance();

const mount = bindMount(
  (latest) =>
    geoMapFamily(
      latest,
      () => containerEl,
      () => {
        const inventory = untrack(() => labelInventory);
        return inventory ? { container: inventory.container } : inventory;
      },
      () => readerBinding.detach(),
    ),
  () => ({
    spec,
    appearance: appearanceOf({ theme, darkMode }),
    callbacks: {
      onMarkClick: onmarkclick,
      onMarkHover: onmarkhover,
      onCameraChange: oncamerachange,
      onWarn,
      onDiagnostic,
    },
  }),
  () => syncReader(),
);

/** Imperative camera/export access through bind:this, matching the other wrappers. */
export function getInstance(): GeoMapInstance | null {
  return mount.instance;
}

/** Re-read publisher CSS the map can't observe, keeping explicit theme props. */
export function refreshTheme(): void {
  mount.instance?.refreshTheme();
}

/** Keep the reader on the live map and the spec it accepted, never a rejected draft. */
function syncReader() {
  const map = mount.instance;
  const accepted = mount.binding.accepted?.spec;
  if (!map || !accepted || !containerEl) return;
  readerBinding.sync(containerEl, map, accepted, reader, readerSelection, (state, meta) =>
    untrack(() => onreaderchange)?.(state, meta),
  );
}

$effect(() => () => readerBinding.destroy());

$effect(() => {
  const inventory = labelInventory;
  untrack(() => mount.instance)?.setLabelInventory(inventory);
});

$effect(() => {
  reader;
  readerSelection;
  onreaderchange;
  untrack(() => syncReader());
});
</script>

<div
  bind:this={containerEl}
  class={className ? `oc-map-root ${className}` : 'oc-map-root'}
  {style}
></div>
