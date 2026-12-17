<!--
  DataTable component: Svelte 5 wrapper around the vanilla table adapter.

  Mounts a table instance on render, updates when spec changes,
  and cleans up on unmount. Supports both controlled and uncontrolled modes
  for sort, search, and pagination state.
-->
<script lang="ts">
import type { DarkMode, SortState, TableSpec, ThemeConfig } from '@opendata-ai/openchart-core';
import type { TableMountOptions } from '@opendata-ai/openchart-vanilla';
import { untrack } from 'svelte';
import { providedAppearance } from './binding/appearance.js';
import { bindMount } from './binding/mount.svelte.js';
import { sameTableState, tableFamily } from './binding/table.js';

let {
  spec,
  theme,
  darkMode,
  onrowclick,
  onsortchange,
  onsearchchange,
  onpagechange,
  onWarn,
  onDiagnostic,
  sort,
  search,
  page,
  class: className,
  style,
}: {
  spec: TableSpec;
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  onrowclick?: (row: Record<string, unknown>) => void;
  onsortchange?: (sort: SortState | null) => void;
  onsearchchange?: (query: string) => void;
  onpagechange?: (page: number) => void;
  /** Receives compile warnings instead of the console. */
  onWarn?: TableMountOptions['onWarn'];
  /** Receives structured theme diagnostics in place of `onWarn`. */
  onDiagnostic?: TableMountOptions['onDiagnostic'];
  sort?: SortState | null;
  search?: string;
  page?: number;
  class?: string;
  style?: string;
} = $props();

let containerEl: HTMLDivElement;
const appearanceOf = providedAppearance();

/** The controlled state, or undefined while the reader owns sort, search and page. */
const controlled = $derived(
  sort !== undefined || search !== undefined || page !== undefined
    ? { sort: sort ?? null, search: search ?? '', page: page ?? 0 }
    : undefined,
);

const mount = bindMount(
  (latest) =>
    tableFamily(
      latest,
      () => containerEl,
      () => controlled,
    ),
  () => ({
    spec,
    appearance: appearanceOf({ theme, darkMode }),
    structure: { autoResize: true },
    callbacks: {
      onRowClick: onrowclick,
      onStateChange: (state) => {
        if (state.sort !== undefined) onsortchange?.(state.sort);
        if (state.search !== undefined) onsearchchange?.(state.search);
        if (state.page !== undefined) onpagechange?.(state.page);
      },
      onWarn,
      onDiagnostic,
    },
  }),
);

// Controlled state reaches the live table in place, keeping focus and the debounced query.
$effect(() => {
  const next = controlled;
  const table = mount.instance;
  if (!table || !next) return;
  untrack(() => {
    if (!sameTableState(table.getState(), next)) table.setState(next);
  });
});

/** Re-read publisher CSS the table can't observe, keeping explicit theme props. */
export function refreshTheme(): void {
  mount.instance?.refreshTheme();
}
</script>

<div
  bind:this={containerEl}
  class={className ? `oc-table-root ${className}` : 'oc-table-root'}
  {style}
></div>
