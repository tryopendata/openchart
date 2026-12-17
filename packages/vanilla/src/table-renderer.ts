/**
 * Table renderer: produces semantic HTML from a TableLayout.
 *
 * renderTable() creates the full DOM structure: chrome, search bar,
 * scrollable table with sticky column support, pagination, and footer.
 * The returned element replaces or appends to the given container.
 */

import type {
  ResolvedChromeElement,
  ResolvedColumn,
  TableLayout,
  TableRow,
} from '@opendata-ai/openchart-core';
import { isSafeLink } from '@opendata-ai/openchart-core';
import { clampStaggerDelay } from '@opendata-ai/openchart-engine';
import { stampAnimationVars } from './animation-vars';
import { applySrOnlyStyles } from './dom-helpers';
import { createRenderContext, pageIdScope } from './render-context';
import { createAttributionFooter } from './renderers/attribution-footer';
import { chromeText } from './renderers/chrome';
import { renderChromeLogo } from './renderers/logo';
import { renderCell } from './renderers/table-cells';
import {
  type TablePresentation,
  TOTAL_LABEL_ROW_CLASS,
  totalLabelPlacement,
} from './table-presentation';
import { stampThemeProperties } from './theme-tokens';

/** Options for renderTable(). */
export interface TableRenderOptions {
  /** Whether to apply entrance animation on this render. */
  animate?: boolean;
  /** Draw each header label as a button that selects its column (`interaction: 'select'`). */
  selectColumns?: boolean;
  /** The color `table-select.css` draws the selected column in; the theme's text color when omitted. */
  selectionColor?: string;
}

/** Custom property `table-select.css` reads the selection color from. */
const SELECTION_COLOR_PROPERTY = '--oc-table-selection-color';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Chrome rendering
// ---------------------------------------------------------------------------

function createChromeText(
  element: ResolvedChromeElement,
  className: string,
  bodyFamily: string,
  explicitAlign?: boolean,
): HTMLElement {
  const link = element.href && isSafeLink(element.href) ? document.createElement('a') : null;
  const text = link ?? document.createElement('div');
  text.className = className;
  text.textContent = chromeText(element);
  if (element.style.fontFamily !== bodyFamily) text.style.fontFamily = element.style.fontFamily;
  if (element.style.textAnchor === 'middle') text.style.textAlign = 'center';
  else if (element.style.textAnchor === 'end') text.style.textAlign = 'right';
  else if (explicitAlign) text.style.textAlign = 'left';
  if (link) {
    link.classList.add('oc-chrome-link');
    link.setAttribute('href', element.href!);
    link.setAttribute('target', '_blank');
    link.setAttribute('rel', 'noopener noreferrer');
  }
  return text;
}

function positionChromeText(text: HTMLElement, element: ResolvedChromeElement): void {
  text.style.position = 'absolute';
  text.style.left = `${element.x}px`;
  text.style.top = `${element.y}px`;
  text.style.width = `${element.maxWidth}px`;
  text.style.margin = '0';
  if (element.style.textAnchor === 'middle') text.style.transform = 'translateX(-50%)';
  else if (element.style.textAnchor === 'end') text.style.transform = 'translateX(-100%)';
}

