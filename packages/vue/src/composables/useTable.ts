/**
 * useTable: composable for manual table lifecycle control.
 *
 * Attaches to a container ref, mounts a vanilla table instance, and exposes the instance and
 * current state. It shares the table family with `<DataTable>`, so the two make the same
 * update, restyle and recreation decisions.
 */

import type { TableSpec } from '@opendata-ai/openchart-core';
import type { TableInstance, TableMountOptions, TableState } from '@opendata-ai/openchart-vanilla';
import { type Ref, ref, type ShallowRef, shallowRef } from 'vue';
import { useMountAppearance } from '../binding/appearance';
import { diagnosticCallbacks, listensForDiagnostics } from '../binding/diagnostics';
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
 * creation options recreate the table. `externalState` and `selectedElement` seed a new
 * table only.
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

  const family = tableFamily(containerRef, () => ({
    externalState: options?.externalState,
    selectedElement: options?.selectedElement,
  }));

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
        diagnostics: listensForDiagnostics(options ?? {}),
      },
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

  return {
    containerRef,
    table,
    state,
  };
}
