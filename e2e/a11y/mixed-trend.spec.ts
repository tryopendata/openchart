import path from 'node:path';
import { expect, test } from '@playwright/test';
import { settleEntrances } from '../settle';
import type { ChartInstance } from '../../packages/vanilla/src/mount';

const moduleUrl = `/@fs${path.resolve(__dirname, '../../packages/vanilla/src/mount.ts')}`;
type ObservationWindow = Window & {
  mixedTrend: ChartInstance;
  focusedObservations: Array<{ value: unknown; description: unknown; markId: string | null }>;
};

const gapped = [1, 2, null, 5, null, 7, 8];
/** The connected path's own name, which its observations report on focus. */
const line = 'Line with 4 data points';
/**
 * The tooltip for the 2026-01-01 interval. Its date heading reads "2026"
 * alone today, which drops the day, so only the rows after it are pinned.
 */
const firstOfYear = /noteobservation-1value0\.60upper0\.90$/;

/**
 * One row per way a trend mixes connected and isolated observations. `hover`
 * is the isolated observation the pointer inspects, `pointerOwner` what sits
 * under it, `shapes` every isolated shape's accessible name in drawing order,
 * and `focus` the descriptions keyboard focus reports, one per valid value.
 */
const cases = [
  {
    variant: 'line',
    mark: 'line',
    interval: false,
    values: gapped,
    chartName: 'Line chart (7 data points)',
    shape: 'circle',
    shapes: ['observation-4'],
    hover: 'observation-4',
    pointerOwner: 'overlay',
    hoverTooltip: 'Jan 04, 2026noteobservation-4value5',
    focus: [line, line, 'observation-4', line, line],
    lastTooltip: 'Jan 07, 2026noteobservation-7value8',
  },
  {
    variant: 'area',
    mark: 'area',
    interval: false,
    values: gapped,
    chartName: 'Area chart (7 data points)',
    shape: 'circle',
    shapes: ['observation-4'],
    hover: 'observation-4',
    pointerOwner: 'overlay',
    hoverTooltip: 'Jan 04, 2026noteobservation-4value5',
    focus: [line, line, 'observation-4', line, line],
    lastTooltip: 'Jan 07, 2026noteobservation-7value8',
  },
  {
    variant: 'interval-area',
    mark: 'area',
    interval: true,
    values: gapped,
    chartName: 'Area chart (7 data points)',
    shape: 'line',
    shapes: ['observation-4'],
    hover: 'observation-4',
    pointerOwner: 'overlay',
    hoverTooltip: 'Jan 04, 2026noteobservation-4value5upper5.30',
    focus: [line, line, 'observation-4', line, line],
    lastTooltip: 'Jan 07, 2026noteobservation-7value8upper8.30',
  },
  {
    variant: 'interval-single',
    mark: 'area',
    interval: true,
    values: [0.6],
    // "1 data points" today; either number agreement is accepted.
    chartName: /^Area chart \(1 data points?\)$/,
    shape: 'line',
    shapes: ['observation-1'],
    hover: 'observation-1',
    pointerOwner: 'shape',
    hoverTooltip: firstOfYear,
    focus: ['observation-1'],
    lastTooltip: firstOfYear,
  },
  {
    variant: 'interval-isolated',
    mark: 'area',
    interval: true,
    values: [0.6, null, 0.6, null, 0.6],
    chartName: 'Area chart (5 data points)',
    shape: 'line',
    shapes: ['observation-1', 'observation-3', 'observation-5'],
    hover: 'observation-1',
    pointerOwner: 'shape',
    hoverTooltip: firstOfYear,
    focus: ['observation-1', 'observation-3', 'observation-5'],
    lastTooltip: 'Jan 05, 2026noteobservation-5value0.60upper0.90',
  },
] as const;

for (const trend of cases) {
  const { mark, interval, values } = trend;
  test(`${trend.variant}: isolated hover and connected keyboard observations share the overlay`, async ({ page }) => {
    await page.goto('/?story=testing--library-contracts--lifecycle&mode=preview');
    await expect(page.getByTestId('library-host').locator('svg').first()).toBeVisible();
    await settleEntrances(page);
    await page.evaluate(async ({ moduleUrl, mark, interval, values }) => {
      const { createChart } = await import(moduleUrl);
      const host = document.createElement('div');
      host.id = 'mixed-trend';
      host.style.cssText = 'width:600px;height:400px;margin:24px;background:white';
      document.body.replaceChildren(host);
      const state = window as ObservationWindow;
      state.focusedObservations = [];
      state.mixedTrend = createChart(host, {
        mark,
        animation: false,
        a11y: { table: false },
        data: values.map((value, index) => ({ date: `2026-01-0${index + 1}`, value, upper: value === null ? null : value + 0.3, note: `observation-${index + 1}` })),
        encoding: {
          x: { field: 'date', type: 'temporal' },
          y: { field: 'value', type: 'quantitative' },
          ...(interval ? { y2: { field: 'upper' } } : {}),
          description: { field: 'note', type: 'nominal' },
          tooltip: [{ field: 'note', type: 'nominal' }, { field: 'value', type: 'quantitative' }, ...(interval ? [{ field: 'upper', type: 'quantitative' }] : [])],
        },
      }, {
        autoResize: false,
        onMarkFocus(event) {
          state.focusedObservations.push({ value: event.datum.value, description: event.description, markId: event.element.getAttribute('data-mark-id') });
        },
      });
    }, { moduleUrl, mark, interval, values });
    const host = page.locator('#mixed-trend');
    const tooltip = host.getByRole('tooltip');

    // A reader hears the chart by name, and each isolated observation by its
    // description, before any interaction.
    await expect(host).toHaveAttribute('aria-roledescription', 'chart');
    await expect(host.getByRole('img')).toHaveAccessibleName(trend.chartName);
    const isolated = host.locator(`${trend.shape}[aria-label]`);
    await expect(isolated).toHaveCount(trend.shapes.length);
    expect(await isolated.evaluateAll((shapes) => shapes.map((shape) => shape.getAttribute('aria-label')))).toEqual(trend.shapes);

    // Isolated observations keep their point or interval geometry while the
    // overlay owns pointer inspection wherever a connected path exists.
    const point = host.locator(`${trend.shape}[aria-label="${trend.hover}"]`);
    const box = (await point.boundingBox())!;
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    const underPointer = await point.evaluate((element, { x, y }) => {
      const hit = document.elementFromPoint(x, y);
      return hit === element ? 'shape' : hit?.hasAttribute('data-voronoi-overlay') ? 'overlay' : hit?.tagName;
    }, { x, y });
    expect(underPointer).toBe(trend.pointerOwner);
    await page.mouse.move(x, y);
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toHaveText(trend.hoverTooltip);

    await host.focus();
    for (let i = 1; i < trend.focus.length; i++) await host.press('ArrowRight');
    await host.press('Enter');
    const focused = await page.evaluate(() => (window as ObservationWindow).focusedObservations);
    expect(focused.map((observation) => observation.value)).toEqual(values.filter((value) => value !== null));
    expect(focused.map((observation) => observation.description)).toEqual(trend.focus);
    expect(focused[(trend.focus as readonly string[]).indexOf(trend.hover)].markId).toBe(await point.getAttribute('data-mark-id'));
    await expect(tooltip).toHaveText(trend.lastTooltip);
    await page.evaluate(() => (window as ObservationWindow).mixedTrend.destroy());
  });
}