/** Create chrome (title/subtitle or source/footer) block. */
function renderChromeBlock(
  layout: TableLayout,
  position: 'header' | 'footer',
): HTMLDivElement | null {
  const chrome = layout.chrome;

  if (position === 'header') {
    const topLogo = chrome.logo?.position.startsWith('top');
    if (!chrome.title && !chrome.subtitle && !topLogo) return null;

    const div = document.createElement('div');
    div.className = 'oc-chrome';
    if (topLogo && chrome.logo) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('width', '100%');
      svg.setAttribute('height', String(chrome.topHeight + layout.theme.spacing.padding));
      svg.setAttribute(
        'viewBox',
        `0 0 ${layout.width ?? 600} ${chrome.topHeight + layout.theme.spacing.padding}`,
      );
      svg.style.position = 'absolute';
      svg.style.left = '0';
      svg.style.top = '0';
      svg.style.pointerEvents = 'none';
      div.style.position = 'relative';
      div.style.padding = '0';
      div.style.height = `${chrome.topHeight + layout.theme.spacing.padding}px`;
      renderChromeLogo(svg, chrome, 0, createRenderContext());
      div.appendChild(svg);
    }

    if (chrome.title) {
      const title = createChromeText(
        chrome.title,
        'oc-table-title',
        layout.theme.fonts.family,
        layout.theme.chrome.title.align === 'left',
      );
      if (topLogo) positionChromeText(title, chrome.title);
      div.appendChild(title);
    }
    if (chrome.subtitle) {
      const subtitle = createChromeText(
        chrome.subtitle,
        'oc-table-subtitle',
        layout.theme.fonts.family,
        layout.theme.chrome.subtitle.align === 'left',
      );
      if (topLogo) positionChromeText(subtitle, chrome.subtitle);
      div.appendChild(subtitle);
    }

    return div;
  }

  // Footer position
  if (!chrome.source && !chrome.footer) return null;

  const div = document.createElement('div');
  div.className = 'oc-chrome oc-chrome-footer';

  if (chrome.source) {
    div.appendChild(
      createChromeText(
        chrome.source,
        'oc-table-source',
        layout.theme.fonts.family,
        layout.theme.chrome.source.align === 'left',
      ),
    );
  }
  if (chrome.footer) {
    div.appendChild(
      createChromeText(
        chrome.footer,
        'oc-table-footer-text',
        layout.theme.fonts.family,
        layout.theme.chrome.footer.align === 'left',
      ),
    );
  }

  return div;
}

// ---------------------------------------------------------------------------
// Table head
// ---------------------------------------------------------------------------

/** A header label that selects its column; `data-column-index` is the column's spec position. */
function renderColumnSelectButton(label: string, index: number): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'oc-table-col-select';
  button.setAttribute('aria-pressed', 'false');
  button.setAttribute('data-column-index', String(index));
  button.textContent = label;
  return button;
}

function renderThead(
  columns: ResolvedColumn[],
  sort: TableLayout['sort'],
  selectColumns: boolean,
): HTMLTableSectionElement {
  const thead = document.createElement('thead');
  thead.setAttribute('role', 'rowgroup');
  const tr = document.createElement('tr');
  tr.setAttribute('role', 'row');

  for (const [index, col] of columns.entries()) {
    const th = document.createElement('th');
    th.setAttribute('scope', 'col');
    th.setAttribute('role', 'columnheader');
    th.style.textAlign = col.align;
    th.style.width = `${col.width}px`;

    // Sort state: use 'ascending'/'descending' per WAI-ARIA spec
    let ariaSortValue: string = 'none';
    if (sort && sort.column === col.key) {
      ariaSortValue = sort.direction === 'asc' ? 'ascending' : 'descending';
    }
    th.setAttribute('aria-sort', ariaSortValue);
    th.setAttribute('data-column', col.key);

    th.appendChild(
      selectColumns
        ? renderColumnSelectButton(col.label, index)
        : document.createTextNode(col.label),
    );

    // Sort button
    if (col.sortable) {
      const btn = document.createElement('button');
      btn.className = 'oc-table-sort-btn';
      btn.setAttribute('aria-label', `Sort by ${col.label}`);
      btn.setAttribute('data-sort-column', col.key);
      btn.type = 'button';
      th.appendChild(btn);
    }

    tr.appendChild(th);
  }

  thead.appendChild(tr);
  return thead;
}

// ---------------------------------------------------------------------------
// Table body
// ---------------------------------------------------------------------------

function renderTbody(rows: TableRow[], columns: ResolvedColumn[]): HTMLTableSectionElement {
  const tbody = document.createElement('tbody');
  tbody.setAttribute('role', 'rowgroup');

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    const tr = document.createElement('tr');
    tr.setAttribute('role', 'row');
    tr.setAttribute('data-row-id', row.id);
    tr.style.setProperty('--oc-row-index', String(r));

    for (let c = 0; c < columns.length; c++) {
      const cell = row.cells[c];
      if (!cell) continue;

      const td = renderCell(cell);
      td.setAttribute('role', 'gridcell');
      td.setAttribute('data-column', columns[c].key);
      td.style.textAlign = columns[c].align;
      // Cards mode (below 400px) hides the header and prints these instead;
      // the CSS reads them through `content: attr(data-label)`.
      td.setAttribute('data-label', columns[c].label);
      td.setAttribute('data-priority', String(columns[c].priority));
      tr.appendChild(td);
    }

    tbody.appendChild(tr);
  }

  return tbody;
}

