import type { TableLayout } from '@opendata-ai/openchart-core';
import { TOTAL_LABEL_ROW_CLASS } from './table-presentation';
import { positionTotalLabel } from './table-renderer';

/**
 * Fold the disclosures drawn in `wrapper` into `open`: an open one adds its row id,
 * a closed one removes it. Only a priority wrapper has disclosures to read, so
 * a wider layout leaves `open` as the reader last set it and rows not drawn
 * (paged away) keep their state.
 */
export function syncOpenDisclosureRows(wrapper: HTMLElement, open: Set<string>): void {
  for (const details of wrapper.querySelectorAll<HTMLDetailsElement>(
    'tr[data-row-id] .oc-table-details details',
  )) {
    const id = details.closest('tr')?.getAttribute('data-row-id');
    if (id == null) continue;
    if (details.open) open.add(id);
    else open.delete(id);
  }
}

/**
 * Keep identifying/priority columns comparable; reveal secondary evidence per row.
 * Rows listed in `open` (by `data-row-id`) get their disclosure rebuilt open,
 * so a re-render doesn't close what the reader opened.
 */
export function applyPriorityTable(
  wrapper: HTMLElement,
  layout: TableLayout,
  enabled: boolean,
  open: ReadonlySet<string> = new Set(),
): void {
  wrapper.classList.toggle('oc-table--priority', enabled);
  for (const old of wrapper.querySelectorAll('.oc-table-details')) old.remove();
  const secondary = layout.columns.flatMap((column, index) => (column.priority > 1 ? [index] : []));
  const hidden = new Set(secondary);
  const footer = wrapper.querySelector('tfoot');
  if (footer && layout.totalRow) {
    const first = layout.columns[0];
    const cards = wrapper.classList.contains('oc-table--cards');
    const firstVisible = !(enabled && hidden.has(0)) && !(cards && first?.priority === 3);
    const span =
      enabled && hidden.size ? layout.columns.length - hidden.size + 1 : layout.columns.length;
    positionTotalLabel(footer, layout.totalRow, span, firstVisible);
  }
  for (const row of wrapper.querySelectorAll(
    `thead tr, tbody tr, tfoot tr:not(.${TOTAL_LABEL_ROW_CLASS})`,
  )) {
    const cells = Array.from(row.children) as HTMLElement[];
    cells.forEach((cell, index) => {
      cell.hidden = enabled && hidden.has(index);
    });
    if (!enabled || !secondary.length) continue;
    const cell = document.createElement(row.parentElement?.tagName === 'THEAD' ? 'th' : 'td');
    cell.className = 'oc-table-details';
    if (cell.tagName === 'TH') {
      cell.textContent = 'Details';
      cell.setAttribute('scope', 'col');
    } else if (row.parentElement?.tagName === 'TBODY') {
      const details = document.createElement('details');
      const rowId = row.getAttribute('data-row-id');
      if (rowId != null && open.has(rowId)) details.open = true;
      const summary = document.createElement('summary');
      summary.textContent = 'More';
      summary.setAttribute('aria-label', `More details for ${cells[0]?.textContent ?? 'row'}`);
      details.appendChild(summary);
      const list = document.createElement('dl');
      for (const index of secondary) {
        const term = document.createElement('dt');
        term.textContent = layout.columns[index].label;
        const description = document.createElement('dd');
        // Clone cell content, not the td: table semantics stay valid.
        for (const child of Array.from(cells[index]?.childNodes ?? []))
          description.appendChild(child.cloneNode(true));
        list.append(term, description);
      }
      details.appendChild(list);
      details.addEventListener('click', (event) => event.stopPropagation());
      cell.appendChild(details);
    }
    row.appendChild(cell);
  }
}
