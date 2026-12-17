import { expect, type Locator, type Page, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { ChartInstance } from '../../packages/vanilla/src/mount';
import { settleEntrances } from '../settle';

type ReviewWindow = Window & { releaseChart: ChartInstance };
const rendererModule = `/@fs${path.resolve(__dirname, '../../packages/vanilla/src/mount.ts')}`;

const fixture = '/?story=testing--library-contracts--lifecycle&mode=preview';

/**
 * Each renderer's keyboard walk: ArrowRight `arrows` times from the first mark
 * lands on `selected`, whose Enter emits `evidence` and shows `tooltip`.
 * `next` is the mark one ArrowRight from the first, which a resize must keep.
 */
const renderers = [
  {
    name: 'Bar list',
    selector: '.oc-barlist-row',
    arrows: 1,
    next: 'Texas',
    selected: 'Texas',
    tooltip: 'Texasgdp2.60',
    evidence: { label: 'Texas', value: 2.6, data: { state: 'Texas', label: 'TX', gdp: 2.6, pop: 30.5 } },
  },
  {
    // Alaska, one step in, has no data; Florida is the first region with a row.
    name: 'Map',
    selector: '.oc-map-feature',
    arrows: 4,
    next: 'feature:02',
    selected: 'feature:12',
    tooltip: 'RegionFloridagdp1.60',
    evidence: {
      kind: 'feature',
      id: '12',
      name: 'Florida',
      data: { state: 'Florida', label: 'FL', gdp: 1.6, pop: 22.6 },
    },
  },
  {
    name: 'Tile map',
    selector: '.oc-tilemap-tile',
    arrows: 1,
    next: 'VT',
    selected: 'VT',
    tooltip: 'VermontValue2.60',
    evidence: {
      stateCode: 'VT',
      stateName: 'Vermont',
      value: 2.6,
      data: { state: 'VT', value: 2.6, stateName: 'Vermont' },
    },
  },
  {
    name: 'Sankey',
    selector: '.oc-sankey-node',
    arrows: 1,
    next: 'node:Natural Gas',
    selected: 'node:Natural Gas',
    tooltip: 'Natural GasTotal flow64.0',
    evidence: { id: 'Natural Gas', label: 'Natural Gas' },
  },
] as const;

/** Opens the lifecycle fixture on `renderer` with its entrance played out. */
async function openRenderer(page: Page, renderer: string): Promise<Locator> {
  await page.goto(fixture);
  await page.getByRole('combobox', { name: 'Renderer', exact: true }).selectOption(renderer);
  const host = page.getByTestId('library-host');
  await expect(host.locator('svg, table').first()).toBeVisible();
  await settleEntrances(page);
  return host;
}

/** The row-click payload the fixture last printed, parsed. */
async function emitted(page: Page): Promise<unknown> {
  return JSON.parse((await page.getByTestId('selected-evidence').textContent()) ?? '');
}

for (const renderer of renderers) {
  const { name, selector } = renderer;
  test(`${name}: keyboard evidence, native Tab exit, resize, rejected edit and settled export`, async ({ page, browserName }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const host = await openRenderer(page, name);
    const first = host.locator(selector).first();
    await expect(first).toBeVisible();
    await expect(host.locator('svg').first()).not.toHaveClass(/oc-animate/);
    await first.focus();
    for (let step = 0; step < renderer.arrows; step++) await page.keyboard.press('ArrowRight');
    const focused = host.locator('[data-navigation-key]:focus');
    await expect(focused).toHaveAttribute('data-navigation-key', renderer.selected);
    await expect(page.getByTestId('selected-evidence')).toHaveText('No selection');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('selected-evidence')).not.toHaveText('No selection');
    expect(await emitted(page)).toEqual(renderer.evidence);
    await expect(host.locator('.oc-tooltip')).toBeVisible();
    await expect(host.locator('.oc-tooltip')).toHaveText(renderer.tooltip);
    await page.keyboard.press('Escape');
    await expect(host.locator('.oc-tooltip')).toBeHidden();
    await page.keyboard.press('Tab');
    // Marks must not trap Tab: it moves to the next native stop, the
    // attribution link. WebKit leaves links and buttons out of the Tab order,
    // so there nothing follows the chart and focus returns to the document.
    if (browserName === 'webkit') {
      await expect.poll(() => page.evaluate(() => document.activeElement === document.body)).toBe(true);
    } else {
      await expect(host.getByRole('link', { name: 'OpenChart' })).toBeFocused();
    }
    await expect(focused).toHaveCount(0);
    await first.focus();
    await page.keyboard.press('ArrowRight');
    await expect(focused).toHaveAttribute('data-navigation-key', renderer.next);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(async () => Number((await host.locator('svg').first().getAttribute('viewBox'))!.split(' ')[2])).toBeLessThan(391);
    await expect(focused).toHaveAttribute('data-navigation-key', renderer.next);
    await page.getByRole('button', { name: 'Reject invalid update', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Invalid data rejected; previous view preserved');
    await expect(first).toBeVisible();
    await page.getByRole('button', { name: 'Update', exact: true }).click();
    await expect(host).toContainText(`${name}: revision 1`);
    const textFits = await host.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      return [...element.querySelectorAll('.oc-title,.oc-subtitle')].every((text) => {
        const box = text.getBoundingClientRect();
        return box.left >= bounds.left - 1 && box.right <= bounds.right + 1;
      });
    });
    expect(textFits).toBe(true);
    await expect(host.locator('svg').first()).not.toHaveClass(/oc-animate/);
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.svg$/);
    expect(await download.failure()).toBeNull();
    const exported = await readFile((await download.path())!, 'utf8');
    expect(exported).toContain(`${name}: revision 1`);
    expect(exported).not.toContain('oc-animate');
    expect(errors).toEqual([]);
  });
}