// ---------------------------------------------------------------------------
// Totals footer
// ---------------------------------------------------------------------------

/**
 * The totals footer: an optional spanning label row, then the sums row with
 * one cell per column. The sums row is named by the label for assistive
 * technology, so the visible label row is hidden from it.
 */
function renderTfoot(
  layout: TableLayout,
  totalRow: NonNullable<TableLayout['totalRow']>,
): HTMLTableSectionElement {
  const tfoot = document.createElement('tfoot');
  tfoot.className = 'oc-table-total';
  tfoot.setAttribute('role', 'rowgroup');
  const sums = renderTotalSums(totalRow, layout.columns);
  if (totalRow.label) sums.setAttribute('aria-label', totalRow.label);
  tfoot.appendChild(sums);
  positionTotalLabel(tfoot, layout);
  return tfoot;
}

/** Keep the label visible when a phone layout hides or restores the leading column. */
export function positionTotalLabel(
  tfoot: HTMLTableSectionElement,
  layout: TableLayout,
  presentation?: TablePresentation,
): void {
  const totalRow = layout.totalRow;
  if (!totalRow?.label) return;
  const placement = totalLabelPlacement(layout, presentation);
  // Count the visible cells after priority mode has added its Details column.
  const columnCount = tfoot.querySelectorAll('tr:last-child td:not([hidden])').length;
  const first = tfoot.querySelector('tr:last-child td');
  if (first && !totalRow.cells[0]?.formattedValue)
    first.textContent = placement === 'cell' ? totalRow.label : '';
  const heading = tfoot.querySelector<HTMLTableCellElement>(`.${TOTAL_LABEL_ROW_CLASS} td`);
  if (placement === 'cell') heading?.parentElement?.remove();
  else if (heading) heading.colSpan = columnCount;
  else tfoot.prepend(renderTotalLabelRow(totalRow.label, columnCount));
}

/** The label on its own line above the sums, spanning every column. */
function renderTotalLabelRow(label: string, columnCount: number): HTMLTableRowElement {
  const tr = document.createElement('tr');
  tr.className = TOTAL_LABEL_ROW_CLASS;
  tr.setAttribute('aria-hidden', 'true');
  const td = document.createElement('td');
  td.colSpan = columnCount;
  td.textContent = label;
  tr.appendChild(td);
  return tr;
}

/** Each sum keeps its own column even when the first cell is occupied. */
function renderTotalSums(
  totalRow: NonNullable<TableLayout['totalRow']>,
  columns: ResolvedColumn[],
): HTMLTableRowElement {
  const tr = document.createElement('tr');
  tr.setAttribute('role', 'row');
  for (let c = 0; c < columns.length; c++) {
    const cell = totalRow.cells[c];
    const td = cell ? renderCell(cell) : document.createElement('td');
    td.setAttribute('role', 'gridcell');
    td.setAttribute('data-column', columns[c].key);
    td.style.textAlign = columns[c].align;
    td.setAttribute('data-label', columns[c].label);
    td.setAttribute('data-priority', String(columns[c].priority));
    tr.appendChild(td);
  }
  return tr;
}

// ---------------------------------------------------------------------------
// Search bar
// ---------------------------------------------------------------------------

function renderSearchBar(layout: TableLayout): HTMLDivElement | null {
  if (!layout.search.enabled) return null;

  const div = document.createElement('div');
  div.className = 'oc-table-search';

  const input = document.createElement('input');
  input.type = 'search';
  input.placeholder = layout.search.placeholder;
  input.setAttribute('aria-label', 'Search table');
  input.value = layout.search.query;

  div.appendChild(input);
  return div;
}

// ---------------------------------------------------------------------------
// Pagination
// ---------------------------------------------------------------------------

