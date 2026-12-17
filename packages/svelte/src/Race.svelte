<script module lang="ts">
import type { DarkMode, RaceFrame, RaceSpec, ThemeConfig } from '@opendata-ai/openchart-core';
import type { RaceMountOptions } from '@opendata-ai/openchart-vanilla';

/** Options and callbacks for a mounted race chart. */
export interface RaceProps {
  spec: RaceSpec;
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  class?: string;
  style?: string;
  autoResize?: boolean;
  watermark?: boolean;
  onWarn?: RaceMountOptions['onWarn'];
  /** Receives structured theme diagnostics in place of `onWarn`. */
  onDiagnostic?: RaceMountOptions['onDiagnostic'];
  onperiod?: (period: RaceFrame['period']) => void;
}
</script>

<script lang="ts">
import type { RaceInstance } from '@opendata-ai/openchart-vanilla';
import { providedAppearance } from './binding/appearance.js';
import { bindMount } from './binding/mount.svelte.js';
import { raceFamily } from './binding/race.js';

let {
  spec,
  theme,
  darkMode,
  class: className,
  style,
  autoResize,
  watermark,
  onWarn,
  onDiagnostic,
  onperiod,
}: RaceProps = $props();

let containerEl: HTMLDivElement;
let periodSubscription:
  | { instance: RaceInstance; callback: NonNullable<RaceProps['onperiod']>; unsubscribe: () => void }
  | undefined;
const appearanceOf = providedAppearance();

// A spec edit and a theme change in one render reach the race as one update.
const mount = bindMount(
  (latest) => raceFamily(latest, () => containerEl),
  () => ({
    spec,
    appearance: appearanceOf({ theme, darkMode }),
    structure: { autoResize, watermark },
    callbacks: { onWarn, onDiagnostic },
  }),
);
const instance = $derived(mount.instance);

/** Read the current race instance through bind:this. */
export function getInstance(): RaceInstance | null {
  return instance;
}

/** Re-read publisher CSS the race can't observe, keeping explicit theme props. */
export function refreshTheme(): void {
  instance?.refreshTheme();
}

$effect(() => () => {
  periodSubscription?.unsubscribe();
  periodSubscription = undefined;
});

$effect(() => {
  const current = instance;
  const callback = onperiod;
  if (periodSubscription?.instance === current && periodSubscription.callback === callback) return;
  periodSubscription?.unsubscribe();
  periodSubscription =
    current && callback
      ? { instance: current, callback, unsubscribe: current.on('period', callback) }
      : undefined;
});
</script>

<div bind:this={containerEl} class={className ? `oc-root ${className}` : 'oc-root'} {style}></div>
