/**
 * The static table SVG lands where the live HTML table does: column edges
 * and row tops within 1 px of the live `th` and `tr` boxes, in the mode and
 * density `resolveTablePresentation` picks for both. Measured on a fixture
 * whose compiled widths fit at both widths, since the live table only takes
 * `compileTable`'s widths when they fit. Also checks that `export('png')`
 * rasterizes at twice the container width with its font embedded.
 */

import path from 'node:path';
import type { TableSpec } from '@opendata-ai/openchart-core';
import { expect, type Page, test } from '@playwright/test';
import { tableExportFixture } from '../../examples/src/testing/table-export-fixture';

const source = (file: string) =>
  `/@fs${path.resolve(__dirname, '../../packages/vanilla/src', file)}`;
const modules = {
  mount: source('table-mount.ts'),
  render: source('static-render.ts'),
  presentation: source('table-presentation.ts'),
};

/** Short labels and values, so every column's min-content is below its compiled width at 480. */
const parityFixture: TableSpec = {
  type: 'table',
  animation: false,
  data: Array.from({ length: 12 }, (_, i) => ({
    city: `City ${i}`,
    code: `C${i}`,
    pop: 1000 + i * 37,
    area: 40 + i,
  })),
  columns: [
    { key: 'city', label: 'City' },
    { key: 'code', label: 'Code' },
    { key: 'pop', label: 'Pop', format: ',.0f' },
    { key: 'area', label: 'Area' },
  ],
  pagination: { pageSize: 5 },
};

test.beforeEach(async ({ page }) => {
  await page.goto('/?story=testing--fixtures--table-export&mode=preview');
  await page.waitForSelector('.oc-table-wrapper table');
});

/** Three explicit 100 px columns: their compiled total (300) is below the container width. */
const fixedWidthFixture: TableSpec = {
  type: 'table',
  animation: false,
  data: parityFixture.data,
  columns: [
    { key: 'city', label: 'City', width: '100px' },
    { key: 'code', label: 'Code', width: '100px' },
    { key: 'pop', label: 'Pop', width: '100px', format: ',.0f' },
  ],
  pagination: { pageSize: 5 },
};

/**
 * Mounts `spec` live at `width` and renders it statically, and returns the
 * live `th` spans, `tr` tops and table height beside the SVG's header boxes,
 * row tops, rule length and totals bottom, all relative to each table's top left.
 */
async function measureTables(page: Page, spec: TableSpec, width: number) {
  return page.evaluate(
    async ({ modules, spec, width }) => {
      const { createTable } = await import(modules.mount);
      const { renderStaticParts } = await import(modules.render);
      const { resolveTablePresentation } = await import(modules.presentation);
      const host = document.createElement('div');
      host.style.width = `${width}px`;
      document.body.replaceChildren(host);
      createTable(host, spec, { autoResize: false });
      await document.fonts.ready;
      const table = host.querySelector('table') as HTMLTableElement;
      const origin = table.getBoundingClientRect();
      const live = {
        columns: [...table.querySelectorAll('thead th')].map((th) => {
          const box = th.getBoundingClientRect();
          return [box.left - origin.left, box.width];
        }),
        rows: Array.from(table.rows, (row) => {
          const top = row.getBoundingClientRect().top - origin.top;
          const totalsCell = row.parentElement === table.tFoot ? row.cells[0] : undefined;
          // The SVG totals box starts below the rule, which the live footer owns.
          const borderTop = totalsCell
            ? Number.parseFloat(getComputedStyle(totalsCell).borderTopWidth)
            : 0;
          return top + borderTop;
        }),
        tableWidth: origin.width,
        tableHeight: origin.height,
        classes: host.firstElementChild?.className ?? '',
      };
      const svg: SVGElement = renderStaticParts(spec, { width }).svg;
      const header = [...svg.querySelectorAll('.oc-table-header .oc-table-cell-box')];
      const body = [...svg.querySelectorAll('.oc-table-body .oc-table-row')].map((row) =>
        row.querySelector('.oc-table-cell-box'),
      );
      const total = svg.querySelector('.oc-table-total .oc-table-cell-box');
      const top = Number(header[0].getAttribute('y'));
      const rule = svg.querySelector('.oc-table-rule');
      const fixed = {
        columns: header.map((box) => [
          Number(box.getAttribute('x')),
          Number(box.getAttribute('width')),
        ]),
        rows: [header[0], ...body, ...(total ? [total] : [])].map(
          (box) => Number(box?.getAttribute('y')) - top,
        ),
        ruleLength: Number(rule?.getAttribute('x2')) - Number(rule?.getAttribute('x1')),
        bodyRowHeight: Number(body[0]?.getAttribute('height')),
        totalsBottom: total
          ? Number(total.getAttribute('y')) + Number(total.getAttribute('height')) - top
          : null,
      };
      return {
        live,
        fixed,
        presentation: resolveTablePresentation(spec, spec.columns.length, width),
      };
    },
    { modules, spec, width },
  );
}