function renderPagination(layout: TableLayout): HTMLDivElement | null {
  if (!layout.pagination) return null;

  const { page, pageSize, totalRows, totalPages } = layout.pagination;

  const div = document.createElement('div');
  div.className = 'oc-table-pagination';

  const info = document.createElement('span');
  info.className = 'oc-table-pagination-info';

  if (totalRows === 0) {
    info.textContent = 'No results';
  } else {
    const start = page * pageSize + 1;
    const end = Math.min((page + 1) * pageSize, totalRows);
    info.textContent = `Showing ${start}-${end} of ${totalRows}`;
  }

  div.appendChild(info);

  const btnGroup = document.createElement('span');
  btnGroup.className = 'oc-table-pagination-btns';

  const prevBtn = document.createElement('button');
  prevBtn.setAttribute('aria-label', 'Previous page');
  prevBtn.setAttribute('data-page-action', 'prev');
  prevBtn.textContent = 'Prev';
  prevBtn.disabled = page <= 0;
  btnGroup.appendChild(prevBtn);

  const nextBtn = document.createElement('button');
  nextBtn.setAttribute('aria-label', 'Next page');
  nextBtn.setAttribute('data-page-action', 'next');
  nextBtn.textContent = 'Next';
  nextBtn.disabled = page >= totalPages - 1;
  btnGroup.appendChild(nextBtn);

  div.appendChild(btnGroup);
  return div;
}

// ---------------------------------------------------------------------------
// Empty state
// ---------------------------------------------------------------------------

function renderEmptyState(message: string): HTMLDivElement {
  const div = document.createElement('div');
  div.className = 'oc-table-empty';
  div.setAttribute('aria-live', 'polite');
  div.textContent = message;
  return div;
}

// ---------------------------------------------------------------------------
// Main render
// ---------------------------------------------------------------------------

/**
 * Render a TableLayout into a full DOM structure.
 *
 * @param layout - The compiled table layout.
 * @param container - The container element to render into.
 * @returns The wrapper element that was created.
 */
