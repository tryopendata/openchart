/**
 * DataTable component: React wrapper around the vanilla table adapter.
 *
 * Mounts a table instance on render, updates when spec changes,
 * and cleans up on unmount. Supports both controlled and uncontrolled modes
 * for sort, search, and pagination state.
 */

import type { DarkMode, SortState, TableSpec, ThemeConfig } from '@opendata-ai/openchart-core';
import { mergeThemeConfig } from '@opendata-ai/openchart-core';
import {
  createTable,
  type TableInstance,
  type TableMountOptions,
} from '@opendata-ai/openchart-vanilla';
import { type CSSProperties, type JSX, useCallback, useEffect, useMemo, useRef } from 'react';
import { useVizDarkMode, useVizTheme } from './ThemeContext';
import { useSpecUpdate } from './use-spec-update';

export interface DataTableProps {
  /** The table spec to render. */
  spec: TableSpec;
  /** Handle rejected spec updates in place. Without a handler React receives the error. */
  onInvalidSpec?: (error: Error) => void;
  /** Theme overrides. */
  theme?: ThemeConfig;
  /** Dark mode: "auto", "force", or "off". */
  darkMode?: DarkMode;
  /** Row click handler. */
  onRowClick?: (row: Record<string, unknown>) => void;
  /** Callback when sort changes. */
  onSortChange?: (sort: SortState | null) => void;
  /** Callback when search changes. */
  onSearchChange?: (query: string) => void;
  /** Callback when page changes. */
  onPageChange?: (page: number) => void;
  /** CSS class name for the wrapper div. */
  className?: string;
  /** Inline styles for the wrapper div. */
  style?: CSSProperties;
  /** Controlled sort state. */
  sort?: SortState | null;
  /** Controlled search query. */
  search?: string;
  /** Controlled page number. */
  page?: number;
}

/**
 * React component that renders a data table from a TableSpec.
 *
 * Uses the vanilla adapter internally. Supports controlled and uncontrolled
 * modes for sort, search, and pagination state.
 */
export function DataTable({
  spec,
  onInvalidSpec,
  theme: themeProp,
  darkMode,
  onRowClick,
  onSortChange,
  onSearchChange,
  onPageChange,
  className,
  style,
  sort,
  search,
  page,
}: DataTableProps): JSX.Element {
  const submit = useSpecUpdate(onInvalidSpec);
  const contextTheme = useVizTheme();
  const contextDarkMode = useVizDarkMode();
  const theme = useMemo(() => mergeThemeConfig(contextTheme, themeProp), [contextTheme, themeProp]);
  const resolvedDarkMode = darkMode ?? contextDarkMode;
  const containerRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<TableInstance | null>(null);
  const mountedAppearance = useRef({ theme, darkMode: resolvedDarkMode });

  // Store event handlers in refs so they don't trigger table recreation.
  const handlersRef = useRef<{
    onRowClick?: DataTableProps['onRowClick'];
    onSortChange?: DataTableProps['onSortChange'];
    onSearchChange?: DataTableProps['onSearchChange'];
    onPageChange?: DataTableProps['onPageChange'];
  }>({});
  handlersRef.current = { onRowClick, onSortChange, onSearchChange, onPageChange };

  // Stable callback wrappers that read from refs
  const stableOnRowClick = useCallback(
    (row: Record<string, unknown>) => handlersRef.current.onRowClick?.(row),
    [],
  );
  const stableOnStateChange = useCallback(
    (state: { sort?: SortState | null; search?: string; page?: number }) => {
      if (state.sort !== undefined) handlersRef.current.onSortChange?.(state.sort);
      if (state.search !== undefined) handlersRef.current.onSearchChange?.(state.search);
      if (state.page !== undefined) handlersRef.current.onPageChange?.(state.page);
    },
    [],
  );

  const prevSpecRef = useRef<string>('');

  // Determine if we're in controlled mode
  const isControlled = sort !== undefined || search !== undefined || page !== undefined;

  // Effect 1: Mount/unmount. Only recreate when structural options change.
  // biome-ignore lint/correctness/useExhaustiveDependencies: spec, sort, search, page intentionally excluded - handled via update()/setState() in Effects 2-3
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const mountOptions: TableMountOptions = {
      theme,
      darkMode: resolvedDarkMode,
      onRowClick: stableOnRowClick,
      autoResize: true,
      onStateChange: stableOnStateChange,
    };

    if (isControlled) {
      mountOptions.externalState = {
        sort: sort ?? null,
        search: search ?? '',
        page: page ?? 0,
      };
    }

    tableRef.current = createTable(container, spec, mountOptions);
    mountedAppearance.current = { theme, darkMode: resolvedDarkMode };
    prevSpecRef.current = JSON.stringify(spec);

    return () => {
      tableRef.current?.destroy();
      tableRef.current = null;
    };
    // Only recreate on structural option changes.
    // Controlled state updates are handled in Effect 2.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isControlled, stableOnRowClick, stableOnStateChange]);

  // Apply appearance changes to the mounted table.
  useEffect(() => {
    const previous = mountedAppearance.current;
    if (
      JSON.stringify(previous.theme) !== JSON.stringify(theme) ||
      previous.darkMode !== resolvedDarkMode
    ) {
      tableRef.current?.setTheme({ theme, darkMode: resolvedDarkMode });
      mountedAppearance.current = { theme, darkMode: resolvedDarkMode };
    }
  }, [theme, resolvedDarkMode]);

  // Effect 2: Sync controlled state without remounting.
  useEffect(() => {
    const table = tableRef.current;
    if (!table || !isControlled) return;

    table.setState({
      sort: sort ?? null,
      search: search ?? '',
      page: page ?? 0,
    });
  }, [sort, search, page, isControlled]);

  // Effect 3: Sync spec changes via update().
  useEffect(() => {
    const table = tableRef.current;
    if (!table) return;

    const specString = JSON.stringify(spec);
    if (specString !== prevSpecRef.current) {
      if (submit(() => table.update(spec))) prevSpecRef.current = specString;
    }
  }, [spec, submit]);

  return (
    <div
      ref={containerRef}
      className={className ? `oc-table-root ${className}` : 'oc-table-root'}
      style={style}
    />
  );
}