/** The largest gap between the live and static column spans and row tops, after checking both have the same counts. */
function worstOffset(measured: Awaited<ReturnType<typeof measureTables>>, width: number): number {
  expect(measured.fixed.columns).toHaveLength(measured.live.columns.length);
  expect(measured.fixed.rows).toHaveLength(measured.live.rows.length);
  const measurements = [
    ...measured.live.columns.flatMap(([x, w], i) => [
      { label: `column ${i} x`, live: x, fixed: measured.fixed.columns[i][0] },
      { label: `column ${i} width`, live: w, fixed: measured.fixed.columns[i][1] },
    ]),
    ...measured.live.rows.map((top, i) => ({
      label: `row ${i} top`,
      live: top,
      fixed: measured.fixed.rows[i],
    })),
  ];
  const withOffsets = measurements.map((m) => ({ ...m, offset: Math.abs(m.live - m.fixed) }));
  const worst = withOffsets.reduce((max, m) => (m.offset > max.offset ? m : max));
  const description = `${worst.offset} px at ${width} on ${worst.label} (live ${worst.live}, static ${worst.fixed})`;
  test.info().annotations.push({ type: 'worst offset', description });
  console.log(`table-static-parity worst offset: ${description}`);
  return worst.offset;
}

for (const { width, density } of [
  { width: 680, density: 'regular' },
  { width: 480, density: 'condensed' },
]) {
  test(`static columns and rows match the live table at ${width} (${density})`, async ({
    page,
  }) => {
    const measured = await measureTables(page, parityFixture, width);
    expect(measured.presentation).toEqual({ mode: 'table', density });
    expect(measured.live.classes).toContain(`oc-table--${density}`);
    expect(measured.fixed.bodyRowHeight).toBe(density === 'regular' ? 48 : 40);
    expect(worstOffset(measured, width)).toBeLessThanOrEqual(1);
  });
}

test('fixed columns narrower in total than the width spread across it, live and static', async ({
  page,
}) => {
  const measured = await measureTables(page, fixedWidthFixture, 640);
  expect(measured.live.tableWidth).toBe(640);
  expect(measured.fixed.ruleLength).toBe(640);
  expect(worstOffset(measured, 640)).toBeLessThanOrEqual(1);
});

test('the live and static tables reserve one rule above the totals', async ({ page }) => {
  const measured = await measureTables(page, { ...parityFixture, totalRow: true }, 680);
  expect(measured.live.tableHeight).toBe(measured.fixed.totalsBottom);
  expect(worstOffset(measured, 680)).toBeLessThanOrEqual(1);
});

test('cards show a single full-width rule above the totals', async ({ page }) => {
  await page.evaluate(
    async ({ mount, spec }) => {
      const { createTable } = await import(mount);
      const host = document.createElement('div');
      host.style.width = '360px';
      document.body.replaceChildren(host);
      createTable(host, spec, { autoResize: false });
    },
    { mount: modules.mount, spec: { ...parityFixture, totalRow: true, mobileLayout: 'cards' } },
  );

  const rules = await page.locator('.oc-table--cards table').evaluate((table) => ({
    bodyRows: [...table.querySelectorAll('tbody tr')].map(
      (row) => getComputedStyle(row).borderBottomWidth,
    ),
    totalsRow: [...table.querySelectorAll('tfoot tr')].map(
      (row) => getComputedStyle(row).borderTopWidth,
    ),
    totalsCells: [...table.querySelectorAll('tfoot td')].map(
      (cell) => getComputedStyle(cell).borderTopWidth,
    ),
  }));
  expect(rules).toEqual({
    bodyRows: ['1px', '1px', '1px', '1px', '0px'],
    totalsRow: ['1px'],
    totalsCells: ['0px', '0px', '0px', '0px'],
  });
});

