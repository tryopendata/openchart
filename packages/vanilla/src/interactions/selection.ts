import type {
  Annotation,
  ChartLayout,
  ChartSpec,
  ChromeKey,
  ElementRef,
  LayerSpec,
  TextAnnotation,
} from '@opendata-ai/openchart-core';
import { elementRef } from '@opendata-ai/openchart-core';
import { applySrOnlyStyles } from '../dom-helpers';
import { annotationSource } from './edit-transactions';

/**
 * Find a DOM element inside the SVG that matches the given ElementRef.
 */
export function findElementByRef(svg: SVGElement, ref: ElementRef): SVGElement | null {
  switch (ref.type) {
    case 'annotation': {
      const matches = [...svg.querySelectorAll<SVGElement>('[data-annotation-index]')].filter(
        (el) =>
          Number(el.getAttribute('data-annotation-index')) === ref.index &&
          (ref.id === undefined || el.getAttribute('data-annotation-id') === ref.id) &&
          (ref.path === undefined ||
            ref.path === (el.getAttribute('data-annotation-path') ?? `/annotations/${ref.index}`) ||
            ref.path.startsWith(
              `${el.getAttribute('data-annotation-path') ?? `/annotations/${ref.index}`}/`,
            )) &&
          (ref.facetInstance === undefined ||
            el.getAttribute('data-facet-instance') === ref.facetInstance),
      );
      return matches[0] ?? null;
    }
    case 'chrome':
      return svg.querySelector(`[data-chrome-key="${ref.key}"]`) as SVGElement | null;
    // The editable legend is the color legend. Excluding the size legend
    // explicitly rather than relying on it rendering second: `querySelector`
    // takes the first match, so a bare `.oc-legend` would silently retarget
    // (and drag) the wrong legend if render order ever changed.
    case 'legend':
      return svg.querySelector('.oc-legend:not(.oc-legend--size)') as SVGElement | null;
    case 'legend-entry':
      return svg.querySelector(
        `.oc-legend:not(.oc-legend--size) [data-legend-index="${ref.index}"]`,
      ) as SVGElement | null;
    // Column refs come from tables; a chart's SVG has no column to find.
    case 'column':
    case 'axis':
    case 'series':
      return null;
  }
}

/**
 * Build an ElementRef from a DOM element's data attributes.
 */