test('Map: a pointer click on a region reports that region and its row', async ({ page }) => {
  const host = await openRenderer(page, 'Map');
  const texas = host.locator('path.oc-map-feature[data-feature-id="48"]');
  const california = host.locator('path.oc-map-feature[data-feature-id="06"]');
  await texas.click();
  expect(await emitted(page)).toEqual({
    kind: 'feature',
    id: '48',
    name: 'Texas',
    data: { state: 'Texas', label: 'TX', gdp: 2.6, pop: 30.5 },
  });
  await expect(host.locator('.oc-tooltip')).toHaveText('RegionTexasgdp2.60');
  await california.click();
  expect(await emitted(page)).toEqual({
    kind: 'feature',
    id: '06',
    name: 'California',
    data: { state: 'California', label: 'CA', gdp: 3.9, pop: 39 },
  });
  await expect(host.locator('.oc-tooltip')).toHaveText('RegionCaliforniagdp3.90');
});

const statesByGdp = [
  'California', 'Texas', 'New York', 'Florida', 'Illinois',
  'Pennsylvania', 'Ohio', 'Georgia', 'New Jersey', 'Washington',
];

/**
 * Opens the fixture's table on a held clock. The clock runs until the table
 * has played its entrance, then holds, so the search debounce fires only when
 * the test runs the clock.
 */
async function openHeldTable(page: Page) {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  const host = await openRenderer(page, 'Table');
  await page.clock.pauseAt(new Date('2026-01-01T01:00:00Z'));
  const table = {
    host,
    search: host.getByRole('searchbox', { name: 'Search table' }),
    states: host.locator('tbody td[data-column="state"]'),
    status: host.getByRole('status'),
    body: host.locator('tbody'),
    evidence: page.getByTestId('selected-evidence'),
  };
  await expect(table.states).toHaveText(statesByGdp);
  return table;
}

test('table: a typed query filters the rows once its debounce runs, then Enter reports the row', async ({ page }) => {
  const { host, search, states, status, body, evidence } = await openHeldTable(page);
  await search.fill('California');
  await expect(search).toHaveValue('California');
  await expect(states).toHaveText(statesByGdp);
  await page.clock.runFor(1000);
  await expect(states).toHaveText(['California']);
  await expect(status).toHaveText('1 result found');
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('California');
  await expect(evidence).toHaveText('No selection');
  await body.focus();
  await page.keyboard.press('ArrowDown');
  await expect(host.locator('.oc-table-cell-focus')).toHaveText('California');
  await page.keyboard.press('Enter');
  expect(await emitted(page)).toEqual({ state: 'California', label: 'CA', gdp: 3.9, pop: 39 });
});