/** Mounts `spec` at 680 px, exports a PNG, and reads back its size, colors and the SVG it rasterized. */
async function exportPNGFromPage(page: Page, spec: TableSpec) {
  return page.evaluate(
    async ({ modules, spec }) => {
      const { createTable } = await import(modules.mount);
      const rasterized: Promise<string>[] = [];
      const createObjectURL = URL.createObjectURL.bind(URL);
      URL.createObjectURL = (blob: Blob) => {
        if (blob.type.startsWith('image/svg+xml')) rasterized.push(blob.text());
        return createObjectURL(blob);
      };
      const host = document.createElement('div');
      host.style.width = '680px';
      document.body.replaceChildren(host);
      // The story page self-hosts Inter under this name, so the export has a face to embed.
      const theme = { fonts: { family: "'Inter Gallery', sans-serif" } };
      const table = createTable(host, spec, { autoResize: false, theme });
      try {
        const png: Blob = await table.export('png');
        const bitmap = await createImageBitmap(png);
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
        context.drawImage(bitmap, 0, 0);
        const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
        const colors = new Set<number>();
        for (let i = 0; i < pixels.length; i += 4)
          colors.add((pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2]);
        const svg = (await Promise.all(rasterized)).join('\n');
        const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
        return {
          type: png.type,
          width: bitmap.width,
          colors: colors.size,
          svg,
          svgWidth: Number(doc.documentElement.getAttribute('width')),
          hrefs: [...doc.querySelectorAll('image')].map((image) => image.getAttribute('href')),
          placeholdersShown: [...doc.querySelectorAll('.oc-table-image-placeholder')].filter(
            (placeholder) => placeholder.getAttribute('display') !== 'none',
          ).length,
        };
      } finally {
        URL.createObjectURL = createObjectURL;
      }
    },
    { modules, spec },
  );
}

test("export('png') rasterizes at twice the container width with its font embedded", async ({
  page,
}) => {
  const result = await exportPNGFromPage(page, parityFixture);
  expect(result.type).toBe('image/png');
  expect(result.width).toBe(680 * 2);
  expect(result.colors).toBeGreaterThan(2);
  expect(result.svg).toContain('@font-face');
  expect(result.svg).toMatch(/font-family:\s*['"]?Inter Gallery/);
});

test("export('png') inlines the fixture's images and placeholders its broken logo", async ({
  page,
}) => {
  const result = await exportPNGFromPage(page, tableExportFixture);
  expect(result.type).toBe('image/png');
  // The fixture's fixed-width columns total more than 680, so the image is as wide as they are.
  expect(result.width).toBe(2 * result.svgWidth);
  expect(result.hrefs).toHaveLength(9);
  for (const href of result.hrefs) expect(href).toMatch(/^data:/);
  expect(result.placeholdersShown).toBe(1);
});

test('a sticky total label fits above its sums across phone and desktop layouts', async ({ page }) => {
  const label = 'All trips to and from the central railway station in the previous calendar year';
  const results = await page.evaluate(async ({ mount, label }) => {
    const { createTable } = await import(mount);
    const host = document.createElement('div');
    document.body.replaceChildren(host);
    const results = [];
    for (const [width, mobileLayout] of [[330, 'cards'], [360, 'priority'], [680, 'scroll']] as const) {
      for (const axisTick of [12, 14]) {
        host.style.width = `${width}px`;
        const table = createTable(host, {
          type: 'table', animation: false, mobileLayout, stickyFirstColumn: true,
          theme: { fonts: { sizes: { axisTick } } },
          data: [{ Trips: 1200, Route: 7 }, { Trips: 800, Route: 19 }],
          columns: [{ key: 'Trips' }, { key: 'Route', total: false }],
          totalRow: { label },
        }, { autoResize: false });
        try {
          await document.fonts.ready;
          const footer = host.querySelector('tfoot')!;
          const sum = footer.querySelector('[data-column="Trips"]')!;
          const row = sum.closest('tr')!;
          const heading = [...footer.querySelectorAll('td, th')].find(cell => cell.textContent === label);
          const bounds = heading?.getBoundingClientRect();
          const scroll = host.querySelector('.oc-table-scroll')!;
          results.push({
            width, axisTick,
            label: heading?.textContent,
            sum: sum.textContent,
            accessible: row.getAttribute('aria-label'),
            sticky: getComputedStyle(footer).position,
            fits: !!bounds && bounds.height > 0 && bounds.bottom <= sum.getBoundingClientRect().top + 1
              && scroll.scrollWidth <= scroll.clientWidth + 1,
          });
        } finally {
          table.destroy();
        }
      }
    }
    return results;
  }, { mount: modules.mount, label });
  expect(results).toEqual([330, 360, 680].flatMap(width =>
    [12, 14].map(axisTick => ({
      width, axisTick, label, sum: '2,000', accessible: label, sticky: 'sticky', fits: true,
    })),
  ));
});