export function renderTable(
  layout: TableLayout,
  container: HTMLElement,
  opts?: TableRenderOptions,
): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.className = 'oc-table-wrapper';

  // Apply theme colors as CSS custom properties so table CSS picks them up.
  // Without this, dark-background themes show invisible text since the
  // CSS defaults (--oc-text etc.) are light-mode values.
  const { theme, chrome } = layout;
  if (theme) {
    stampThemeProperties(wrapper, theme, 'table');
    const colors = theme._authored?.colors;
    if (!Array.isArray(colors) && colors?.gridline !== undefined)
      wrapper.style.setProperty('--_oc-table-control-border', theme.colors.gridline);
  }
  // Paint the theme background like a chart does: transparent by default, so
  // the table sits on the host surface instead of the mode's canvas token.
  if (theme) wrapper.style.background = theme.colors.background;

  // Set computed chrome CSS custom properties so chrome elements pick up
  // theme-resolved values via CSS fallbacks (e.g. --oc-title-computed-size).
  {
    const s = wrapper.style;
    if (chrome.title) {
      s.setProperty('--oc-title-computed-size', `${chrome.title.style.fontSize}px`);
      s.setProperty('--oc-title-computed-weight', String(chrome.title.style.fontWeight));
      s.setProperty('--oc-title-computed-color', chrome.title.style.fill);
    }
    if (chrome.subtitle) {
      s.setProperty('--oc-subtitle-computed-size', `${chrome.subtitle.style.fontSize}px`);
      s.setProperty('--oc-subtitle-computed-weight', String(chrome.subtitle.style.fontWeight));
      s.setProperty('--oc-subtitle-computed-color', chrome.subtitle.style.fill);
    }
    if (chrome.source) {
      s.setProperty('--oc-source-computed-size', `${chrome.source.style.fontSize}px`);
      s.setProperty('--oc-source-computed-color', chrome.source.style.fill);
    }
    if (chrome.footer) {
      s.setProperty('--oc-footer-computed-size', `${chrome.footer.style.fontSize}px`);
      s.setProperty('--oc-footer-computed-color', chrome.footer.style.fill);
    }
  }

  if (opts?.selectColumns && opts.selectionColor) {
    wrapper.style.setProperty(SELECTION_COLOR_PROPERTY, opts.selectionColor);
  }

  // Apply class modifiers
  wrapper.classList.add(`oc-table--${layout.density}`);
  if (layout.striped) {
    wrapper.classList.add('oc-table--striped');
  }

  // Header chrome
  const headerChrome = renderChromeBlock(layout, 'header');
  if (headerChrome) {
    wrapper.appendChild(headerChrome);
  }

  // Search bar
  const searchBar = renderSearchBar(layout);
  if (searchBar) {
    wrapper.appendChild(searchBar);
  }

  // Handle empty data
  if (layout.rows.length === 0) {
    const message = layout.search.query ? 'No results found' : 'No data';
    wrapper.appendChild(renderEmptyState(message));
  } else {
    // Scroll container
    const scroll = document.createElement('div');
    scroll.className = 'oc-table-scroll';

    // Table
    const table = document.createElement('table');
    table.setAttribute('role', 'grid');
    table.setAttribute('aria-label', layout.a11y.caption);
    if (layout.a11y.description) {
      table.id = pageIdScope.next('oc-table');
      const description = document.createElement('p');
      description.id = `${table.id}-desc`;
      description.className = 'oc-sr-only';
      applySrOnlyStyles(description);
      description.textContent = layout.a11y.description;
      table.setAttribute('aria-describedby', description.id);
      wrapper.appendChild(description);
    }

    if (layout.stickyFirstColumn) {
      table.classList.add('oc-table--sticky');
    }

    // Caption (screen reader only – inline styles ensure hiding even without
    // the external stylesheet, e.g. CDN / esm.sh usage)
    const caption = document.createElement('caption');
    caption.className = 'oc-sr-only';
    applySrOnlyStyles(caption);
    caption.textContent = layout.a11y.summary;
    table.appendChild(caption);

    // Thead
    table.appendChild(renderThead(layout.columns, layout.sort, opts?.selectColumns ?? false));

    // Tbody
    table.appendChild(renderTbody(layout.rows, layout.columns));

    // Totals footer
    if (layout.totalRow) {
      table.appendChild(renderTfoot(layout, layout.totalRow));
    }

    scroll.appendChild(table);
    wrapper.appendChild(scroll);
  }

  // Pagination
  const pagination = renderPagination(layout);
  if (pagination) {
    wrapper.appendChild(pagination);
  }

  // Live region for screen reader announcements (sort changes, search results)
  const liveRegion = document.createElement('div');
  liveRegion.className = 'oc-table-live-region oc-sr-only';
  applySrOnlyStyles(liveRegion);
  liveRegion.setAttribute('aria-live', 'polite');
  liveRegion.setAttribute('aria-atomic', 'true');
  liveRegion.setAttribute('role', 'status');
  wrapper.appendChild(liveRegion);

  const footerChrome = layout.chrome.logo?.position.startsWith('top')
    ? { ...layout.chrome, logo: undefined }
    : layout.chrome;
  const footer = createAttributionFooter(
    footerChrome,
    layout.width ?? 600,
    layout.measureText,
    createRenderContext({ bodyFamily: layout.theme.fonts.family }),
  );
  if (footer) wrapper.appendChild(footer);

  // Animation: stamp CSS custom properties and add oc-animate class BEFORE
  // DOM insertion to avoid a flash of final state.
  if (opts?.animate && layout.animation?.enter) {
    const enterPhase = layout.animation.enter;
    const rowCount = layout.rows.length;
    const stagger = clampStaggerDelay(enterPhase.staggerDelay, rowCount);
    stampAnimationVars(wrapper, {
      duration: enterPhase.duration,
      spring: enterPhase.spring,
      stagger,
      ease: enterPhase.ease,
      scope: 'table',
    });
    wrapper.classList.add('oc-animate');
  }

  container.appendChild(wrapper);
  return wrapper;
}

/**
 * Mark one column of a rendered table as selected, or none.
 *
 * The header cell and every body and totals cell at `index` get
 * `data-selected`, and each column select button's `aria-pressed` follows.
 * `table-select.css` draws the mark; no inline style is written.
 *
 * @param wrapper - The element `renderTable` returned.
 * @param index - The selected column's position in the layout's columns, or `null` for none.
 */
export function markSelectedColumn(wrapper: HTMLElement, index: number | null): void {
  // The totals label row spans every column, so it belongs to none of them.
  const rows = `thead tr, tbody tr, tfoot tr:not(.${TOTAL_LABEL_ROW_CLASS})`;
  for (const row of wrapper.querySelectorAll(rows)) {
    for (const [position, cell] of [...row.children].entries()) {
      cell.toggleAttribute('data-selected', position === index);
    }
  }
  for (const button of wrapper.querySelectorAll<HTMLElement>('.oc-table-col-select')) {
    const pressed = Number(button.dataset.columnIndex) === index;
    button.setAttribute('aria-pressed', String(pressed));
  }
}
