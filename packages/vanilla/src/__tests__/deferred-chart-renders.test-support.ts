/**
 * An edit-mode chart with one draggable note, and the reads the deferred-render suites compare:
 * what the page draws, what the layout says and what an SVG export carries.
 */
import type { ChartSpec, EditTransaction } from '@opendata-ai/openchart-core';
import { createMouseEvent } from '../__test-fixtures__/dom';
import { lineSpec } from '../__test-fixtures__/specs';
import { createChart } from '../mount';
import type { ChartInstance, MountOptions } from '../mount-types';

export const noteSpec: ChartSpec = {
  mark: 'point',
  data: lineSpec.data,
  chrome: { title: 'GDP Growth' },
  encoding: {
    x: { field: 'date', type: 'temporal' },
    y: { field: 'value', type: 'quantitative' },
    color: { field: 'country', type: 'nominal' },
  },
  animation: false,
  annotations: [
    { type: 'text', id: 'peak', x: '2020-01-01', y: 10, text: 'Peak', offset: { dx: 40, dy: -40 } },
  ],
};
/** Fails validation, so an update with it is refused. */
export const invalidSpec = { ...noteSpec, mark: 'pont' } as unknown as ChartSpec;

const charts: ChartInstance[] = [];
/** Call after each case: drags listen on the document, so a live chart would leak into the next. */
export function destroyCharts(): void {
  for (const chart of charts.splice(0)) chart.destroy();
  document.body.replaceChildren();
}

/** A host of a settable size whose publisher CSS asks for a 30px title. */
export function createHost() {
  let width = 640;
  let height = 420;
  const host = document.createElement('div');
  host.getBoundingClientRect = () => new DOMRect(0, 0, width, height);
  host.style.setProperty('--oc-title-size', '30px');
  document.body.append(host);
  return {
    host,
    setSize(nextWidth: number, nextHeight: number) {
      width = nextWidth;
      height = nextHeight;
    },
  };
}

export function mountNote({
  spec = noteSpec,
  options = {},
  container = createHost(),
  onEdit,
}: {
  spec?: ChartSpec;
  options?: MountOptions;
  container?: ReturnType<typeof createHost>;
  onEdit?: (chart: ChartInstance) => void;
} = {}) {
  const { host, setSize } = container;
  const edits: EditTransaction[] = [];
  const chart: ChartInstance = createChart(host, spec, {
    autoResize: false,
    interaction: 'edit',
    onEdit: (tx) => {
      edits.push(tx);
      onEdit?.(chart);
    },
    ...options,
  });
  charts.push(chart);
  return {
    host,
    chart,
    edits,
    resize(width: number, height: number) {
      setSize(width, height);
      chart.resize();
    },
    /** Press the note and move the pointer without releasing it. */
    drag() {
      find(host, '.oc-annotation-text').dispatchEvent(createMouseEvent('mousedown', 100, 100));
      document.dispatchEvent(createMouseEvent('mousemove', 150, 130));
    },
    release: () => document.dispatchEvent(createMouseEvent('mouseup', 150, 130)),
    renders: () => Number(host.dataset.ocRenderGen),
  };
}

export type Mounted = ReturnType<typeof mountNote>;

export function find(root: ParentNode, selector: string): SVGElement {
  const found = root.querySelector<SVGElement>(selector);
  if (!found) throw new Error(`Missing ${selector}`);
  return found;
}

function drawn(root: ParentNode) {
  const title = find(root, '.oc-title');
  const label = find(root, '.oc-annotation-text .oc-annotation-label');
  return {
    viewBox: find(root, 'svg').getAttribute('viewBox'),
    title: [title.textContent, title.style.fontSize, title.style.fill],
    marks: [...root.querySelectorAll('.oc-mark-point, .oc-mark-line path')].map((mark) =>
      ['cx', 'cy', 'd', 'fill', 'stroke', 'fill-opacity'].map((name) => mark.getAttribute(name)),
    ),
    note: ['x', 'y'].map((name) => Math.round(Number(label.getAttribute(name)) * 10) / 10),
  };
}

/** Everything a reader, a host reading the layout, or a downloaded file gets. */
export function view({ host, chart }: Pick<Mounted, 'host' | 'chart'>) {
  const saved = new DOMParser().parseFromString(chart.export('svg'), 'image/svg+xml');
  const { marks, annotations, dimensions, theme } = chart.layout;
  return {
    live: drawn(host),
    exported: drawn(saved),
    layout: { marks, annotations, dimensions, theme },
    dark: host.classList.contains('oc-dark'),
  };
}
