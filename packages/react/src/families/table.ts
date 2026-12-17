/**
 * The table family for the shared binding, used by both `<DataTable>` and `useTable`.
 * Controlled sort, search and page stay out of the structure: they apply in place through
 * `setState`, so the focused cell survives.
 */
import type { CompileOptions, ElementRef, SortState, TableSpec } from '@opendata-ai/openchart-core';
import { compileTable } from '@opendata-ai/openchart-engine';
import {
  createTable,
  type MountFamily,
  type TableInstance,
  type TableMountOptions,
  type TableState,
  type TableUpdateOptions,
} from '@opendata-ai/openchart-vanilla';
import { PREFLIGHT } from '../binding/preflight';

/** Controlled column selection: `undefined` leaves the table alone, `null` clears once. */
export type TableCues = Pick<TableUpdateOptions, 'selectedElement'>;

/** Creation-only options. Changing one recreates the table without replaying its entrance. */
export interface TableStructure {
  autoResize?: boolean;
  watermark?: boolean;
  interaction?: TableMountOptions['interaction'];
  selectionColor?: string;
  /** Whether sort, search and page come from the host. Their values never recreate. */
  controlled: boolean;
}

/** Callbacks the binding keeps current. `onWarn` always has a sink, the console by default. */
export type TableCallbacks = {
  onWarn: (message: string) => void;
  onDiagnostic?: CompileOptions['onDiagnostic'];
  onRowClick?: (row: Record<string, unknown>) => void;
  onStateChange?: (state: TableState) => void;
  onSelect?: (element: ElementRef) => void;
  onDeselect?: () => void;
};

/** Reader state supplied by the host in controlled mode. */
export interface ControlledTableState {
  sort?: SortState | null;
  search?: string;
  page?: number;
}

/** What the family reads from the current render besides the binding input. */
export interface TableHost {
  /** The controlled state a new instance starts from. */
  controlledState(): ControlledTableState | undefined;
  /** Whether the current render supplies a structured warning listener. */
  listensForDiagnostics(): boolean;
}

/**
 * Checks a table draft with its typed compiler before a structural teardown.
 *
 * @throws The engine's `INVALID_SPEC` error for an unusable draft, null root included.
 */
export function preflightTable(spec: TableSpec): void {
  compileTable(spec, PREFLIGHT);
}

/** Creates the table family for one container. */
export function tableFamily(
  container: HTMLElement,
  host: TableHost,
): MountFamily<TableInstance, TableSpec, TableCues, TableStructure, TableCallbacks> {
  return {
    validate: preflightTable,
    create(m) {
      const { controlled, ...structure } = m.structure ?? { controlled: false };
      const diagnostic = m.callback('onDiagnostic');
      const state = controlled ? host.controlledState() : undefined;
      return createTable(container, m.spec, {
        ...structure,
        ...m.appearance,
        suppressEntrance: m.suppressEntrance,
        selectedElement: m.cues.selectedElement,
        // The table mutates this object as the host pushes new state, so it is a copy.
        externalState: state && {
          sort: state.sort ?? null,
          search: state.search ?? '',
          page: state.page ?? 0,
        },
        onWarn: m.callback('onWarn'),
        // Read per render, so a listener added later takes over at once.
        get onDiagnostic() {
          return host.listensForDiagnostics() ? diagnostic : undefined;
        },
        // Always wired, as in Vue and Svelte: adding, replacing or removing the handler
        // later reaches the live table without a rebuild that would drop focus and state.
        onRowClick: m.callback('onRowClick'),
        onStateChange: m.callback('onStateChange'),
        onSelect: m.callback('onSelect'),
        onDeselect: m.callback('onDeselect'),
      });
    },
  };
}

/**
 * Pushes host-controlled reader state into the live table when it differs from the last push.
 *
 * @returns Whether the table received new state.
 */
export function applyControlledState(
  table: TableInstance,
  next: ControlledTableState,
  last: ControlledTableState | undefined,
): boolean {
  const sort = next.sort ?? null;
  const search = next.search ?? '';
  const page = next.page ?? 0;
  if (
    last &&
    sameSort(sort, last.sort ?? null) &&
    search === (last.search ?? '') &&
    page === (last.page ?? 0)
  )
    return false;
  table.setState({ sort, search, page });
  return true;
}

function sameSort(a: SortState | null, b: SortState | null): boolean {
  return a === b || (!!a && !!b && a.column === b.column && a.direction === b.direction);
}
