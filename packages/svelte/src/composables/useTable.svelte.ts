/**
 * useTable: composable for manual table lifecycle control.
 *
 * Returns a Svelte action and exposes the table instance and current state.
 *
 * Usage:
 * ```svelte
 * <script>
 *   const { action, table, state } = useTable(spec);
 * </script>
 * <div use:action></div>
 * ```
 *
 * Uses .svelte.ts extension so runes ($state, $effect) work outside
 * .svelte components.
 */

import type { TableSpec } from '@opendata-ai/openchart-core';
import type { TableInstance, TableMountOptions, TableState } from '@opendata-ai/openchart-vanilla';
import { untrack } from 'svelte';
import { providedAppearance } from '../binding/appearance.js';
import { bindMount } from '../binding/mount.svelte.js';
import { sameTableState, tableFamily } from '../binding/table.js';

export interface UseTableReturn {
  /** Svelte action to attach to a container div. */
  action: (node: HTMLElement) => { destroy: () => void };
  /** The table instance (null until mounted). */
  readonly table: TableInstance | null;
  /** The current table state (sort, search, page). */
  readonly state: TableState;
}

/**
 * Mounts a table on the node the returned action is attached to.
 *
 * Spec, theme and selected column update the live table. `externalState` is pushed in
 * place, so the reader keeps the focused cell. Only `autoResize`, `watermark`,
 * `interaction` and `selectionColor` recreate it. Call during component initialisation:
 * the nearest `VizThemeProvider` supplies the theme beneath `options().theme`.
 *
 * @throws From the action's effect, the table's `Invalid spec:` error for a rejected spec;
 *   the last valid table stays.
 */
export function useTable(
  spec: () => TableSpec,
  options?: () => TableMountOptions | undefined,
): UseTableReturn {
  let table = $state.raw<TableInstance | null>(null);
  let state = $state<TableState>({
    sort: null,
    search: '',
    page: 0,
  });
  const appearanceOf = providedAppearance();

  function action(node: HTMLElement) {
    const mount = bindMount(
      (latest) =>
        tableFamily(
          latest,
          () => node,
          () => options?.()?.externalState,
        ),
      () => {
        const opts = options?.() ?? {};
        return {
          spec: spec(),
          appearance: appearanceOf({ theme: opts.theme, darkMode: opts.darkMode }),
          structure: {
            autoResize: opts.autoResize,
            watermark: opts.watermark,
            interaction: opts.interaction,
            selectionColor: opts.selectionColor,
          },
          cues: { selectedElement: opts.selectedElement },
          callbacks: {
            onRowClick: opts.onRowClick,
            onStateChange: (next: TableState) => {
              state = next;
              opts.onStateChange?.(next);
            },
            onSelect: opts.onSelect,
            onDeselect: opts.onDeselect,
            onWarn: opts.onWarn,
            onDiagnostic: opts.onDiagnostic,
          },
        };
      },
      (binding) => {
        table = binding.instance ?? null;
        if (table) state = table.getState();
      },
    );

    // Controlled state reaches the live table in place, keeping focus and the debounced query.
    $effect(() => {
      const next = options?.()?.externalState;
      const current = mount.instance;
      if (!current || !next) return;
      untrack(() => {
        if (sameTableState(current.getState(), next)) return;
        current.setState(next);
        // setState is not a reader action, so no onStateChange reports it.
        state = current.getState();
      });
    });

    $effect(() => () => {
      table = null;
    });

    return {
      destroy() {
        // The binding's effect teardown destroys the table.
      },
    };
  }

  return {
    action,
    get table() {
      return table;
    },
    get state() {
      return state;
    },
  };
}
