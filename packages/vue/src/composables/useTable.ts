/**
 * useTable: composable for manual table lifecycle control.
 *
 * Attaches to a container ref, mounts a vanilla table instance, and exposes the instance and
 * current state. It shares the table family with `<DataTable>`, so the two make the same
 * update, restyle and recreation decisions.
 */

import type { TableSpec } from '@opendata-ai/openchart-core';
import type { TableInstance, TableMountOptions, TableState } from '@opendata-ai/openchart-vanilla';
import { type Ref, ref, type ShallowRef, shallowRef, watch } from 'vue';
import { useMountAppearance } from '../binding/appearance';
import { diagnosticCallbacks } from '../binding/diagnostics';
import { tableFamily } from '../binding/table-family';
import { useMountBinding } from '../binding/use-mount-binding';

export interface UseTableReturn {
  /** Template ref to attach to the container div. */
  containerRef: Ref<HTMLDivElement | null>;
  /** The table instance (null until mounted). */
  table: ShallowRef<TableInstance | null>;
  /** The current table state (sort, search, page). */
  state: Ref<TableState>;
}

/**
 * Composable for manual table lifecycle control.
 *
 * Attach the returned containerRef to a container div via `ref="containerRef"`. The table
 * mounts automatically and follows the spec ref: replacing its value, or `triggerRef` after
 * an in-place edit, updates the table. A reactive `options` object is followed too: theme
 * and dark mode restyle in place (composed with the nearest VizThemeProvider), and the other
 * creation options recreate the table. `externalState` and `selectedElement` apply in
 * place, keeping the reader's focused cell, and seed any replacement table.
 */
export function useTable(spec: Ref<TableSpec>, options?: TableMountOptions): UseTableReturn {
  const containerRef = ref<HTMLDivElement | null>(null);
  const table = shallowRef<TableInstance | null>(null);
  const state = ref<TableState>({
    sort: null,
    search: '',
    page: 0,
  });
  const appearance = useMountAppearance(() => options ?? {});

  // A copy, read as a new table starts: the table keeps the object it is given.
  function controlledState() {
    const external = options?.externalState;
    return (
      external && {
        sort: external.sort ?? null,
        search: external.search ?? '',
        page: external.page ?? 0,
      }
    );
  }

  const family = tableFamily(containerRef, () => {
    const externalState = controlledState();
    return externalState ? { externalState } : {};
  });

  useMountBinding(family, {
    container: containerRef,
    deep: false,
    read: () => ({
      spec: spec.value,
      appearance: appearance(),
      structure: {
        autoResize: options?.autoResize,
        watermark: options?.watermark,
        interaction: options?.interaction,
        selectionColor: options?.selectionColor,
      },
      cues: { selectedElement: options?.selectedElement },
      callbacks: {
        ...diagnosticCallbacks(options ?? {}),
        onRowClick: options?.onRowClick,
        onSelect: options?.onSelect,
        onDeselect: options?.onDeselect,
        onStateChange: (next: TableState) => {
          state.value = next;
          options?.onStateChange?.(next);
        },
      },
    }),
    afterSync(instance) {
      table.value = instance ?? null;
      if (instance) state.value = instance.getState();
    },
    beforeDispose() {
      table.value = null;
    },
  });

  // Controlled reader state applies in place, keeping the focused cell. Reading each field
  // follows edits made inside a reactive state object as well as a replaced one, and the
  // content key skips a replacement that holds the same state.
  watch(
    () => {
      const next = controlledState();
      return (
        next && JSON.stringify([next.sort?.column, next.sort?.direction, next.search, next.page])
      );
    },
    (key) => {
      const instance = table.value;
      const next = controlledState();
      if (!instance || !key || !next) return;
      instance.setState(next);
      // setState is not a reader action, so onStateChange does not report it.
      state.value = instance.getState();
    },
  );

  return {
    containerRef,
    table,
    state,
  };
}
