import type {
  BarTableCell,
  ColumnConfig,
  DeltaTableCell,
  SparklineTableCell,
  TableLayout,
  TableSpec,
} from '@opendata-ai/openchart-core';
import { compileTable } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { tableExportFixture } from '../../../../examples/src/testing/table-export-fixture';
import { renderStaticSVG } from '../static';
import { resolveTablePresentation } from '../table-presentation';

/** Padding on each side of a cell, per density, as `th, td` in table.css. */
const CELL_PADDING_X = { condensed: 12, regular: 16, relaxed: 20 } as const;

const rows = Array.from({ length: 25 }, (_, i) => ({
  name: `Row ${String(i).padStart(2, '0')}`,
  value: 1000 + ((i * 37) % 25) * 10,
  region: ['North', 'South', 'East'][i % 3],
}));

/** A 25-row, three-column text table paged at ten rows. */
function textTable(overrides: Partial<TableSpec> = {}): TableSpec {
  return {
    type: 'table',
    animation: false,
    data: rows,
    columns: [
      { key: 'name', label: 'Name' },
      { key: 'value', label: 'Value', format: ',.0f' },
      { key: 'region', label: 'Region', align: 'center' },
    ],
    pagination: { pageSize: 10 },
    ...overrides,
  };
}

function parse(svg: string): Document {
  return new DOMParser().parseFromString(svg, 'image/svg+xml');
}

function num(el: Element | null | undefined, name: string): number {
  return Number(el?.getAttribute(name));
}

function headerLabels(doc: Document): string[] {
  return [...doc.querySelectorAll('.oc-table-header .oc-table-cell text')].map(
    (el) => el.textContent ?? '',
  );
}

function bodyRows(doc: Document): Element[] {
  return [...doc.querySelectorAll('.oc-table-body .oc-table-row')];
}

/** The text of each cell in a column, top to bottom. */
function columnTexts(doc: Document, key: string): string[] {
  return bodyRows(doc).map(
    (row) => row.querySelector(`.oc-table-cell[data-column="${key}"]`)?.textContent ?? '',
  );
}

function rowHeights(doc: Document): number[] {
  return bodyRows(doc).map((row) => num(row.querySelector('.oc-table-cell-box'), 'height'));
}

function headerBoxes(doc: Document): Array<{ x: number; width: number }> {
  return [...doc.querySelectorAll('.oc-table-header .oc-table-cell-box')].map((box) => ({
    x: num(box, 'x'),
    width: num(box, 'width'),
  }));
}

function cellOf(doc: Document, rowIndex: number, key: string): Element {
  const cell = bodyRows(doc)[rowIndex]?.querySelector(`.oc-table-cell[data-column="${key}"]`);
  if (!cell) throw new Error(`No ${key} cell in row ${rowIndex}`);
  return cell;
}

function fixtureColumn(key: string): ColumnConfig[] {
  return tableExportFixture.columns.filter((column) => column.key === 'name' || column.key === key);
}

