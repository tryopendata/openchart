import type {
  Annotation,
  ChartInput,
  ChartLayout,
  ChromeKey,
  ElementRef,
  LayerInput,
  TextAnnotation,
} from '@opendata-ai/openchart-core';
import { elementRef } from '@opendata-ai/openchart-core';
import { activeAnnotationSource } from '@opendata-ai/openchart-core/internal';
import { layerShapes } from '@opendata-ai/openchart-engine/internal';
import { applySrOnlyStyles } from '../dom-helpers';
import type { MountOptions } from '../mount-types';
import { underRange } from '../renderers/range-layer';
import { isTrendMark } from './slice-index';

function facetInstance(element: Element): string | undefined {
  return element.closest('[data-facet]')?.getAttribute('data-facet') ?? undefined;
}

/** The mark a value label outside it describes, or null for any other element. */
export function labelledMark(svg: SVGElement, element: Element): SVGElement | null {
  const label = element.closest('.oc-mark-labels [data-label-key]');
  const key = label?.getAttribute('data-label-key');
  return key ? findElementByRef(svg, elementRef.mark(key, facetInstance(element))) : null;
}

/**
 * Find a DOM element inside the SVG that matches the given ElementRef.
 */
export function findElementByRef(svg: SVGElement, ref: ElementRef): SVGElement | null {
  switch (ref.type) {
    case 'annotation': {
      return (
        [
          ...svg.querySelectorAll<SVGElement>(
            '[data-annotation-index]:not(rect.oc-annotation-range)',
          ),
        ].find((el) => {
          const path = el.getAttribute('data-annotation-path') ?? `/annotations/${ref.index}`;
          return (
            Number(el.getAttribute('data-annotation-index')) === ref.index &&
            (ref.id === undefined || el.getAttribute('data-annotation-id') === ref.id) &&
            (ref.path === undefined ||
              (typeof ref.path === 'string' &&
                (ref.path === path || ref.path.startsWith(`${path}/`)))) &&
            (ref.facetInstance === undefined ||
              el.getAttribute('data-facet-instance') === ref.facetInstance)
          );
        }) ?? null
      );
    }
    case 'chrome':
      return findByAttribute(svg, 'data-chrome-key', ref.key);
    // The editable legend is the color legend. Excluding the size legend
    // explicitly rather than relying on it rendering second: `querySelector`
    // takes the first match, so a bare `.oc-legend` would silently retarget
    // (and drag) the wrong legend if render order ever changed.
    case 'legend':
      return svg.querySelector('.oc-legend:not(.oc-legend--size)') as SVGElement | null;
    case 'legend-entry':
      return (
        Array.from(
          svg.querySelectorAll<SVGElement>('.oc-legend:not(.oc-legend--size) [data-legend-index]'),
        ).find((el) => Number(el.getAttribute('data-legend-index')) === ref.index) ?? null
      );
    case 'axis':
      return findByAttribute(svg, 'data-axis', ref.axis);
    case 'series':
      return seriesElements(svg, ref.series)[0] ?? null;
    case 'mark':
      if (typeof ref.key !== 'string' || !ref.key) return null;
      for (const el of svg.querySelectorAll<SVGElement>('[data-mark-id][data-key]')) {
        if (
          el.getAttribute('data-key') === ref.key &&
          !isTrendMark(el) &&
          (ref.facetInstance === undefined || facetInstance(el) === ref.facetInstance)
        )
          return el;
      }
      return null;
    // Column refs come from tables; a chart's SVG has no column to find.
    case 'column':
      return null;
  }
}

function findByAttribute(svg: SVGElement, attribute: string, value: string): SVGElement | null {
  return (
    Array.from(svg.querySelectorAll<SVGElement>(`[${attribute}]`)).find(
      (el) => el.getAttribute(attribute) === value,
    ) ?? null
  );
}

/** Find every mark for a series ref or the single element for other chart refs. */
export function findSelectionTargets(svg: SVGElement, ref: ElementRef): SVGElement[] {
  if (ref.type === 'series') return seriesElements(svg, ref.series);
  const element = findElementByRef(svg, ref);
  if (!element) return [];
  const band = underRange(element);
  return band ? [element, band] : [element];
}

/**
 * Build an ElementRef from a DOM element's data attributes.
 */
