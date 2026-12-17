/**
 * DataTable component: binds a vanilla table to the render's props.
 *
 * Supports both controlled and uncontrolled modes for sort, search and pagination.
 * Controlled values apply in place, so they never rebuild the table or move focus.
 */

import type {
  CompileOptions,
  DarkMode,
  SortState,
  TableSpec,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import type { TableInstance } from '@opendata-ai/openchart-vanilla';
import { type CSSProperties, forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { useMountAppearance } from './binding/appearance';
import { useBoundMount } from './binding/use-bound-mount';
import { applyControlledState, type ControlledTableState, tableFamily } from './families/table';

export interface DataTableProps {
  /** The table spec to render. */
  spec: TableSpec;
  /** Handle rejected spec updates in place. Without a handler React receives the error. */
  onInvalidSpec?: (error: Error) => void;
  /** Theme overrides. */
  theme?: ThemeConfig;
  /** Dark mode: "auto", "force", or "off". */
  darkMode?: DarkMode;
  /** Receives compile warnings instead of the console. */
  onWarn?: (message: string) => void;
  /** Receives structured warnings in place of `onWarn`. */
  onDiagnostic?: CompileOptions['onDiagnostic'];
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

/** Ref handle for imperative table control, such as `refreshTheme` or export. */
export interface DataTableHandle {
  /** The underlying table instance (null until mounted). */
  readonly instance: TableInstance | null;
}

/**
 * React component that renders a data table from a TableSpec.
 *
 * Uses the vanilla adapter internally. Supports controlled and uncontrolled
 * modes for sort, search, and pagination state.
 */
export const DataTable = /* @__PURE__ */ forwardRef<DataTableHandle, DataTableProps>(
  function DataTable(
    {
      spec,
      onInvalidSpec,
      theme,
      darkMode,
      onWarn,
      onDiagnostic,
      onRowClick,
      onSortChange,
      onSearchChange,
      onPageChange,
      className,
      style,
      sort,
      search,
      page,
    },
    ref,
  ) {
    const appearance = useMountAppearance(theme, darkMode);
    const controlled = sort !== undefined || search !== undefined || page !== undefined;
    const state: ControlledTableState = { sort, search, page };
    const current = useRef({ state, onDiagnostic });
    current.current = { state, onDiagnostic };
    const pushed = useRef<ControlledTableState | undefined>(undefined);

    const mount = useBoundMount(
      (container) =>
        tableFamily(container, {
          controlledState: () => current.current.state,
          listensForDiagnostics: () => Boolean(current.current.onDiagnostic),
        }),
      {
        spec,
        appearance,
        structure: { autoResize: true, controlled, clickable: Boolean(onRowClick) },
        callbacks: {
          onWarn: onWarn ?? console.warn,
          onDiagnostic,
          onRowClick,
          onStateChange(next) {
            onSortChange?.(next.sort);
            onSearchChange?.(next.search);
            onPageChange?.(next.page);
          },
        },
      },
      {
        onInvalidSpec,
        onSync(action) {
          if (action === 'create' || action === 'recreate') pushed.current = current.current.state;
        },
      },
    );

    useImperativeHandle(
      ref,
      () => ({
        get instance() {
          return mount.instance();
        },
      }),
      [mount],
    );

    // Controlled reader state applies in place after the binding has the live table.
    useEffect(() => {
      const table: TableInstance | null = mount.instance();
      if (!table || !controlled) return;
      applyControlledState(table, { sort, search, page }, pushed.current);
      pushed.current = { sort, search, page };
    }, [mount, controlled, sort, search, page]);

    return (
      <div
        ref={mount.containerRef}
        className={className ? `oc-table-root ${className}` : 'oc-table-root'}
        style={style}
      />
    );
  },
);