describe('renderStaticSVG for tables', () => {
  it('draws one header label per column, in column order', () => {
    const doc = parse(renderStaticSVG(textTable()));
    expect(headerLabels(doc)).toEqual(['NAME', 'VALUE', 'REGION']);
  });

  it('draws exactly the first page of rows in the spec sort', () => {
    const spec = textTable({ sort: { column: 'value', direction: 'desc' } });
    const doc = parse(renderStaticSVG(spec));
    const expected = [...rows]
      .sort((a, b) => b.value - a.value)
      .slice(0, 10)
      .map((row) => row.name);
    expect(columnTexts(doc, 'name')).toEqual(expected);
  });

  it('draws no search box and no pagination controls', () => {
    const svg = renderStaticSVG(textTable({ search: true }));
    for (const control of ['Search', 'Showing', 'Prev', 'Next', 'No results'])
      expect(svg).not.toContain(control);
    expect(svg).not.toContain('foreignObject');
    expect(svg).not.toContain('<input');
  });

  it('draws the title, subtitle and source, and the watermark only when enabled', () => {
    const spec = textTable({
      chrome: { title: 'Rows by value', subtitle: 'All regions', source: 'Source: test rows' },
    });
    const withMark = parse(renderStaticSVG(spec));
    expect(withMark.querySelector('.oc-title')?.textContent).toBe('Rows by value');
    expect(withMark.querySelector('.oc-subtitle')?.textContent).toBe('All regions');
    expect(withMark.querySelector('.oc-source')?.textContent).toBe('Source: test rows');
    expect(withMark.querySelector('.oc-watermark')).not.toBeNull();

    const withoutMark = parse(renderStaticSVG(spec, { watermark: false }));
    expect(withoutMark.querySelector('.oc-watermark')).toBeNull();
    expect(withoutMark.querySelector('.oc-source')).not.toBeNull();
  });

  it('draws the source below the last row', () => {
    const doc = parse(renderStaticSVG(textTable({ chrome: { source: 'Source: test rows' } })));
    const lastRow = bodyRows(doc).at(-1)?.querySelector('.oc-table-cell-box');
    expect(num(doc.querySelector('.oc-source'), 'y')).toBeGreaterThan(
      num(lastRow, 'y') + num(lastRow, 'height'),
    );
  });

  it('draws a totals row only when totalRow is on', () => {
    const total = parse(renderStaticSVG(textTable({ totalRow: true })));
    const sum = rows.reduce((acc, row) => acc + row.value, 0).toLocaleString('en-US');
    expect(total.querySelector('.oc-table-total')?.textContent).toContain('Total');
    expect(
      total.querySelector('.oc-table-total .oc-table-cell[data-column="value"]')?.textContent,
    ).toBe(sum);
    expect(parse(renderStaticSVG(textTable())).querySelector('.oc-table-total')).toBeNull();
  });

  it('stripes every second row when striped is on', () => {
    const doc = parse(renderStaticSVG(textTable({ striped: true })));
    const striped = bodyRows(doc).map((row) => row.querySelector('.oc-table-stripe') !== null);
    expect(striped).toEqual([false, true, false, true, false, true, false, true, false, true]);
    expect(parse(renderStaticSVG(textTable())).querySelector('.oc-table-stripe')).toBeNull();
  });

  it.each([
    ['condensed', 40],
    ['regular', 48],
    ['relaxed', 56],
  ] as const)('draws %s rows %i px tall, a 1 px rule apart', (density, height) => {
    const doc = parse(renderStaticSVG(textTable({ density })));
    expect(rowHeights(doc)).toEqual(Array(10).fill(height));
    const tops = bodyRows(doc).map((row) => num(row.querySelector('.oc-table-cell-box'), 'y'));
    expect(tops.slice(1).map((top, i) => top - tops[i])).toEqual(Array(9).fill(height + 1));
  });

  it('places columns at compileTable widths in table mode at 640', () => {
    const spec = textTable();
    const { columns } = compileTable(spec, { width: 640, height: 420 });
    const doc = parse(renderStaticSVG(spec, { width: 640 }));
    let x = 0;
    const expected = columns.map((column) => {
      const box = { x, width: column.width };
      x += column.width;
      return box;
    });
    expect(headerBoxes(doc)).toEqual(expected);
    expect(resolveTablePresentation(spec, columns.length, 640)).toEqual({
      mode: 'table',
      density: 'regular',
    });
    expect(rowHeights(doc)).toEqual(Array(10).fill(48));
  });

  it('condenses rows at 480 as the live table does', () => {
    const spec = textTable();
    expect(resolveTablePresentation(spec, 3, 480).density).toBe('condensed');
    expect(rowHeights(parse(renderStaticSVG(spec, { width: 480 })))).toEqual(Array(10).fill(40));
  });

  it('draws only the priority 1 columns at 360 with mobileLayout priority', () => {
    const spec = textTable({
      mobileLayout: 'priority',
      columns: [
        { key: 'name', label: 'Name', priority: 1 },
        { key: 'value', label: 'Value', priority: 1 },
        { key: 'region', label: 'Region', priority: 2 },
      ],
    });
    const svg = renderStaticSVG(spec, { width: 360 });
    const doc = parse(svg);
    expect(headerLabels(doc)).toEqual(['NAME', 'VALUE']);
    // A static image has nothing to expand, so no Details column either.
    for (const word of ['Details', 'DETAILS', 'More']) expect(svg).not.toContain(word);
    expect(bodyRows(doc)[0]?.querySelectorAll('.oc-table-cell')).toHaveLength(2);
    const boxes = headerBoxes(doc);
    expect(boxes[1].x + boxes[1].width).toBe(360);
  });

  it('draws cards as the same priority table at 360', () => {
    const columns: ColumnConfig[] = [
      { key: 'name', label: 'Name', priority: 1 },
      { key: 'value', label: 'Value', priority: 1 },
      { key: 'region', label: 'Region', priority: 3 },
    ];
    const options = { width: 360, idPrefix: 'mobile' };
    expect(renderStaticSVG(textTable({ mobileLayout: 'cards', columns }), options)).toBe(
      renderStaticSVG(textTable({ mobileLayout: 'priority', columns }), options),
    );
  });

  it('spreads columns narrower in total than the width across it, as the live table does', () => {
    const spec = textTable({
      striped: true,
      columns: [
        { key: 'name', label: 'Name', width: '100px' },
        { key: 'value', label: 'Value', width: '100px' },
        { key: 'region', label: 'Region', width: '100px' },
      ],
    });
    const doc = parse(renderStaticSVG(spec, { width: 640 }));
    // Chromium gives each 213.33 px; cumulative rounding keeps whole pixels summing to 640.
    expect(headerBoxes(doc)).toEqual([
      { x: 0, width: 213 },
      { x: 213, width: 214 },
      { x: 427, width: 213 },
    ]);
    const rule = doc.querySelector('.oc-table-rule');
    expect([num(rule, 'x1'), num(rule, 'x2')]).toEqual([0, 640]);
    expect(num(doc.querySelector('.oc-table-stripe'), 'width')).toBe(640);
  });

  it('draws a scroll table at 360 as wide as its columns', () => {
    // Seven columns at the 60 px minimum need 420 px, more than 360.
    const keys = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const spec: TableSpec = {
      type: 'table',
      animation: false,
      mobileLayout: 'scroll',
      data: rows.map((_, i) => Object.fromEntries(keys.map((key) => [key, `${key}${i}`]))),
      columns: keys.map((key) => ({ key, label: key.toUpperCase() })),
      pagination: { pageSize: 10 },
    };
    const total = compileTable(spec, { width: 360, height: 420 }).columns.reduce(
      (sum, column) => sum + column.width,
      0,
    );
    expect(total).toBeGreaterThan(360);
    const root = parse(renderStaticSVG(spec, { width: 360 })).documentElement;
    expect(num(root, 'width')).toBe(total);
    expect(root.getAttribute('viewBox')?.split(' ')[2]).toBe(String(total));
    const boxes = headerBoxes(parse(renderStaticSVG(spec, { width: 360 })));
    expect(boxes.at(-1)!.x + boxes.at(-1)!.width).toBe(total);
  });

  it.each([640, 480, 360])('keeps an explicit relaxed density at %i px', (width) => {
    const spec = textTable({ density: 'relaxed', mobileLayout: 'scroll' });
    expect(rowHeights(parse(renderStaticSVG(spec, { width })))).toEqual(Array(10).fill(56));
  });

  it('anchors cell text start, middle or end per resolved align', () => {
    const doc = parse(renderStaticSVG(textTable(), { width: 640 }));
    const anchor = (key: string) =>
      cellOf(doc, 0, key).querySelector('text')?.getAttribute('text-anchor');
    expect([anchor('name'), anchor('region'), anchor('value')]).toEqual(['start', 'middle', 'end']);
    // The anchor x relative to the cell's left edge.
    const offset = (key: string) => {
      const cell = cellOf(doc, 0, key);
      return (
        num(cell.querySelector('text'), 'x') - num(cell.querySelector('.oc-table-cell-box'), 'x')
      );
    };
    const width = (key: string) =>
      num(cellOf(doc, 0, key).querySelector('.oc-table-cell-box'), 'width');
    expect([offset('name'), offset('region'), offset('value')]).toEqual([
      CELL_PADDING_X.regular,
      width('region') / 2,
      width('value') - CELL_PADDING_X.regular,
    ]);
  });

  it('draws each bar as the live cell does: whole percents of the cell width, inset per density', () => {
    const spec: TableSpec = {
      type: 'table',
      animation: false,
      density: 'regular',
      // Uneven values, so the shares are not whole percents and the live rounding shows.
      data: [-37, -12.3, 0, 25.7, 61].map((change, i) => ({ name: `Item ${i}`, change })),
      columns: [
        { key: 'name', label: 'Name' },
        { key: 'change', label: 'Change', bar: {} },
      ],
      sort: { column: 'change', direction: 'asc' },
    };
    const layout = compileTable(spec, { width: 640, height: 420 });
    const doc = parse(renderStaticSVG(spec, { width: 640 }));
    const percent = (share: number) => Math.round(share * 100) / 100;
    layout.rows.forEach((row, i) => {
      const cell = row.cells[1] as BarTableCell;
      const box = cellOf(doc, i, 'change').querySelector('.oc-table-cell-box');
      const bar = cellOf(doc, i, 'change').querySelector('.oc-table-bar-fill');
      expect(num(bar, 'width')).toBeCloseTo(percent(cell.barWidth) * num(box, 'width'), 2);
      expect(num(bar, 'x')).toBeCloseTo(
        num(box, 'x') + percent(cell.barOffset) * num(box, 'width'),
        2,
      );
      expect([num(bar, 'y') - num(box, 'y'), num(box, 'height') - num(bar, 'height')]).toEqual([
        8, 16,
      ]);
      expect(bar?.getAttribute('fill')).toBe(cell.barColor);
    });
    const cells = layout.rows.map((row) => row.cells[1] as BarTableCell);
    expect(cells[0].isNegative).toBe(true);
    expect(cells.some((cell) => cell.barOffset > 0)).toBe(true);
  });

  describe('every cell type, from the table-export fixture', () => {
    // Wide enough that every compiled width holds its content, at regular density.
    const width = 1000;
    const layout: TableLayout = compileTable(tableExportFixture, { width, height: 420 });
    const doc = parse(renderStaticSVG(tableExportFixture, { width }));
    const cellAt = (key: string, rowIndex = 0) => {
      const column = layout.columns.findIndex((c) => c.key === key);
      return layout.rows[rowIndex].cells[column];
    };

    it('fills heatmap cells with the cell computed background', () => {
      for (const i of [0, 4, 9]) {
        const box = cellOf(doc, i, 'margin').querySelector('.oc-table-cell-box');
        expect(box?.getAttribute('fill')).toBe(cellAt('margin', i).style.backgroundColor ?? 'none');
        expect(cellOf(doc, i, 'margin').querySelector('text')?.getAttribute('fill')).toBe(
          cellAt('margin', i).style.color ?? layout.theme.colors.text,
        );
      }
    });

    it('draws category chips in the cell computed tint, ink and dot color', () => {
      const style = cellAt('sector').style;
      const cell = cellOf(doc, 0, 'sector');
      expect(cell.querySelector('.oc-table-chip')?.getAttribute('fill')).toBe(
        style.backgroundColor,
      );
      expect(cell.querySelector('.oc-table-chip-dot')?.getAttribute('fill')).toBe(style.accent);
      expect(cell.querySelector('text')?.textContent).toBe(cellAt('sector').formattedValue);
    });

    it('draws a line sparkline through the sparklineData points', () => {
      const data = (cellAt('trend') as SparklineTableCell).sparklineData;
      if (!data) throw new Error('fixture trend has no sparkline data');
      const cell = cellOf(doc, 0, 'trend');
      const box = cell.querySelector('.oc-table-cell-box');
      const points = (cell.querySelector('polyline')?.getAttribute('points') ?? '')
        .split(' ')
        .map((pair) => pair.split(',').map(Number));
      const innerX = num(box, 'x') + CELL_PADDING_X.regular;
      const inner = num(box, 'width') - 2 * CELL_PADDING_X.regular;
      expect(points).toHaveLength(data.points.length);
      points.forEach(([x], i) => {
        expect(x).toBeCloseTo(innerX + data.points[i].x * inner, 2);
      });
      const ys = points.map(([, y]) => y);
      // Normalized y runs up the page, so a higher value draws nearer the top.
      expect(ys[0] > ys.at(-1)!).toBe(data.points[0].y < data.points.at(-1)!.y);
      expect(cell.querySelector('polyline')?.getAttribute('stroke')).toBe(data.color);
    });

    it.each(['column', 'bar'] as const)('draws a %s sparkline as one rect per value', (type) => {
      const spec: TableSpec = {
        ...tableExportFixture,
        columns: [
          { key: 'name', label: 'Company' },
          { key: 'trend', label: 'Trend', sparkline: { type } },
        ],
      };
      const sparkLayout = compileTable(spec, { width: 640, height: 420 });
      const data = (sparkLayout.rows[0].cells[1] as SparklineTableCell).sparklineData;
      const rects = cellOf(parse(renderStaticSVG(spec)), 0, 'trend').querySelectorAll(
        '.oc-table-sparkline-bar',
      );
      expect(rects).toHaveLength(data?.bars.length ?? -1);
      const sizes = [...rects].map((rect) => num(rect, type === 'column' ? 'height' : 'width'));
      // Proportional to the values: the largest value draws the largest rect.
      const largest = data!.bars.indexOf(Math.max(...data!.bars));
      expect(sizes.indexOf(Math.max(...sizes))).toBe(largest);
      for (const rect of rects) expect(rect.getAttribute('fill')).toBe(data?.color);
    });

    it('draws a delta chip with its arrow, value and tone color', () => {
      const tones = layout.rows.map((row) => row.cells[6] as DeltaTableCell);
      const theme = layout.theme;
      const toneColor = {
        positive: theme.colors.positive,
        negative: theme.colors.negative,
        neutral: theme.colors.neutral[600],
      };
      const glyph = { up: '▲', down: '▼', flat: '–' };
      const seen = new Set<string>();
      tones.forEach((delta, i) => {
        const cell = cellOf(doc, i, 'change');
        expect(cell.querySelector('text')?.textContent).toBe(
          `${glyph[delta.direction]}${delta.formattedValue}`,
        );
        expect(cell.querySelector('text')?.getAttribute('fill')).toBe(toneColor[delta.tone]);
        expect(cell.querySelector('.oc-table-delta-chip')?.getAttribute('fill')).toBe(
          toneColor[delta.tone],
        );
        seen.add(delta.tone);
      });
      expect(seen).toEqual(new Set(['positive', 'negative']));
    });

    it('draws an image at the cell image size and href', () => {
      const image = cellOf(doc, 0, 'logo').querySelector('image');
      const cell = cellAt('logo');
      if (cell.cellType !== 'image') throw new Error('fixture logo is not an image cell');
      expect(image?.getAttribute('href')).toBe(cell.src);
      expect([num(image, 'width'), num(image, 'height')]).toEqual([24, 24]);
    });

    it('puts a hidden placeholder the image size under every image', () => {
      const cell = cellOf(doc, 0, 'logo');
      const placeholder = cell.querySelector('.oc-table-image-placeholder');
      const box = placeholder?.querySelector('rect');
      expect(placeholder?.getAttribute('display')).toBe('none');
      expect([num(box, 'width'), num(box, 'height')]).toEqual([24, 24]);
      expect(box?.getAttribute('fill')).toBe(layout.theme.colors.neutral.surface);
      expect(box?.getAttribute('stroke')).toBe(layout.theme.colors.gridline);
    });

    it('draws a flag emoji for a two-letter country code', () => {
      expect(cellOf(doc, 0, 'country').textContent).toBe('\u{1F1FA}\u{1F1F8}');
    });

    it('grows a row to fit a line sparkline', () => {
      const plain = parse(
        renderStaticSVG({ ...tableExportFixture, columns: fixtureColumn('margin') }),
      );
      const withLine = parse(
        renderStaticSVG({ ...tableExportFixture, columns: fixtureColumn('trend') }),
      );
      expect(rowHeights(withLine)[0]).toBeGreaterThan(rowHeights(plain)[0]);
    });
  });

  it('honors options.table sort, search and page', () => {
    const spec = textTable({ search: true });
    const sorted = parse(
      renderStaticSVG(spec, { table: { sort: { column: 'name', direction: 'desc' }, page: 1 } }),
    );
    expect(columnTexts(sorted, 'name')).toEqual(
      Array.from({ length: 10 }, (_, i) => `Row ${String(14 - i).padStart(2, '0')}`),
    );
    const searched = parse(renderStaticSVG(spec, { table: { search: 'South' } }));
    expect(new Set(columnTexts(searched, 'region'))).toEqual(new Set(['South']));
  });

  it('draws in the dark theme with darkMode force', () => {
    const spec = textTable();
    const dark = compileTable(spec, { width: 640, height: 420, darkMode: true }).theme;
    const doc = parse(renderStaticSVG(spec, { darkMode: 'force' }));
    expect(doc.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(cellOf(doc, 0, 'name').querySelector('text')?.getAttribute('fill')).toBe(
      dark.colors.text,
    );
    expect(doc.querySelector('.oc-table-background')?.getAttribute('fill')).toBe(
      dark.colors.neutral.surface,
    );
    expect(dark.colors.neutral.surface).not.toBe(
      compileTable(spec, { width: 640, height: 420 }).theme.colors.neutral.surface,
    );
  });

  it('gives identical strings for identical calls', () => {
    expect(renderStaticSVG(tableExportFixture)).toBe(renderStaticSVG(tableExportFixture));
  });

  it('scopes ids and the root id with idPrefix', () => {
    const doc = parse(renderStaticSVG(tableExportFixture, { idPrefix: 'tbl' }));
    expect(doc.documentElement.id).toBe('tbl-oc-root');
    const ids = [...doc.querySelectorAll('[id]')].map((el) => el.id);
    expect(ids.length).toBeGreaterThan(1);
    for (const id of ids) expect(id.startsWith('tbl-')).toBe(true);
    const clipped = doc.querySelector('image[clip-path]')?.getAttribute('clip-path');
    expect(clipped).toMatch(/^url\(#tbl-/);
  });
});
