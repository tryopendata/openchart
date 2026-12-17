/**
 * useTable: hook for manual table lifecycle control.
 *
 * Attaches to a container ref, mounts a vanilla table instance,
 * and exposes the instance and current state.
 */

import type { TableSpec } from '@opendata-ai/openchart-core';
import {
  createTable,
  type TableInstance,
  type TableMountOptions,
  type TableState,
} from '@opendata-ai/openchart-vanilla';
import { useEffect, useRef, useState } from 'react';
import { useSpecUpdate } from '../use-spec-update';

export interface UseTableReturn {
  /** Ref to attach to the container div. */
  ref: React.RefObject<HTMLDivElement | null>;
  /** The table instance (null until mounted). */
  table: TableInstance | null;
  /** The current table state (sort, search, page). */
  state: TableState;
}

/**
 * Hook for manual table lifecycle control.
 *
 * Attach the returned ref to a container div. The table mounts
 * automatically and updates when the spec changes.
 *
 * @param spec - The table spec.
 * @param options - Mount options.
 * @returns { ref, table, state }
 */
export function useTable(
  spec: TableSpec,
  options?: TableMountOptions & { onInvalidSpec?: (error: Error) => void },
): UseTableReturn {
  const ref = useRef<HTMLDivElement | null>(null);
  const tableRef = useRef<TableInstance | null>(null);
  const [state, setState] = useState<TableState>({
    sort: null,
    search: '',
    page: 0,
  });

  const submit = useSpecUpdate(options?.onInvalidSpec);
  const committed = useRef('');
  const current = useRef(options);
  current.current = options;
  // Callback and options object identities change on ordinary parent renders.
  // Recreate only when a mount setting changes, never for an incoming spec.
  const settings = JSON.stringify({
    ...options,
    onRowClick: Boolean(options?.onRowClick),
    onSelect: Boolean(options?.onSelect),
    onDeselect: Boolean(options?.onDeselect),
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: handle spec updates separately, settings covers non-callback mount options
  useEffect(() => {
    const container = ref.current;
    if (!container) return;
    const table = createTable(container, spec, {
      ...options,
      onStateChange(value) {
        setState(value);
        current.current?.onStateChange?.(value);
      },
      onRowClick: options?.onRowClick ? (row) => current.current?.onRowClick?.(row) : undefined,
      onSelect: options?.onSelect ? (element) => current.current?.onSelect?.(element) : undefined,
      onDeselect: options?.onDeselect ? () => current.current?.onDeselect?.() : undefined,
    });
    committed.current = JSON.stringify(spec);
    tableRef.current = table;
    setState(table.getState());
    return () => {
      table.destroy();
      tableRef.current = null;
    };
  }, [settings]);

  useEffect(() => {
    const table = tableRef.current;
    const key = JSON.stringify(spec);
    if (!table || key === committed.current || !submit(() => table.update(spec))) return;
    committed.current = key;
    setState(table.getState());
  }, [spec, submit]);

  return {
    ref,
    table: tableRef.current,
    state,
  };
}