test('table: Escape cancels a pending query, keeping every row, focus and no row action', async ({ page }) => {
  const { search, states, status, body, evidence } = await openHeldTable(page);
  await search.fill('California');
  await expect(states).toHaveText(statesByGdp);
  await search.press('Escape');
  await expect(search).toHaveValue('');
  await expect(body).toBeFocused();
  await expect(status).toHaveText('Search cleared');
  // Run the held clock well past the debounce the typing scheduled: a stale
  // search would filter the rows and announce its count here.
  await page.clock.runFor(1000);
  await expect(states).toHaveText(statesByGdp);
  await expect(status).toHaveText('Search cleared');
  await expect(search).toHaveValue('');
  await expect(body).toBeFocused();
  await expect(evidence).toHaveText('No selection');
});

test('table: sort retains header focus and priority cells stay navigable', async ({ page }) => {
  const host = await openRenderer(page, 'Table');
  const header = host.locator('th[data-column="state"]');
  await header.focus();
  await page.keyboard.press('Enter');
  await expect(header).toBeFocused();
  await expect(host.locator('tbody td[data-column="state"]')).toHaveText([...statesByGdp].sort());
  await page.keyboard.press('ArrowDown');
  await expect(host.locator('.oc-table-cell-focus')).toHaveText('California');
  await page.keyboard.press('Enter');
  expect(await emitted(page)).toEqual({ state: 'California', label: 'CA', gdp: 3.9, pop: 39 });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(host.locator('.oc-table--priority')).toBeVisible();
  await expect(host.locator('tbody')).toBeFocused();
  await page.keyboard.press('End');
  await expect(host.locator('.oc-table-cell-focus')).toBeVisible();
  await expect(host.locator('.oc-table-cell-focus')).toContainText('More');
  const summary = host.locator('summary').first();
  await summary.focus();
  await page.keyboard.press('Enter');
  await expect(host.locator('details').first()).toHaveAttribute('open', '');
  await page.keyboard.press('Space');
  await expect(host.locator('details').first()).not.toHaveAttribute('open');
});

test('graph: the canvas releases both Tab directions', async ({ page }) => {
  await page.goto('/?story=graphs--graphs&mode=preview');
  const canvas = page.locator('.oc-graph-canvas').first();
  await expect(canvas).toBeVisible();
  await canvas.focus();
  await page.keyboard.press('Tab');
  await expect(canvas).not.toBeFocused();
  await canvas.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(canvas).not.toBeFocused();
});

test('race mark changes replace the mark and keep the playhead and playback', async ({ page, isMobile }) => {
  test.skip(Boolean(isMobile), 'The live swap is exercised in the desktop invariants project.');
  await page.goto('/?mode=preview&story=testing--race--marks');

  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  const play = page.getByRole('button', { name: 'Play', exact: true });
  const time = page.getByRole('slider', { name: 'Time' });
  const picker = page.getByRole('combobox', { name: 'Mark' });
  await pause.click();
  await time.fill('8.5');
  await play.click();
  const position = async () => Number(await time.inputValue());
  await expect.poll(position).toBeGreaterThan(8.5);

  const host = page.getByTestId('race-host');
  await expect(host.locator('.oc-race-rows rect').first()).toBeVisible();
  await expect(picker).toBeEnabled();
  for (const [mark, current, previous] of [
    [
      'line',
      '.oc-race-line path[data-key]',
      '.oc-race-rows, .oc-race-period, .oc-race-summary, .oc-race-mark > .oc-race-axis',
    ],
    ['table', '.oc-race-table-grid tbody tr', '.oc-race-line'],
    ['bar', '.oc-race-rows rect', '.oc-race-table'],
  ]) {
    // Bracket the React change handler and read again after the next scheduled playback frame.
    const observation = await picker.evaluateHandle((select) => {
      const readTime = () =>
        document.querySelector<HTMLInputElement>('input[aria-label="Time"]')?.valueAsNumber;
      const samples = new Promise<(number | undefined)[]>((resolve) => {
        select.addEventListener(
          'change',
          () => {
            const before = readTime();
            document.addEventListener(
              'change',
              () => {
                const after = readTime();
                requestAnimationFrame(() => resolve([before, after, readTime()]));
              },
              { once: true },
            );
          },
          { capture: true, once: true },
        );
      });
      return { samples };
    });
    try {
      await picker.selectOption(mark);
      const [before, after, nextFrame] = await observation.evaluate(({ samples }) => samples);
      expect(before).toBeGreaterThan(8.5);
      expect(after).toBe(before);
      expect(nextFrame).toBeGreaterThanOrEqual(Number(before));
      await expect(host.locator(current).first()).toBeVisible();
      await expect(host.locator(previous)).toHaveCount(0);
      await expect(pause).toBeVisible();
      await expect.poll(position).toBeGreaterThan(Number(before));
    } finally {
      await observation.dispose();
    }
  }
});

