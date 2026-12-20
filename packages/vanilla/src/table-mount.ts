import { layoutSize } from './layout-size';
import { applyPriorityTable, syncOpenDisclosureRows } from './table-responsive';
/**
 * Table mount API: the main entry point for vanilla JS table usage.
 *
 * createTable() takes a container, spec, and options, compiles the table,
 * renders it as HTML, sets up responsive resizing, sort/search/pagination
 * interactivity, and returns a TableInstance with update/resize/export/destroy.
 *
 * Supports both controlled and uncontrolled modes:
 * - Uncontrolled (default): manages sort/search/page internally
 * - Controlled: reads state from externalState, fires onStateChange
 */

import type {
  CompileTableOptions,
  DarkMode,
  ElementRef,
  SortState,
  TableLayout,
  TableSpec,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import { elementRef } from '@opendata-ai/openchart-core';
import { compileTable, resolveDefaultTableSort } from '@opendata-ai/openchart-engine';
import { TABLE_CLEANUP_PAD_MS } from './animation';
import { watchCallback } from './binding/callbacks';
import { createEntranceLifecycle } from './entrance-lifecycle';
import type { PNGExportOptions } from './export';
import { createFontWatch, layoutFontFamilies } from './measure-text';
import type { InteractionMode, MountOptions } from './mount-types';
import { observeResize } from './resize-observer';
import { assertStaticPaintResolved } from './static-paint';
import {
  type Appearance,
  appearanceOptions,
  readAppearance,
  sameAppearance,
  watchAppearance,
} from './theme/appearance';

type TableAppearanceState = Appearance<TableSpec>;

import { attachKeyboardNav } from './table-keyboard';
import { resolveTablePresentation } from './table-presentation';
import { markSelectedColumn, positionTotalLabel, renderTable } from './table-renderer';
import type { HostSample, HostSubscription } from './theme/contract';
import { newHostIssues, reportHostIssues } from './theme/publisher';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface TableState {
  sort: SortState | null;
  search: string;
  page: number;
}

/**
 * What a table lets the reader do with its columns.
 *
 * - `'read'`: reader sorting, search and paging only.
 * - `'select'`: a header's label is a button that selects its column through
 *   `onSelect`; the sort button beside it still sorts.
 * - `'edit'`: the same as `'select'`. Tables have no edit gestures; the mode is
 *   accepted so hosts can pass every mount the same `InteractionMode`.
 */
export type TableInteractionMode = InteractionMode;

export interface TableMountOptions {
  /** Skip an entrance that already played on the instance being replaced. */
  suppressEntrance?: boolean;
  /** Receive structured warnings from compilation and publisher defaults. */
  onDiagnostic?: MountOptions['onDiagnostic'];
  /** Receive string warnings when a structured listener is absent. */
  onWarn?: MountOptions['onWarn'];
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  /** Observe container resizing (and re-apply width breakpoints). Defaults to true. */
  autoResize?: boolean;
  /** Show the OpenChart watermark. Defaults to true. */
  watermark?: boolean;
  onRowClick?: (row: Record<string, unknown>) => void;
  onStateChange?: (state: TableState) => void;
  externalState?: { sort?: SortState | null; search?: string; page?: number };
  /** `select` (or `edit`): a header's label is a button that selects its column; the sort button still sorts. Defaults to `read`. */
  interaction?: TableInteractionMode;
  /** Fired with a `column` ref when the reader selects a column in `select` mode. */
  onSelect?: (element: ElementRef) => void;
  /** Fired when the reader clears the column selection in `select` mode. */
  onDeselect?: () => void;
  /** The column drawn as selected at mount. `null` or omitted selects nothing. */
  selectedElement?: ElementRef | null;
  /**
   * CSS color for the selected column's header outline and cell fill in
   * `select` mode, so a host can match its own selection color. Defaults to
   * the theme's text color.
   */
  selectionColor?: string;
}

/** Options for `TableInstance.update`. */
export interface TableUpdateOptions {
  /** Replace both appearance options atomically. Omit to keep them or pass {} to clear. */
  appearance?: Pick<MountOptions, 'theme' | 'darkMode'>;
  /** The column drawn as selected after the update. `null` clears it; omitted keeps the current selection. */
  selectedElement?: ElementRef | null;
}

/** Options for a table's SVG or PNG export. */
export interface TableExportOptions extends PNGExportOptions {
  /** `current` (default): what the reader sees now. `initial`: spec sort, no search, first page. */
  state?: 'current' | 'initial';
}

export interface TableInstance {
  /** Re-compile and re-render with a new spec. */
  update(spec: TableSpec, options?: TableUpdateOptions): void;
  /** Replace theme overrides and dark mode without replaying the entrance. */
  setTheme(options: Pick<MountOptions, 'theme' | 'darkMode'>): void;
  /** Resample publisher styles without changing explicit appearance options. */
  refreshTheme(): void;
  /** Whether a replacement can skip the entrance. */
  hasEntered(): boolean;
  resize(): void;
  /** All filtered and sorted rows as CSV text, not just the current page. */
  export(format: 'csv'): string;
  /**
   * The table as standalone SVG text, drawn at the container's width.
   *
   * @throws Rejects when the table has not drawn or its SVG cannot be rendered.
   */
  export(format: 'svg', options?: TableExportOptions): Promise<string>;
  /**
   * The table as a PNG, drawn at the container's width times `dpi`.
   *
   * @throws Rejects when the table has not drawn or rasterizing fails.
   */
  export(format: 'png', options?: TableExportOptions): Promise<Blob>;
  getState(): TableState;
  setState(partial: Partial<TableState>): void;
  destroy(): void;
}

// ---------------------------------------------------------------------------
// CSV export
// ---------------------------------------------------------------------------

function csvEscape(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n') || value.includes('\r')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

// ---------------------------------------------------------------------------
// Sort cycling
// ---------------------------------------------------------------------------

/** Cycle the drawn sort, returning to the default after descending on a different column. */
function cycleSort(
  current: TableLayout['sort'],
  column: string,
  defaultSort: SortState | null,
): SortState | null {
  if (current?.column !== column) {
    return { column, direction: 'asc' };
  }
  if (current.direction === 'asc') {
    return { column, direction: 'desc' };
  }
  return defaultSort?.column === column ? { column, direction: 'asc' } : defaultSort;
}

// ---------------------------------------------------------------------------
// Column selection
// ---------------------------------------------------------------------------

/** A selected column: its key and its position in the spec's `columns`. */
interface ColumnSelection {
  key: string;
  index: number;
}

/** The column a host ref names; null for no ref or a ref to anything but a column. */
function toColumnSelection(ref: ElementRef | null | undefined): ColumnSelection | null {
  if (!ref || ref.type !== 'column') return null;
  return { key: ref.key, index: ref.index };
}

/** The selection while the layout still has its key at its position, else null. */
function selectionInLayout(
  selection: ColumnSelection | null,
  layout: TableLayout,
): ColumnSelection | null {
  if (!selection) return null;
  return layout.columns[selection.index]?.key === selection.key ? selection : null;
}

/** The `column` ref `onSelect` reports, with its spec path. */
function toColumnRef(selection: ColumnSelection): ElementRef {
  return elementRef.column(selection.key, selection.index, `/columns/${selection.index}`);
}

/** What `update()` changes only once the new spec compiles. */
interface PendingUpdate {
  /** The sort to compile the new spec with, in place of the current state's. */
  sort: SortState | null | undefined;
  /** Store the update's sort and selection; runs after a successful compile, before drawing. */
  commit(): void;
}

/** How one redraw compiles and what it commits besides the layout. */
interface RenderRequest {
  pending?: PendingUpdate;
  /** Keep a played entrance from replaying, as a restyle does. */
  suppressEntrance?: boolean;
  /**
   * A freshly prepared appearance to commit with the layout. Omitted redraws
   * reader state (sort, search, paging) with the committed appearance.
   */
  look?: TableAppearanceState;
  /** Deliver compile and host diagnostics. Reader redraws stay silent. */
  report?: boolean;
}

/** Placeholder viewport height: a table's height follows its rows. */
const COMPILE_HEIGHT = 600;

// ---------------------------------------------------------------------------
// Main API
// ---------------------------------------------------------------------------

/**
 * Create a table instance from a spec and mount it into a container.
 *
 * @param container - The DOM element to render into.
 * @param spec - The table spec.
 * @param options - Mount options.
 * @returns A TableInstance with update/resize/export/destroy methods.
 */
export function createTable(
  container: HTMLElement,
  spec: TableSpec,
  options?: TableMountOptions,
): TableInstance {
  let currentSpec = spec;
  // Samples the host once for the first draw; every later sample is per action.
  let accepted = readAppearance(container, spec, {
    theme: options?.theme,
    darkMode: options?.darkMode,
  });
  let reportedSample: HostSample | undefined;
  let subscription: HostSubscription | null = null;
  let currentLayout: TableLayout;
  let clickable = false;
  let wrapperElement: HTMLElement | null = null;
  let disconnectResize: (() => void) | null = null;
  let cleanupKeyboard: (() => void) | null = null;
  // Owed until a render has rows (entrance.claim): a table mounted before its
  // data arrives enters on the first update that brings some.
  // Waiting (held until seen): every re-render re-arms it on the new wrapper.
  // Playing: resizes defer and replay after it settles; other renders snap.
  const entrance = createEntranceLifecycle({
    suppressEntrance: options?.suppressEntrance,
    onDeferredResize: () => resize(),
  });
  let destroyed = false;
  // Whether the user has touched sorting. Once they have, a null sort means
  // "explicitly unsorted" and must not fall back to the spec/bar-column default.
  let sortTouched = false;
  let pendingSortAnnouncement: { sort: SortState | null; message: string } | null = null;

  // Internal state (used in uncontrolled mode)
  const internalState: TableState = {
    sort: null,
    search: '',
    page: 0,
  };

  // Debounce timers
  let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  let resizeDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * Row ids whose "More" disclosure the reader has open. Synced from the DOM
   * while priority mode is drawn and kept when it is off, so narrowing again reopens them.
   */
  const openRows = new Set<string>();

  const isControlled = options?.externalState !== undefined;
  const selectMode = options?.interaction === 'select' || options?.interaction === 'edit';
  let selectedColumn = selectMode ? toColumnSelection(options?.selectedElement) : null;

  function getState(): TableState {
    if (isControlled && options?.externalState) {
      return {
        sort: options.externalState.sort ?? null,
        search: options.externalState.search ?? '',
        page: options.externalState.page ?? 0,
      };
    }
    return { ...internalState };
  }

  function updateState(partial: Partial<TableState>): void {
    if (isControlled) {
      // In controlled mode, notify parent
      const current = getState();
      const next: TableState = {
        sort: partial.sort !== undefined ? partial.sort : current.sort,
        search: partial.search !== undefined ? partial.search : current.search,
        page: partial.page !== undefined ? partial.page : current.page,
      };
      options?.onStateChange?.(next);
    } else {
      // In uncontrolled mode, update internal state
      if (partial.sort !== undefined) {
        internalState.sort = partial.sort;
        sortTouched = true;
      }
      if (partial.search !== undefined) internalState.search = partial.search;
      if (partial.page !== undefined) internalState.page = partial.page;
      options?.onStateChange?.({ ...internalState });
    }
  }

  function compile(
    look: TableAppearanceState,
    pending: PendingUpdate | undefined,
    report: boolean,
  ): TableLayout {
    const state = getState();
    const { width } = getContainerDimensions();

    const compileOpts: CompileTableOptions = {
      width,
      height: COMPILE_HEIGHT,
      ...look.compile,
      onDiagnostic: report ? options?.onDiagnostic : undefined,
      // A reader redraw recompiles an accepted spec; its warnings went out when it was accepted.
      onWarn: report ? options?.onWarn : () => {},
      watermark: options?.watermark,
      // undefined lets the compiler apply the default. null requests the
      // original row order. Initial controlled `sort: null` defers to the default.
      sort: pending ? pending.sort : resolveEffectiveSort(state),
      search: state.search || undefined,
      page: state.page,
    };

    return compileTable(look.spec, compileOpts);
  }

  function sameSort(a: SortState | null, b: SortState | null): boolean {
    if (a === null || b === null) return a === b;
    return a.column === b.column && a.direction === b.direction;
  }

  /** The reader's sort, or undefined to let the compiler pick the default. */
  function resolveEffectiveSort(state: TableState): SortState | null | undefined {
    return sortTouched ? state.sort : (state.sort ?? undefined);
  }

  function getContainerDimensions(): { width: number; height: number } {
    const rect = layoutSize(container);
    return {
      width: Math.max(rect.width || 600, 100),
      height: Math.max(rect.height || 400, 100),
    };
  }

  /**
   * Announce a message to screen readers via the live region.
   */
  function announce(message: string): void {
    if (!wrapperElement) return;
    const liveRegion = wrapperElement.querySelector('.oc-table-live-region');
    if (liveRegion) {
      liveRegion.textContent = message;
    }
  }

  /** Row id of the "More" summary holding keyboard focus in `wrapper`, if any. */
  function focusedDisclosureRowId(wrapper: HTMLElement | null): string | null {
    const active = document.activeElement;
    if (!wrapper || !active || !wrapper.contains(active)) return null;
    return (
      active.closest('.oc-table-details summary')?.closest('tr')?.getAttribute('data-row-id') ??
      null
    );
  }

  /** Move focus to the summary of row `rowId` when that row is still drawn. */
  function focusDisclosureSummary(wrapper: HTMLElement | null, rowId: string | null): void {
    if (rowId == null) return;
    const row = [...(wrapper?.querySelectorAll<HTMLElement>('tbody tr[data-row-id]') ?? [])].find(
      (candidate) => candidate.dataset.rowId === rowId,
    );
    row?.querySelector<HTMLElement>('.oc-table-details summary')?.focus();
  }

  /**
   * Apply the responsive classes `resolveTablePresentation` picks for the
   * container width. An explicit `density` (or the deprecated `compact`) is
   * already on the wrapper from the renderer, so only automatic density
   * toggles classes here.
   */
  function applyBreakpointClass(): void {
    if (!wrapperElement) return;
    const { width } = getContainerDimensions();
    const presentation = resolveTablePresentation(
      currentSpec,
      currentLayout?.columns.length ?? 0,
      width,
    );

    wrapperElement.classList.toggle('oc-table--cards', presentation.mode === 'cards');
    syncOpenDisclosureRows(wrapperElement, openRows);
    const focusedRowId = focusedDisclosureRowId(wrapperElement);
    if (currentLayout) {
      applyPriorityTable(wrapperElement, currentLayout, presentation.mode === 'priority', openRows);
      const footer = wrapperElement.querySelector('tfoot');
      if (footer) positionTotalLabel(footer, currentLayout, presentation);
    }
    focusDisclosureSummary(wrapperElement, focusedRowId);

    if (currentSpec.density !== undefined) return;

    const condensed = presentation.density === 'condensed';
    wrapperElement.classList.toggle('oc-table--condensed', condensed);
    wrapperElement.classList.toggle('oc-table--compact', condensed);
    wrapperElement.classList.toggle('oc-table--regular', !condensed);
  }

  const watchFonts = createFontWatch(
    container,
    () => !destroyed,
    () => {
      container.dataset.ocFontsState = 'ready';
      // The header's line counts and box height come from measured widths;
      // resize() defers behind a playing entrance and keeps search focus and state.
      resize();
    },
  );

  function render(candidate = currentSpec, request: RenderRequest = {}): void {
    if (destroyed) return;
    const { pending, suppressEntrance = false, report = false } = request;
    // Only update() changes the spec, and it always prepares a look.
    const look = request.look ?? accepted;

    // Keep the previous view, state and appearance if validation or compilation rejects an edit.
    const nextLayout = compile(look, pending, report);
    pending?.commit();
    accepted = look;
    const active = document.activeElement as HTMLElement | null;
    const bodyFocused = active === wrapperElement?.querySelector('tbody');
    const focusedCell = wrapperElement?.querySelector('.oc-table-cell-focus');
    const initialCell =
      bodyFocused && focusedCell
        ? {
            rowId: focusedCell.closest('tr')?.getAttribute('data-row-id') ?? '',
            columnKey: focusedCell.getAttribute('data-column') ?? '',
          }
        : undefined;
    const headerKey = wrapperElement?.contains(active)
      ? active?.closest('th')?.getAttribute('data-column')
      : null;
    const pageAction = wrapperElement?.contains(active)
      ? active?.getAttribute('data-page-action')
      : null;
    const disclosureRowId = focusedDisclosureRowId(wrapperElement);
    currentSpec = candidate;
    // Cancel any in-flight entrance before re-rendering; one still waiting to
    // be seen (resize, sort, search, paging, update) re-arms on the new wrapper.
    const wasWaiting = entrance.reset();

    // Clean up previous keyboard nav
    if (cleanupKeyboard) {
      cleanupKeyboard();
      cleanupKeyboard = null;
    }

    // Clean up previous render, recording its open row disclosures first
    if (wrapperElement?.parentNode) {
      syncOpenDisclosureRows(wrapperElement, openRows);
      wrapperElement.parentNode.removeChild(wrapperElement);
      wrapperElement = null;
    }

    currentLayout = nextLayout;
    const shouldAnimate = entrance.claim(
      currentLayout.rows.length > 0,
      !!currentLayout.animation?.enter && (!suppressEntrance || wasWaiting),
    );
    wrapperElement = renderTable(currentLayout, container, {
      animate: shouldAnimate,
      selectColumns: selectMode,
      selectionColor: options?.selectionColor,
    });
    // An unrelated redraw can happen before a controlled host applies the requested sort.
    if (
      pendingSortAnnouncement &&
      sameSort(currentLayout.sort ?? null, pendingSortAnnouncement.sort)
    ) {
      announce(pendingSortAnnouncement.message);
      pendingSortAnnouncement = null;
    }

    // Set up the entrance on first animated render. It holds paused until the
    // table scrolls into view; the cleanup only starts once it plays.
    // Under reduced motion nothing plays, so no entrance window opens.
    if (shouldAnimate && wrapperElement && currentLayout.animation?.enter) {
      entrance.arm({
        container,
        root: wrapperElement,
        trigger: currentLayout.animation.enter.trigger,
        fallbackPadMs: TABLE_CLEANUP_PAD_MS,
      });
    }

    // The accepted mode, as the layout resolved it.
    container.classList.toggle('oc-dark', currentLayout.theme.isDark);

    // Apply responsive breakpoint
    applyBreakpointClass();

    if (selectMode) {
      selectedColumn = selectionInLayout(selectedColumn, currentLayout);
      markSelectedColumn(wrapperElement, selectedColumn?.index ?? null);
    }

    // Wire up event handlers
    wireEvents();

    // Wire up keyboard navigation
    if (wrapperElement) {
      cleanupKeyboard = attachKeyboardNav({
        wrapper: wrapperElement,
        initialCell,
        get onRowActivate() {
          return clickable ? activateRow : undefined;
        },
        onSort: sortColumn,
        onClearSearch: () => {
          if (searchDebounceTimer !== null) clearTimeout(searchDebounceTimer);
          searchDebounceTimer = null;
          updateState({ search: '', page: 0 });
          if (!isControlled) {
            rerender();
          }
          wrapperElement?.querySelector<HTMLElement>('tbody')?.focus();
          announce('Search cleared');
        },
        onAnnounce: announce,
        onSelectColumn: selectMode ? selectColumn : undefined,
        releaseEmptySearchEscape: selectMode,
      });
    }
    if (bodyFocused) wrapperElement?.querySelector<HTMLElement>('tbody')?.focus();
    else if (disclosureRowId != null) focusDisclosureSummary(wrapperElement, disclosureRowId);
    else if (headerKey) {
      [...(wrapperElement?.querySelectorAll<HTMLElement>('th[data-column]') ?? [])]
        .find((element) => element.dataset.column === headerKey)
        ?.focus();
    } else if (pageAction) {
      const buttons = [
        ...(wrapperElement?.querySelectorAll<HTMLButtonElement>('[data-page-action]') ?? []),
      ];
      (
        buttons.find((button) => button.dataset.pageAction === pageAction && !button.disabled) ??
        buttons.find((button) => !button.disabled) ??
        wrapperElement?.querySelector<HTMLElement>('tbody')
      )?.focus();
    }
    watchFonts(layoutFontFamilies(look.family, currentLayout.chrome));
    if (report) {
      const width = currentLayout.width ?? getContainerDimensions().width;
      const issues = newHostIssues(look, reportedSample);
      reportedSample = look;
      if (issues.length)
        reportHostIssues({ ...look, issues }, { width, height: COMPILE_HEIGHT }, options);
    }
    // A fresh sample is now the accepted one: drop older queued deliveries and track the mode.
    if (request.look) subscription?.rebind();
  }

  function wireEvents(): void {
    if (!wrapperElement) return;

    // Sort click handlers on thead buttons
    const sortBtns = wrapperElement.querySelectorAll('[data-sort-column]');
    for (const btn of sortBtns) {
      btn.addEventListener('click', handleSortClick);
    }

    // Search input
    const searchInput = wrapperElement.querySelector(
      '.oc-table-search input',
    ) as HTMLInputElement | null;
    if (searchInput) {
      searchInput.addEventListener('input', handleSearchInput);
    }

    if (selectMode) {
      for (const btn of wrapperElement.querySelectorAll('.oc-table-col-select')) {
        btn.addEventListener('click', handleColumnSelectClick);
      }
      // On the wrapper, so Escape deselects whatever is drawn, the empty state included.
      wrapperElement.addEventListener('keydown', handleDeselectKeydown);
    }

    // Pagination buttons
    const pageButtons = wrapperElement.querySelectorAll('[data-page-action]');
    for (const btn of pageButtons) {
      btn.addEventListener('click', handlePageClick);
    }

    if (clickable) wireRowClick(true);
  }

  function activateRow(rowId: string) {
    const row = currentLayout.rows.find((item) => item.id === rowId);
    if (row) options?.onRowClick?.(row.data);
  }

  function wireRowClick(active: boolean) {
    clickable = active;
    if (!wrapperElement) return;
    wrapperElement.classList.toggle('oc-table--clickable', active);
    for (const row of wrapperElement.querySelectorAll('tbody tr')) {
      if (active) row.addEventListener('click', handleRowClick);
      else row.removeEventListener('click', handleRowClick);
    }
  }

  function handleSortClick(e: Event): void {
    const btn = e.currentTarget as HTMLElement;
    const column = btn.getAttribute('data-sort-column');
    if (column) sortColumn(column);
  }

  function sortColumn(column: string): void {
    const target = currentLayout.columns.find((col) => col.key === column);
    if (destroyed || !target) return;

    const label = target.label ?? column;
    const defaultSort = resolveDefaultTableSort(currentSpec, currentLayout.columns);
    const newSort = cycleSort(currentLayout.sort, column, defaultSort);
    let message: string;
    if (!newSort) {
      message = `Sort cleared for ${label}`;
    } else if (newSort.column !== column) {
      message = 'Default order';
    } else {
      const dir = newSort.direction === 'asc' ? 'ascending' : 'descending';
      message = `Sorted by ${label} ${dir}`;
    }
    // Queue before notifying the host, which may render the new sort synchronously.
    pendingSortAnnouncement = { sort: newSort, message };

    if (!isControlled && defaultSort && sameSort(newSort, defaultSort)) {
      dropReaderSort(null);
      updateState({ page: 0 });
    } else {
      updateState({ sort: newSort, page: 0 });
    }
    if (!isControlled) rerender();
  }

  function handleColumnSelectClick(e: Event): void {
    const button = e.currentTarget as HTMLElement;
    selectColumn(Number(button.dataset.columnIndex));
  }

  /** Select the column at `index` for the host and mark it. */
  function selectColumn(index: number): void {
    const column = currentLayout.columns[index];
    if (!column || !wrapperElement) return;
    selectedColumn = { key: column.key, index };
    markSelectedColumn(wrapperElement, index);
    options?.onSelect?.(toColumnRef(selectedColumn));
  }

  /** Escape that no control inside the table already handled, such as clearing a search. */
  function handleDeselectKeydown(e: KeyboardEvent): void {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    deselectColumn();
  }

  /** Clear the reader's column selection and tell the host. */
  function deselectColumn(): void {
    if (!selectedColumn) return;
    selectedColumn = null;
    if (wrapperElement) markSelectedColumn(wrapperElement, null);
    options?.onDeselect?.();
  }

  function handleSearchInput(e: Event): void {
    const input = e.target as HTMLInputElement;
    const query = input.value;

    if (searchDebounceTimer !== null) {
      clearTimeout(searchDebounceTimer);
    }

    searchDebounceTimer = setTimeout(() => {
      searchDebounceTimer = null;
      updateState({ search: query, page: 0 });

      if (!isControlled) {
        rerender();
        // Announce the filtered count across all pages; rows holds one page.
        const rowCount = currentLayout?.pagination?.totalRows ?? currentLayout?.rows?.length ?? 0;
        if (query) {
          announce(`${rowCount} result${rowCount !== 1 ? 's' : ''} found`);
        }
      }
    }, 200);
  }

  function handlePageClick(e: Event): void {
    const btn = e.currentTarget as HTMLElement;
    const action = btn.getAttribute('data-page-action');
    const state = getState();

    if (action === 'prev' && state.page > 0) {
      updateState({ page: state.page - 1 });
    } else if (action === 'next') {
      updateState({ page: state.page + 1 });
    }

    if (!isControlled) {
      rerender();
    }
  }

  function handleRowClick(e: Event): void {
    const tr = e.currentTarget as HTMLElement;
    const rowId = tr.getAttribute('data-row-id');
    if (!rowId || !currentLayout) return;

    activateRow(rowId);
  }

  /**
   * Re-render the table, preserving search input focus across the DOM rebuild.
   */
  function rerender(candidate = currentSpec, request: RenderRequest = {}): void {
    if (destroyed) return;

    // Capture current search input state before re-render
    const searchInput = wrapperElement?.querySelector(
      '.oc-table-search input',
    ) as HTMLInputElement | null;
    const hadFocus = searchInput && document.activeElement === searchInput;
    const pendingQuery = searchDebounceTimer !== null ? searchInput?.value : undefined;
    const selectionStart = searchInput?.selectionStart ?? 0;
    const selectionEnd = searchInput?.selectionEnd ?? 0;

    render(candidate, request);

    // Restore search focus after re-render
    if (hadFocus) {
      const newInput = wrapperElement?.querySelector(
        '.oc-table-search input',
      ) as HTMLInputElement | null;
      if (newInput) {
        if (pendingQuery !== undefined) newInput.value = pendingQuery;
        newInput.focus();
        newInput.setSelectionRange(selectionStart, selectionEnd);
      }
    }
  }

  function update(newSpec: TableSpec, updateOptions?: TableUpdateOptions): void {
    if (destroyed) return;
    // The spec is unchecked until it compiles: a null or missing root must reach the
    // compiler, which rejects it with its typed error, instead of failing this read.
    const specSort = newSpec?.sort ?? null;
    const specSortChanged = !sameSort(specSort, currentSpec.sort ?? null);
    const selection =
      selectMode && updateOptions?.selectedElement !== undefined
        ? toColumnSelection(updateOptions.selectedElement)
        : selectedColumn;

    const look = readAppearance(
      container,
      newSpec,
      appearanceOptions(updateOptions?.appearance, accepted.options),
      accepted,
    );

    // A spec without a sort compiles to its default order, as an untouched table does.
    rerender(newSpec, {
      pending: {
        sort: specSortChanged ? (specSort ?? undefined) : resolveEffectiveSort(getState()),
        commit() {
          if (specSortChanged) dropReaderSort(specSort);
          selectedColumn = selection;
        },
      },
      look,
      report: true,
    });
    if (specSortChanged && isControlled) options?.onStateChange?.(getState());
  }

  /**
   * Hand sorting back to the spec when its sort changes or an uncontrolled
   * reader returns to the default. For a spec change, update() tells the
   * controlled host after drawing the new sort.
   */
  function dropReaderSort(specSort: SortState | null): void {
    sortTouched = false;
    if (isControlled && options?.externalState) {
      options.externalState.sort = specSort;
      return;
    }
    internalState.sort = null;
  }

  function resize(): void {
    if (destroyed) return;
    if (!entrance.admitResize()) return;
    const look = readAppearance(container, currentSpec, accepted.options, accepted);
    rerender(currentSpec, {
      look,
      report: !sameAppearance(look, accepted),
    });
  }

  /** Redraw with new appearance inputs, keeping reader state and a played entrance. */
  function restyle(look: TableAppearanceState): void {
    if (
      look.options === accepted.options &&
      look.faces !== accepted.faces &&
      !entrance.admitResize()
    )
      return;
    rerender(currentSpec, { suppressEntrance: true, look, report: true });
  }

  function doExport(format: 'csv'): string;
  function doExport(format: 'svg', exportOptions?: TableExportOptions): Promise<string>;
  function doExport(format: 'png', exportOptions?: TableExportOptions): Promise<Blob>;
  function doExport(
    format: 'csv' | 'svg' | 'png',
    exportOptions?: TableExportOptions,
  ): string | Promise<string | Blob> {
    if (format === 'csv') return exportCSVText();
    if (format === 'svg' || format === 'png') {
      assertStaticPaintResolved(accepted.unresolved);
      const input = {
        spec: accepted.spec,
        width: getContainerDimensions().width,
        state: drawnState(),
        options: options ?? {},
        appearance: accepted,
      };
      // Loaded on first use, so tables that never export an image skip the static renderer.
      return import('./table-export').then(({ exportTable }) =>
        exportTable(input, format, exportOptions),
      );
    }
    throw new Error(`Unsupported export format: ${format}. Use 'csv', 'svg' or 'png'.`);
  }

  /** The state the reader sees now, with the sort the layout resolved; null before a draw. */
  function drawnState(): TableState | null {
    if (!wrapperElement || !currentLayout) return null;
    return { ...getState(), sort: currentLayout.sort ?? null };
  }

  function exportCSVText(): string {
    // Export all filtered/sorted data (not just current page)
    // Re-compile without pagination
    const state = getState();
    const { width } = getContainerDimensions();

    const fullLayout = compileTable(
      { ...accepted.spec, pagination: false },
      {
        width,
        height: COMPILE_HEIGHT,
        ...accepted.compile,
        // The drawn table already reported this spec's warnings.
        onWarn: () => {},
        sort: resolveEffectiveSort(state),
        search: state.search || undefined,
        // No page/pageSize: get all rows
      },
    );

    const headers = fullLayout.columns.map((c) => c.label);
    const csvRows = [headers.map(csvEscape).join(',')];

    for (const row of fullLayout.rows) {
      const values = row.cells.map((cell) => csvEscape(cell.formattedValue));
      csvRows.push(values.join(','));
    }

    return csvRows.join('\n');
  }

  function setState(partial: Partial<TableState>): void {
    if (destroyed) return;
    // An explicit replacement wins over queued typing. No-op framework sync
    // and unrelated state changes must leave the reader's pending edit intact.
    if (
      partial.search !== undefined &&
      partial.search !== getState().search &&
      searchDebounceTimer !== null
    ) {
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = null;
    }

    // In controlled mode compile() reads from options.externalState, so
    // updating internalState alone would be ignored. Push the new values onto
    // externalState (the source getState() reads) so the render reflects them.
    // An explicit sort that actually changes the state -- including a change
    // to null -- is the caller taking a position on sorting, so from here on a
    // null sort means "cleared", not "no opinion". A no-op sync (the React and
    // Svelte wrappers push their initial `sort: null` on mount) must not count,
    // or spec.sort would be dropped before the first interaction.
    if (partial.sort !== undefined && !sameSort(partial.sort, getState().sort)) {
      sortTouched = true;
    }

    if (isControlled && options?.externalState) {
      if (partial.sort !== undefined) options.externalState.sort = partial.sort;
      if (partial.search !== undefined) options.externalState.search = partial.search;
      if (partial.page !== undefined) options.externalState.page = partial.page;
    } else {
      if (partial.sort !== undefined) internalState.sort = partial.sort;
      if (partial.search !== undefined) internalState.search = partial.search;
      if (partial.page !== undefined) internalState.page = partial.page;
    }

    rerender();
  }

  function destroy(): void {
    if (destroyed) return;
    destroyed = true;
    stopRowClick?.();
    pendingSortAnnouncement = null;

    entrance.destroy();
    subscription?.dispose();
    subscription = null;
    if (cleanupKeyboard) {
      cleanupKeyboard();
      cleanupKeyboard = null;
    }
    if (searchDebounceTimer !== null) {
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = null;
    }
    if (resizeDebounceTimer !== null) {
      clearTimeout(resizeDebounceTimer);
      resizeDebounceTimer = null;
    }
    if (disconnectResize) {
      disconnectResize();
      disconnectResize = null;
    }
    if (wrapperElement?.parentNode) {
      wrapperElement.parentNode.removeChild(wrapperElement);
      wrapperElement = null;
    }
    container.classList.remove('oc-dark');
  }

  const stopRowClick = watchCallback(options?.onRowClick, wireRowClick);
  // Initial render
  render(currentSpec, { look: accepted, report: true });
  subscription = watchAppearance(container, () => accepted, restyle);

  // Set up responsive resize with breakpoint detection
  if (options?.autoResize !== false) {
    // A table's height comes from its rows, so only a width change needs a new
    // layout. Re-rendering on height would replace an open row disclosure as
    // soon as opening it grows an auto-height container (#158).
    let lastWidth: number | null = null;
    disconnectResize = observeResize(container, (width) => {
      if (lastWidth !== null && width === lastWidth) return;
      lastWidth = width;
      if (resizeDebounceTimer !== null) {
        clearTimeout(resizeDebounceTimer);
      }
      resizeDebounceTimer = setTimeout(() => {
        resizeDebounceTimer = null;
        // Update breakpoint class without full re-render when possible
        applyBreakpointClass();
        resize();
      }, 100);
    });
  }

  return {
    update,
    hasEntered: () => entrance.entered,
    refreshTheme(): void {
      if (destroyed) return;
      const next = readAppearance(container, currentSpec, accepted.options, accepted);
      if (!sameAppearance(next, accepted)) restyle(next);
      else subscription?.rebind();
    },
    setTheme(next: Pick<MountOptions, 'theme' | 'darkMode'>): void {
      if (destroyed) return;
      restyle(
        readAppearance(container, currentSpec, appearanceOptions(next, accepted.options), accepted),
      );
    },
    resize,
    export: doExport,
    getState,
    setState,
    destroy,
  };
}
