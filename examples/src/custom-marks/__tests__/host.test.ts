/** A live custom mark: keyboard, updates, a rejected update, teardown and both exports. */
import type { ValidationError } from '@opendata-ai/openchart-engine';
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createCustomMarkHost } from '../host';
import { expandValid, marks, waits } from './custom-marks.test-support';

const NORTH = 'North: median 30, middle half 20 to 40, whiskers 10 to 50, 5 values';
const SOUTH = 'South: median 24, middle half 22 to 26, whiskers 20 to 26, 5 values';

let container: HTMLDivElement;
let errors: ValidationError[];
let host: ReturnType<typeof createCustomMarkHost>;

beforeEach(() => {
  container = document.createElement('div');
  // happy-dom has no layout, so give the chart a size to fill.
  container.getBoundingClientRect = () => new DOMRect(0, 0, 640, 360);
  document.body.append(container);
  errors = [];
  host = createCustomMarkHost(container, { marks, onErrors: (found) => errors.push(...found) });
});

afterEach(() => {
  host.destroy();
  container.remove();
});

const focused = () => container.querySelector('.oc-mark-focused')?.getAttribute('aria-label');
const press = (key: string) =>
  container.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
const boxLabels = () =>
  [...container.querySelectorAll('.oc-mark-rect')].map((box) => box.getAttribute('aria-label'));

it('passes mount options to the chart', () => {
  const clicked: unknown[] = [];
  const mounted = createCustomMarkHost(container, {
    marks,
    onErrors: () => {},
    onMarkClick: (event) => clicked.push(event.datum.clinic),
  });
  mounted.render(waits);
  container
    .querySelector('.oc-mark-rect')
    ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  mounted.destroy();
  expect(clicked).toEqual(['North']);
});

it('walks boxes, then medians, then outliers with the arrow keys', () => {
  expect(host.render(waits)).toBe(true);
  const visited = Array.from({ length: 6 }, () => {
    press('ArrowRight');
    return focused();
  });
  const outlier = 'Data point: Minutes waited=90, Clinic=South';
  expect(visited).toEqual([NORTH, SOUTH, NORTH, SOUTH, outlier, NORTH]);
  expect(container.querySelector('.oc-tooltip')?.textContent).toContain('Upper quartile40');
});

it('updates in place and keeps the last good chart when an update is rejected', () => {
  host.render(waits);
  const rows = waits.data as Record<string, unknown>[];
  expect(host.render({ ...waits, data: rows.filter((row) => row.clinic === 'South') })).toBe(true);
  expect(boxLabels()).toEqual([SOUTH]);

  const drawn = container.innerHTML;
  expect(host.render({ ...waits, mark: { type: 'newsroom/boxplot', version: 9 } })).toBe(false);
  expect(errors.map((error) => error.path)).toEqual(['/mark/version']);
  expect(container.innerHTML).toBe(drawn);
});

it('draws nothing when the first document is rejected', () => {
  expect(host.render({ ...waits, data: [] })).toBe(false);
  expect(errors.map((error) => error.path)).toEqual(['/data']);
  expect(container.innerHTML).toBe('');
});

it('drops the generated table when the host shows its own', () => {
  host.render(waits);
  expect(container.querySelectorAll('table')).toHaveLength(1);
  host.render({ ...waits, a11y: { table: false } });
  expect(container.querySelectorAll('table')).toHaveLength(0);
  expect(boxLabels()).toEqual([NORTH, SOUTH]);
});

it('removes the chart on destroy and can mount again', () => {
  host.render(waits);
  expect(boxLabels()).toEqual([NORTH, SOUTH]);
  host.destroy();
  expect(container.querySelector('svg, table')).toBeNull();
  host.render(waits);
  expect(boxLabels()).toEqual([NORTH, SOUTH]);
});

it('exports the drawn boxes as SVG and the summary rows as CSV', () => {
  host.render(waits);
  const svg = new DOMParser().parseFromString(host.chart?.export('svg') ?? '', 'image/svg+xml');
  const drawn = [...svg.querySelectorAll('.oc-mark')].map((mark) => mark.getAttribute('class'));
  expect(drawn.filter((name) => name?.includes('oc-mark-rect'))).toHaveLength(2);
  expect(drawn.filter((name) => name?.includes('oc-mark-point'))).toHaveLength(3);
  expect(host.chart?.export('csv').trim().split(/\r?\n/)).toEqual([
    'boxLow,boxQ1,boxMedian,boxQ3,boxHigh,boxCount,boxOutliers,clinic,boxText',
    `10,20,30,40,50,5,None,North,"${NORTH}"`,
    `20,22,24,26,26,5,90,South,"${SOUTH}"`,
  ]);
});

it('renders the same boxes to a static SVG with their descriptions as titles', () => {
  host.render(waits);
  const svg = renderStaticSVG(expandValid(waits), { width: 640, height: 360 });
  const root = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const titles = [...root.querySelectorAll('.oc-mark-rect title')].map((t) => t.textContent);
  expect(titles).toEqual([NORTH, SOUTH]);
});