test('canvas updates and resizes retain visible, interactive SVG chrome above the paint layer', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1000, height: 760 });
  await page.goto(fixture);
  await expect(page.getByTestId('library-host').locator('svg').first()).toBeVisible();
  await page.evaluate(async (moduleUrl) => {
    const { createChart } = await import(moduleUrl);
    const host = document.createElement('div');
    host.id = 'release-review-chart';
    host.style.cssText = 'width:600px;height:400px;margin:24px;background:white';
    document.body.replaceChildren(host);
    const spec = {
      mark: 'point',
      animation: { enter: false, update: true },
      chrome: { title: 'Canvas scatter after update', subtitle: 'Axes and chrome stay above the canvas surface' },
      data: Array.from({ length: 60 }, (_, i) => ({ id: i, x: i % 10, y: (i * 17) % 100 })),
      encoding: {
        x: { field: 'x', type: 'quantitative' },
        y: { field: 'y', type: 'quantitative' },
        key: { field: 'id', type: 'nominal' },
      },
    };
    const chart: ChartInstance = createChart(host, spec, { renderer: 'canvas', responsive: false });
    (window as ReviewWindow).releaseChart = chart;
    chart.update({ ...spec, data: spec.data.map((row) => ({ ...row, y: 100 - row.y })) });
  }, rendererModule);
  const host = page.locator('#release-review-chart');
  await expect(host.locator('svg')).not.toHaveClass(/oc-transitioning/);
  const chromeAboveCanvas = () => host.evaluate((element) => {
    const canvas = element.querySelector('canvas')!;
    const svg = element.querySelector('svg')!;
    const title = element.querySelector('.oc-title')!;
    const bounds = title.getBoundingClientRect();
    const top = document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
    return !!(canvas.compareDocumentPosition(svg) & Node.DOCUMENT_POSITION_FOLLOWING) &&
      !!top && (top === title || title.contains(top));
  });
  expect(await chromeAboveCanvas()).toBe(true);
  await page.evaluate(() => {
    document.querySelector<HTMLElement>('#release-review-chart')!.style.width = '800px';
    (window as ReviewWindow).releaseChart.resize();
  });
  await expect(host.locator('svg')).not.toHaveClass(/oc-transitioning/);
  expect(await chromeAboveCanvas()).toBe(true);
  const screenshot = testInfo.outputPath('canvas-after-update-and-resize.png');
  await host.screenshot({ path: screenshot });
  await testInfo.attach('canvas-after-update-and-resize', { path: screenshot, contentType: 'image/png' });
});