export function encodePointerToken(token: string): string {
  return token.replace(/~/g, '~0').replace(/\//g, '~1');
}

export function buildElementRef(
  element: Element,
  _specAnnotations: Annotation[],
): ElementRef | null {
  const annotationEl = element.closest('[data-annotation-index]');
  if (annotationEl) {
    const index = Number(annotationEl.getAttribute('data-annotation-index'));
    const id = annotationEl.getAttribute('data-annotation-id') ?? undefined;
    return {
      ...elementRef.annotation(
        index,
        id,
        annotationEl.getAttribute('data-annotation-path') ?? `/annotations/${index}`,
      ),
      ...(annotationEl.hasAttribute('data-facet-instance')
        ? { facetInstance: annotationEl.getAttribute('data-facet-instance')! }
        : {}),
    };
  }

  const chromeEl = element.closest('[data-chrome-key]');
  if (chromeEl) {
    const key = chromeEl.getAttribute('data-chrome-key') as ChromeKey;
    if (key) return elementRef.chrome(key, `/chrome/${key}`);
  }

  const legendEntryEl = element.closest('[data-legend-index]');
  if (legendEntryEl) {
    const index = Number(legendEntryEl.getAttribute('data-legend-index'));
    const series = legendEntryEl.getAttribute('data-legend-label') ?? '';
    return elementRef.legendEntry(series, index, '/legend');
  }

  // Only the color legend is selectable/editable. A click inside the size legend
  // resolves to no ref rather than reporting the *color* legend's ref, which is
  // what a bare `.oc-legend` match would do.
  const legendEl = element.closest('.oc-legend');
  if (legendEl && !legendEl.classList.contains('oc-legend--size'))
    return elementRef.legend('/legend');

  return null;
}

/**
 * Return `ref` with its authored-object `path` filled in when the caller left
 * it out (e.g. a programmatic `select()`), so every emitted ref carries one.
 * Chrome refs use `/chrome/<key>`; legend and legend-entry refs use `/legend`
 * (entries are derived from data, so the legend config is their authored object).
 */
export function withElementPath(ref: ElementRef, spec: ChartSpec | LayerSpec): ElementRef {
  if (ref.path !== undefined) return ref;
  switch (ref.type) {
    case 'annotation':
      return { ...ref, path: `${annotationSource(spec).path}/${ref.index}` };
    case 'chrome':
      return { ...ref, path: `/chrome/${ref.key}` };
    case 'legend':
    case 'legend-entry':
      return { ...ref, path: '/legend' };
    // A chart spec has no columns, so there is no authored object to point at.
    case 'column':
    case 'axis':
    case 'series':
      return ref;
  }
}

/**
 * Get an ordered list of all editable ElementRefs from the current spec and layout.
 */
export function getEditableElements(
  spec: ChartSpec | LayerSpec,
  layout: ChartLayout,
): ElementRef[] {
  const refs: ElementRef[] = [];

  const chromeKeys: ChromeKey[] = ['title', 'subtitle', 'source', 'byline', 'footer'];
  for (const key of chromeKeys) {
    if (layout.chrome[key]) {
      refs.push(elementRef.chrome(key, `/chrome/${key}`));
    }
  }

  const { annotations, path } = annotationSource(spec);
  for (let i = 0; i < annotations.length; i++) {
    const panels = layout.facet?.panels;
    if (panels) {
      for (const panel of panels) {
        if (panel.annotations.some((a) => a.specIndex === i))
          refs.push({
            ...elementRef.annotation(i, annotations[i].id, `${path}/${i}`),
            facetInstance: panel.key,
          });
      }
    } else if (layout.annotations.some((a, j) => (a.specIndex ?? j) === i))
      refs.push(elementRef.annotation(i, annotations[i].id, `${path}/${i}`));
  }

  if ('entries' in layout.legend && layout.legend.entries.length > 0) {
    refs.push(elementRef.legend('/legend'));
  }

  return refs;
}

/**
 * Check if an ElementRef points to a text-editable element.
 */
export function isTextEditable(ref: ElementRef, specAnnotations: Annotation[]): boolean {
  if (ref.type === 'chrome') return true;
  if (ref.type === 'annotation') {
    const annotation = specAnnotations[ref.index];
    return annotation?.type === 'text';
  }
  return false;
}

/**
 * Get the current text content for an element ref.
 */
export function getElementText(ref: ElementRef, spec: ChartSpec | LayerSpec): string | null {
  if (ref.type === 'chrome') {
    const chromeConfig = 'chrome' in spec ? spec.chrome : undefined;
    const entry = chromeConfig?.[ref.key] ?? (spec as unknown as Record<string, unknown>)[ref.key];
    if (typeof entry === 'string') return entry;
    if (typeof entry === 'object' && entry !== null && 'text' in entry) {
      return (entry as { text: string }).text;
    }
    return null;
  }
  if (ref.type === 'annotation') {
    const { annotations } = annotationSource(spec);
    const annotation = annotations[ref.index];
    if (annotation?.type === 'text') return (annotation as TextAnnotation).text ?? null;
    if (annotation?.label) return annotation.label;
    return null;
  }
  return null;
}

/**
 * Compare two ElementRefs for equality.
 */
export function refsEqual(a: ElementRef | null, b: ElementRef | null): boolean {
  if (a === null || b === null) return a === b;
  if (a.type !== b.type) return false;
  switch (a.type) {
    case 'annotation': {
      const bAnno = b as typeof a;
      if (a.facetInstance !== bAnno.facetInstance) return false;
      if (a.id && bAnno.id) return a.id === bAnno.id && a.index === bAnno.index;
      return a.index === bAnno.index;
    }
    case 'chrome':
      return a.key === (b as typeof a).key;
    case 'legend':
      return true;
    case 'legend-entry': {
      const bEntry = b as typeof a;
      return a.index === bEntry.index && a.series === bEntry.series;
    }
    case 'column': {
      const bColumn = b as typeof a;
      return a.key === bColumn.key && a.index === bColumn.index;
    }
    case 'axis':
    case 'series':
      return false;
  }
}

/**
 * Render a selection overlay rectangle around a target element.
 */
export function renderSelectionOverlay(
  svg: SVGElement,
  ref: ElementRef,
  layout: ChartLayout,
): SVGGElement | null {
  const target = findElementByRef(svg, ref);
  if (!target) return null;

  const bbox = (target as SVGGraphicsElement).getBBox();
  const padding = 4;

  const accentColor = layout.theme.colors.categorical?.[0] ?? '#4f46e5';

  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.setAttribute('class', 'oc-selection-overlay');

  const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  rect.setAttribute('x', String(bbox.x - padding));
  rect.setAttribute('y', String(bbox.y - padding));
  rect.setAttribute('width', String(bbox.width + padding * 2));
  rect.setAttribute('height', String(bbox.height + padding * 2));
  rect.setAttribute('rx', '3');
  rect.setAttribute('fill', 'transparent');
  rect.setAttribute('stroke', accentColor);
  rect.setAttribute('stroke-width', '1.5');
  rect.setAttribute('pointer-events', 'none');

  g.appendChild(rect);
  svg.appendChild(g);

  return g;
}

/**
 * Create a visually-hidden data table from the chart's a11y fallback data.
 *
 * The hiding lives on a wrapper div, NOT on the table. CSS treats `width` and
 * `height` on a table box as MINIMUMS, so `width: 1px; height: 1px` leaves a
 * table at its intrinsic size — up to MAX_SR_TABLE_ROWS rows of it. `clip-path`
 * still hides it, so nothing looks wrong, but the box is absolutely positioned
 * and its size lands in the host page's nearest scroll container as dead scroll
 * space (this shipped: ~1900px of it under a chat thread). A div honours 1x1.
 *
 * Returns the wrapper. `display: block` on the table would also collapse it, but
 * blockifying drops the implicit row/columnheader/cell roles off every tr/th/td.
 */
export function createScreenReaderTable(
  layout: ChartLayout,
  container: HTMLElement,
): HTMLElement | null {
  const data = layout.a11y.dataTableFallback;
  if (!data || data.length === 0) return null;

  const wrapper = document.createElement('div');
  wrapper.className = 'oc-sr-only';
  applySrOnlyStyles(wrapper);

  const table = document.createElement('table');
  table.setAttribute('role', 'table');
  table.setAttribute('aria-label', `Data table: ${layout.a11y.altText}`);

  // totalRows is only set when the table was truncated, so its presence is the
  // signal to tell the reader how many rows they are not getting.
  const totalRows = layout.a11y.totalRows;
  if (totalRows != null) {
    const caption = document.createElement('caption');
    caption.textContent = `Showing first ${(data.length - 1).toLocaleString()} of ${totalRows.toLocaleString()} rows; full data via CSV export`;
    table.appendChild(caption);
  }

  if (data.length > 0) {
    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');
    const headers = data[0] as unknown[];
    for (const header of headers) {
      const th = document.createElement('th');
      th.textContent = String(header ?? '');
      th.setAttribute('scope', 'col');
      headerRow.appendChild(th);
    }
    thead.appendChild(headerRow);
    table.appendChild(thead);
  }

  if (data.length > 1) {
    const tbody = document.createElement('tbody');
    for (let i = 1; i < data.length; i++) {
      const tr = document.createElement('tr');
      const cells = data[i] as unknown[];
      for (const cell of cells) {
        const td = document.createElement('td');
        td.textContent = String(cell ?? '');
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
  }

  wrapper.appendChild(table);
  container.appendChild(wrapper);
  return wrapper;
}
