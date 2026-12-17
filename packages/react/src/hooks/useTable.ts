/**
 * useTable: hook for manual table lifecycle control.
 *
 * Attaches to a container ref, mounts a vanilla table instance,
 * and exposes the instance and current state.
 */

import type { TableSpec } from '@opendata-ai/openchart-core';
import type { TableInstance, TableMountOptions, TableState } from '@opendata-ai/openchart-vanilla';
import { useEffect, useRef, useState } from 'react';
import { useMountAppearance } from '../binding/appearance';
import { useBoundMount } from '../binding/use-bound-mount';
import { applyControlledState, type ControlledTableState, tableFamily } from '../families/table';

export interface UseTableReturn {
  /** Ref to attach to the container div. */
  ref: React.RefObject<HTMLDivElement | null>;
  /** The table instance (null until mounted). */
  table: TableInstance | null;
  /** The current table state (sort, search, page). */
  state: TableState;
}

const INITIAL_STATE: TableState = { sort: null, search: '', page: 0 };

/**
 * Hook for manual table lifecycle control.
 *
 * Attach the returned ref to a container div. The table mounts automatically and updates
 * when the spec changes. Theme and dark mode restyle in place, composed with the nearest
 * VizThemeProvider. `externalState` and `selectedElement` apply in place; only the remaining
 * mount options recreate the table.
 *
 * @param spec - The table spec.
 * @param options - Mount options.
 * @returns { ref, table, state }
 */
export function useTable(
  spec: TableSpec,
  options?: TableMountOptions & { onInvalidSpec?: (error: Error) => void },
): UseTableReturn {
  const [state, setState] = useState<TableState>(INITIAL_STATE);
  const appearance = useMountAppearance(options?.theme, options?.darkMode);
  const external = options?.externalState;
  const current = useRef(options);
  current.current = options;
  const pushed = useRef<ControlledTableState | undefined>(undefined);

  const mount = useBoundMount(
    (container) =>
      tableFamily(container, {
        controlledState: () => current.current?.externalState,
        listensForDiagnostics: () => Boolean(current.current?.onDiagnostic),
      }),
    {
      spec,
      appearance,
      structure: {
        autoResize: options?.autoResize,
        watermark: options?.watermark,
        interaction: options?.interaction,
        selectionColor: options?.selectionColor,
        controlled: Boolean(external),
        clickable: Boolean(options?.onRowClick),
      },
      cues: { selectedElement: options?.selectedElement },
      callbacks: {
        onWarn: options?.onWarn ?? console.warn,
        onDiagnostic: options?.onDiagnostic,
        onRowClick: options?.onRowClick,
        onSelect: options?.onSelect,
        onDeselect: options?.onDeselect,
        onStateChange(next) {
          setState(next);
          options?.onStateChange?.(next);
        },
      },
    },
    {
      onInvalidSpec: options?.onInvalidSpec,
      onSync(action, table) {
        if (action === 'create' || action === 'recreate') pushed.current = external;
        if (action !== 'restyle') setState(table.getState());
      },
    },
  );

  // Controlled reader state applies in place after the binding has the live table.
  const controlled = external && {
    sort: external.sort,
    search: external.search,
    page: external.page,
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: the controlled values are compared by content, not object identity
  useEffect(() => {
    const table = mount.instance();
    if (!table || !controlled) return;
    if (applyControlledState(table, controlled, pushed.current)) setState(table.getState());
    pushed.current = controlled;
  }, [
    mount,
    controlled?.sort?.column,
    controlled?.sort?.direction,
    controlled?.search,
    controlled?.page,
  ]);

  return { ref: mount.containerRef, table: mount.instance(), state };
}