test('donut labels remain attached to their slices while a resized center is in motion', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1000, height: 760 });
  await page.goto(fixture);
  await expect(page.getByTestId('library-host').locator('svg').first()).toBeVisible();
  const frames = await page.evaluate(async (moduleUrl) => {
    const { createChart } = await import(moduleUrl);
    const host = document.createElement('div');
    host.id = 'release-review-chart';
    host.style.cssText = 'width:600px;height:400px;margin:24px;background:white';
    document.body.replaceChildren(host);
    const spec = {
      mark: { type: 'arc', innerRadius: 55 },
      animation: { preset: 'fluid', enter: false },
      chrome: { title: 'Donut resized with attached labels' },
      data: [{ status: 'Healthy', value: 24 }, { status: 'Degraded', value: 4 }, { status: 'Down', value: 2 }],
      encoding: {
        theta: { field: 'value', type: 'quantitative' },
        color: { field: 'status', type: 'nominal' },
      },
      labels: { density: 'all' }, legend: { show: false },
    };
    const chart: ChartInstance = createChart(host, spec, { responsive: false });
    (window as ReviewWindow).releaseChart = chart;
    const original = chart.layout;
    host.style.width = '800px';
    host.style.height = '500px';
    const handle = chart.beginManualUpdate(spec)!;
    if (!handle) throw new Error('Expected a resize transition');
    const positions = (layout: typeof chart.layout, progress: number) => layout.marks.flatMap((mark) => {
      if (mark.type !== 'arc' || !mark.label?.visible) return [];
      const before = original.marks.find((item) => item.key === mark.key);
      const after = chart.layout.marks.find((item) => item.key === mark.key);
      if (before?.type !== 'arc' || after?.type !== 'arc' || !before.label || !after.label)
        throw new Error('Missing label endpoints');
      const group = [...host.querySelectorAll<SVGGElement>('.oc-mark-arc')].find((element) => element.getAttribute('data-key') === mark.key)!;
      const text = group.querySelector<SVGTextElement>('.oc-mark-label')!;
      const transform = group.transform.baseVal.consolidate()!.matrix;
      return [{ expectedX: before.label.x + (after.label.x - before.label.x) * progress,
        expectedY: before.label.y + (after.label.y - before.label.y) * progress,
        expectedCenterX: mark.center.x, expectedCenterY: mark.center.y,
        actualCenterX: transform.e, actualCenterY: transform.f,
        actualX: text.x.baseVal.getItem(0).value + transform.e,
        actualY: text.y.baseVal.getItem(0).value + transform.f }];
    });
    const initial = positions(original, 0);
    handle.step(150);
    const sampled = chart.sampleLayout();
    const moving = sampled.marks.find((mark) => mark.type === 'arc' && mark.label?.visible);
    const before = original.marks.find((mark) => mark.key === moving?.key);
    const after = chart.layout.marks.find((mark) => mark.key === moving?.key);
    if (moving?.type !== 'arc' || before?.type !== 'arc' || after?.type !== 'arc' ||
      before.center.x === after.center.x) throw new Error('Expected a moving arc center');
    // sampleLayout samples centers, while label metadata describes the destination.
    // Derive the label's expected progress from the current center, not that metadata.
    const progress = (moving.center.x - before.center.x) / (after.center.x - before.center.x);
    const midpoint = positions(sampled, progress);
    // Keep the manual frame visible for screenshot inspection; destroy owns cancellation.
    return { initial, midpoint, progress };
  }, rendererModule);
  expect(frames.progress).toBeGreaterThan(0);
  expect(frames.progress).toBeLessThan(1);
  expect(frames.initial.length).toBeGreaterThan(0);
  expect(frames.midpoint).toHaveLength(frames.initial.length);
  for (const positions of [frames.initial, frames.midpoint]) {
    for (const position of positions) {
      expect(position.actualCenterX).toBeCloseTo(position.expectedCenterX, 3);
      expect(position.actualCenterY).toBeCloseTo(position.expectedCenterY, 3);
      expect(position.actualX).toBeCloseTo(position.expectedX, 3);
      expect(position.actualY).toBeCloseTo(position.expectedY, 3);
    }
  }
  const screenshot = testInfo.outputPath('donut-during-resize.png');
  await page.locator('#release-review-chart').screenshot({ path: screenshot });
  await testInfo.attach('donut-during-resize', { path: screenshot, contentType: 'image/png' });
});