export function encodePointerToken(token: string): string {
  return token.replace(/~/g, '~0').replace(/\//g, '~1');
}

/** Resolve the selectable object under a pointer, defaulting to a whole series. */
export function buildElementRef(
  element: Element,
  specAnnotations: Annotation[],
  spec?: ChartInput | LayerInput,
  options?: { markSelection?: MountOptions['markSelection']; layout?: ChartLayout },
): ElementRef | null {
  const annotationEl = element.closest('[data-annotation-index]');
  if (annotationEl) {
    const index = Number(annotationEl.getAttribute('data-annotation-index'));
    const id = annotationEl.matches('rect.oc-annotation-range')
      ? specAnnotations[index]?.id
      : (annotationEl.getAttribute('data-annotation-id') ?? undefined);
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

  if (element.closest('.oc-gridline')) return null;
  const axis = element.closest('[data-axis]')?.getAttribute('data-axis');
  if (axis === 'x' || axis === 'y') return elementRef.axis(axis, `/encoding/${axis}/axis`);
  if (axis === 'x2' || axis === 'y2') return elementRef.axis(axis);

  const mark = element.closest('[data-series], [data-mark-id], [data-endpoint-key]');
  if (!mark) return null;

  const single = options?.markSelection === 'mark' ? markRef(mark, spec, options.layout) : null;
  const ref =
    single ??
    elementRef.series(
      spec && !hasColorEncoding(spec)
        ? null
        : (mark.getAttribute('data-series') ?? mark.getAttribute('data-endpoint-key')),
    );
  return spec ? withElementPath(ref, spec) : ref;
}

function markRef(element: Element, spec?: ChartInput | LayerInput, layout?: ChartLayout) {
  const id = element.getAttribute('data-mark-id');
  if (!id || isTrendMark(element)) return null;
  const panel = facetInstance(element);
  // Facet ids index the figure's pooled marks. A keyless stem shares its row with
  // a keyed dot in the same panel.
  let mark = layout?.marks[Number(id.slice(id.lastIndexOf('-') + 1))];
  let key = element.getAttribute('data-key');
  if (!key && mark && layout) {
    const marks = layout.facet
      ? layout.facet.panels.find((p) => p.key === panel)?.marks
      : layout.marks;
    const row = mark.data;
    mark = marks?.find((candidate) => candidate.key && candidate.data === row);
    key = mark?.key ?? null;
  }
  if (!key) return null;

  const ref = elementRef.mark(key, panel);
  // Layer keys carry the authored leaf index, independent of paint order.
  let color = spec?.encoding?.color;
  if (spec?.layer) {
    const leaf = Number(key.match(/^layer:(\d+):/)?.[1] ?? 0);
    const encoding = layerShapes(spec)[leaf]?.encoding as ChartInput['encoding'] | undefined;
    color = encoding?.color;
  }
  if (color && 'field' in color && (color.type === 'nominal' || color.type === 'ordinal')) {
    const series =
      mark && !Array.isArray(mark.data)
        ? mark.data[color.field]
        : element.getAttribute('data-series');
    if (series != null) ref.series = String(series);
  }
  return ref;
}

function hasColorEncoding(spec: ChartInput | LayerInput | LayerInput['layer'][number]): boolean {
  return spec.encoding?.color !== undefined || !!spec.layer?.some(hasColorEncoding);
}

function seriesElements(svg: SVGElement, series: string | null): SVGElement[] {
  return [...svg.querySelectorAll<SVGElement>('[data-mark-id]')].filter(
    (el) => series === null || el.getAttribute('data-series') === series,
  );
}

/**
 * Return `ref` with its authored-object `path` filled in when the caller left
 * it out (e.g. a programmatic `select()`), so every emitted ref carries one.
 * Chrome refs use `/chrome/<key>`; legend and legend-entry refs use `/legend`
 * (entries are derived from data, so the legend config is their authored object).
 */
export function withElementPath(
  ref: ElementRef,
  spec: ChartInput | LayerInput,
  width?: number,
): ElementRef {
  if (ref.type === 'series' || ref.type === 'mark') {
    const colored = hasColorEncoding(spec);
    return { ...ref, path: ref.path ?? (colored ? '/encoding/color' : '/mark') };
  }
  if (ref.path !== undefined) return ref;
  switch (ref.type) {
    case 'annotation':
      return { ...ref, path: `${activeAnnotationSource(spec, width).path}/${ref.index}` };
    case 'chrome':
      return { ...ref, path: `/chrome/${ref.key}` };
    case 'legend':
    case 'legend-entry':
      return { ...ref, path: '/legend' };
    // A chart spec has no columns, so there is no authored object to point at.
    case 'axis':
      return ref.axis === 'y2' || ref.axis === 'x2'
        ? ref
        : { ...ref, path: `/encoding/${ref.axis}/axis` };
    case 'column':
      return ref;
  }
}

/**
 * Get an ordered list of all editable ElementRefs from the current spec and layout.
 */
export function getEditableElements(
  spec: ChartInput | LayerInput,
  layout: ChartLayout,
): ElementRef[] {
  const refs: ElementRef[] = [];

  const chromeKeys: ChromeKey[] = ['title', 'subtitle', 'source', 'byline', 'footer'];
  for (const key of chromeKeys) {
    if (layout.chrome[key]) {
      refs.push(elementRef.chrome(key, `/chrome/${key}`));
    }
  }

  const { annotations, path } = activeAnnotationSource(spec, layout.dimensions.width);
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

  for (const axis of ['x', 'x2', 'y', 'y2'] as const) {
    if (
      layout.axes[axis] ||
      ((axis === 'x' || axis === 'y') && layout.facet?.panels.some((panel) => panel.axes[axis]))
    )
      refs.push(withElementPath(elementRef.axis(axis), spec));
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
export function getElementText(
  ref: ElementRef,
  spec: ChartInput | LayerInput,
  width?: number,
): string | null {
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
    const { annotations } = activeAnnotationSource(spec, width);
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
      return b.type === 'axis' && a.axis === b.axis;
    case 'series':
      return b.type === 'series' && a.series === b.series;
    case 'mark':
      return b.type === 'mark' && a.key === b.key && a.facetInstance === b.facetInstance;
  }
}

function axisBounds(target: SVGElement): DOMRect {
  // Measure the union in SVG so rotated titles and wrapped ticks retain their transforms.
  const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  for (const child of target.children) {
    if (!child.classList.contains('oc-gridline')) group.appendChild(child.cloneNode(true));
  }
  target.parentNode?.appendChild(group);
  const bounds = group.getBBox();
  group.remove();
  return bounds;
}

function rootBounds(svg: SVGElement, target: SVGElement, bounds: DOMRect) {
  if (!(svg instanceof SVGGraphicsElement) || !(target instanceof SVGGraphicsElement))
    return bounds;
  const root = svg.getCTM?.();
  const local = target.getCTM?.();
  if (!root || !local) return bounds;
  const matrix = root.inverse().multiply(local);
  const points = [
    [bounds.x, bounds.y],
    [bounds.x + bounds.width, bounds.y],
    [bounds.x, bounds.y + bounds.height],
    [bounds.x + bounds.width, bounds.y + bounds.height],
  ].map(([x, y]) => ({
    x: matrix.a * x + matrix.c * y + matrix.e,
    y: matrix.b * x + matrix.d * y + matrix.f,
  }));
  const x = Math.min(...points.map((p) => p.x));
  const y = Math.min(...points.map((p) => p.y));
  return {
    x,
    y,
    width: Math.max(...points.map((p) => p.x)) - x,
    height: Math.max(...points.map((p) => p.y)) - y,
  };
}

/**
 * Render a selection overlay rectangle around a target element.
 */
export function renderSelectionOverlay(
  svg: SVGElement,
  ref: ElementRef,
  layout: ChartLayout,
  selectionColor?: string,
  targets = findSelectionTargets(svg, ref),
): SVGGElement | null {
  if (!targets.length) return null;
  const accentColor = selectionColor ?? layout.theme.colors.categorical[0];

  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.setAttribute('class', 'oc-selection-overlay');

  for (const target of targets.slice(0, 200)) {
    // An unlabeled band has an empty group in the upper layer.
    if (target.matches('g.oc-annotation-range') && !target.childElementCount) continue;
    const bbox = rootBounds(
      svg,
      target,
      ref.type === 'axis' ? axisBounds(target) : (target as SVGGraphicsElement).getBBox(),
    );
    const padding = 4;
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
  }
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
    caption.textContent = `Showing first ${(data.length - 1).toLocaleString('en-US')} of ${totalRows.toLocaleString('en-US')} rows; full data via CSV export`;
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
