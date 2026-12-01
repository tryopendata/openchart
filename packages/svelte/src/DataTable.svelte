<!--
  DataTable component: Svelte 5 wrapper around the vanilla table adapter.

  Mounts a table instance on render, updates when spec changes,
  and cleans up on unmount. Supports both controlled and uncontrolled modes
  for sort, search, and pagination state.
-->
<script lang="ts">
import type { DarkMode, SortState, TableSpec, ThemeConfig } from '@opendata-ai/openchart-core';
import { mergeThemeConfig } from '@opendata-ai/openchart-core';
import {
  createTable,
  type TableInstance,
  type TableMountOptions,
} from '@opendata-ai/openchart-vanilla';
import { onMount, untrack } from 'svelte';
import { getVizDarkMode, getVizTheme } from './context.js';

let {
  spec,
  theme,
  darkMode,
  onrowclick,
  onsortchange,
  onsearchchange,
  onpagechange,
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
  sort?: SortState | null;
  search?: string;
  page?: number;
  class?: string;
  style?: string;
} = $props();

let containerEl: HTMLDivElement;
let instance: TableInstance | null = null;

const ctxTheme = getVizTheme();
const ctxDarkMode = getVizDarkMode();

const isControlled = $derived(sort !== undefined || search !== undefined || page !== undefined);

onMount(() => {
  return () => {
    instance?.destroy();
    instance = null;
  };
});

let prevSpec = '';
let mountedConfig = '';

// Effect 1: Mount the table and apply appearance changes.
$effect(() => {
  const resolvedTheme = mergeThemeConfig(ctxTheme?.(), theme);
  const resolvedDarkMode = darkMode ?? ctxDarkMode?.();
  const config = JSON.stringify([resolvedTheme, resolvedDarkMode]);
  if (instance && config === mountedConfig) return;
  mountedConfig = config;
  // Read spec and controlled state without tracking
  const currentSpec = untrack(() => spec);
  const currentIsControlled = untrack(() => isControlled);
  const currentSort = untrack(() => sort);
  const currentSearch = untrack(() => search);
  const currentPage = untrack(() => page);

  if (instance) {
    instance.setTheme({ theme: resolvedTheme, darkMode: resolvedDarkMode });
    return;
  }

  const mountOptions: TableMountOptions = {
    theme: resolvedTheme,
    darkMode: resolvedDarkMode,
    onRowClick: (row: Record<string, unknown>) => untrack(() => onrowclick)?.(row),
    autoResize: true,
    onStateChange: (state) => {
      if (state.sort !== undefined) untrack(() => onsortchange)?.(state.sort);
      if (state.search !== undefined) untrack(() => onsearchchange)?.(state.search);
      if (state.page !== undefined) untrack(() => onpagechange)?.(state.page);
    },
  };

  if (currentIsControlled) {
    mountOptions.externalState = {
      sort: currentSort ?? null,
      search: currentSearch ?? '',
      page: currentPage ?? 0,
    };
  }

  instance = createTable(containerEl, currentSpec, mountOptions);
  prevSpec = JSON.stringify(currentSpec);
});

// Effect 2: Update table when spec changes (no destroy/recreate).
$effect(() => {
  const currentSpec = spec;
  if (!instance) return;

  const specString = JSON.stringify(currentSpec);
  if (specString !== prevSpec) {
    prevSpec = specString;
    instance.update(currentSpec);
  }
});

// Effect 3: Sync controlled state without remounting.
$effect(() => {
  const currentIsControlled = isControlled;
  const currentSort = sort;
  const currentSearch = search;
  const currentPage = page;
  if (!instance || !currentIsControlled) return;

  instance.setState({
    sort: currentSort ?? null,
    search: currentSearch ?? '',
    page: currentPage ?? 0,
  });
});
</script>

<div
  bind:this={containerEl}
  class={className ? `oc-table-root ${className}` : 'oc-table-root'}
  {style}
></div>
