import type { TableSpec } from '@opendata-ai/openchart-core';
import { compileTable } from '@opendata-ai/openchart-engine';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BROKEN_LOGO_URL,
  tableExportFixture,
} from '../../../../examples/src/testing/table-export-fixture';
import { inlineImages } from '../image-inline';
import { stubCanvas2D } from '../scatter-canvas/__tests__/canvas-stub';
import { renderStaticSVG } from '../static';
import { renderStaticParts } from '../static-render';
import { exportTable } from '../table-export';
import { createTable, type TableInstance } from '../table-mount';

/** The container width the mounted tables report. */
const WIDTH = 520;

const spec: TableSpec = {
  type: 'table',
  animation: false,
  chrome: { title: 'Scores', source: 'Source: test' },
  data: Array.from({ length: 25 }, (_, i) => ({
    name: `Player ${String(i).padStart(2, '0')}`,
    score: (i * 37) % 100,
  })),
  columns: [
    { key: 'name', label: 'Name' },
    { key: 'score', label: 'Score' },
  ],
  sort: { column: 'score', direction: 'desc' },
  pagination: { pageSize: 10 },
};

const mounted: TableInstance[] = [];

function mount(tableSpec: TableSpec): { table: TableInstance; container: HTMLElement } {
  const container = document.createElement('div');
  container.getBoundingClientRect = () => ({ width: WIDTH, height: 400 }) as DOMRect;
  document.body.appendChild(container);
  const table = createTable(container, tableSpec, { autoResize: false });
  mounted.push(table);
  return { table, container };
}

afterEach(() => {
  for (const table of mounted.splice(0)) table.destroy();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

/**
 * Element names, attributes and own text in document order, with numbers
 * rounded to the static renderer's three places and the per-call id hash
 * removed, so SVG serialized from the DOM compares with the static string.
 */
function canonical(svg: string): string[] {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const round = (value: string) =>
    value
      .replace(/ocs-[a-z0-9]+/g, 'ocs')
      .replace(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi, (n) => String(Number(Number(n).toFixed(3))))
      .replace(/\s*([:;])\s*/g, '$1')
      .replace(/;$/, '');
  return [...doc.querySelectorAll('*')].map((el) => {
    const attrs = [...el.attributes]
      .filter((attr) => !attr.name.startsWith('xmlns'))
      .map((attr) => `${attr.name}=${round(attr.value)}`)
      .sort();
    const text = [...el.childNodes]
      .filter((node) => node.nodeType === 3)
      .map((node) => node.textContent)
      .join('');
    return `${el.tagName} ${attrs.join(' ')} ${text}`;
  });
}

function nameColumn(svg: string): string[] {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  return [...doc.querySelectorAll('.oc-table-body .oc-table-cell[data-column="name"]')].map(
    (cell) => cell.textContent ?? '',
  );
}

function expectedNames(sort: { column: string; direction: 'asc' | 'desc' }, page: number) {
  return compileTable(spec, { width: WIDTH, height: 420, sort, page }).rows.map(
    (row) => row.data.name,
  );
}

describe('table export', () => {
  it("export('svg') equals the static render of the current state at the container width", async () => {
    const { table } = mount(spec);
    const exported = await table.export('svg');
    const expected = renderStaticSVG(spec, {
      width: WIDTH,
      table: { sort: { column: 'score', direction: 'desc' }, search: '', page: 0 },
    });
    expect(canonical(exported)).toEqual(canonical(expected));
  });

  it('draws the reader view for current and the spec view for initial', async () => {
    const { table, container } = mount(spec);
    container.querySelector<HTMLButtonElement>('[data-sort-column="name"]')?.click();
    container.querySelector<HTMLButtonElement>('[data-page-action="next"]')?.click();
    expect(table.getState()).toMatchObject({ page: 1, sort: { column: 'name' } });
    const sort = table.getState().sort!;

    expect(nameColumn(await table.export('svg'))).toEqual(expectedNames(sort, 1));
    expect(nameColumn(await table.export('svg', { state: 'current' }))).toEqual(
      expectedNames(sort, 1),
    );
    expect(nameColumn(await table.export('svg', { state: 'initial' }))).toEqual(
      expectedNames({ column: 'score', direction: 'desc' }, 0),
    );
  });

  it('inlines working images and placeholders a link that fails, in the export', async () => {
    const fetchImage = vi.fn(async (url: string) => {
      throw new TypeError(`Failed to fetch ${url}`);
    });
    vi.stubGlobal('fetch', fetchImage);
    const { table } = mount(tableExportFixture);
    const doc = new DOMParser().parseFromString(await table.export('svg'), 'image/svg+xml');
    const hrefs = [...doc.querySelectorAll('image')].map((image) => image.getAttribute('href'));
    expect(hrefs).toHaveLength(9);
    for (const href of hrefs) expect(href?.startsWith('data:')).toBe(true);
    const shown = [...doc.querySelectorAll('.oc-table-image-placeholder')].filter(
      (placeholder) => placeholder.getAttribute('display') !== 'none',
    );
    expect(shown).toHaveLength(1);
  });

  it('passes fonts to mounted table exports before rasterizing', async () => {
    const container = document.createElement('div');
    container.getBoundingClientRect = () => ({ width: WIDTH, height: 400 }) as DOMRect;
    document.body.appendChild(container);
    const table = createTable(container, spec, {
      autoResize: false,
      theme: { fonts: { family: 'Brand' } },
    });
    mounted.push(table);
    const options = { fonts: [{ family: 'Brand', data: new Uint8Array([1, 2, 3]) }] };
    expect(await table.export('svg', options)).toContain('data:font/woff2;base64,AQID');
    const warn = vi.fn();
    await expect(table.export('png', { onFontWarning: warn })).rejects.toThrow(/rasterizing/);
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ family: 'Brand', reason: 'no-source' }),
    );
  });

  it('embeds supplied fonts in the SVG sent to the PNG rasterizer', async () => {
    const container = document.createElement('div');
    container.getBoundingClientRect = () => ({ width: WIDTH, height: 400 }) as DOMRect;
    document.body.appendChild(container);
    const table = createTable(container, spec, {
      autoResize: false,
      theme: { fonts: { family: 'Brand' } },
    });
    mounted.push(table);
    const canvas = stubCanvas2D();
    let serialized: Blob | undefined;
    const createURL = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      serialized = blob;
      throw new Error('stop after SVG preparation');
    });
    try {
      await expect(
        table.export('png', { fonts: [{ family: 'Brand', data: new Uint8Array([1, 2, 3]) }] }),
      ).rejects.toThrow(/rasterizing/);
      expect(await serialized?.text()).toContain('data:font/woff2;base64,AQID');
    } finally {
      createURL.mockRestore();
      canvas.restore();
    }
  });

  it('ignores an export theme in the PNG, which would restyle the table as a chart', async () => {
    const { table } = mount(spec);
    const { theme } = compileTable(spec, { width: WIDTH, height: 400, darkMode: true });
    const canvas = stubCanvas2D();
    const rasterized: Blob[] = [];
    const createURL = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      rasterized.push(blob as Blob);
      throw new Error('stop after SVG preparation');
    });
    try {
      for (const options of [{}, { theme }])
        await expect(table.export('png', options)).rejects.toThrow(/rasterizing/);
      const [plain, themed] = await Promise.all(rasterized.map((blob) => blob.text()));
      expect(canonical(themed)).toEqual(canonical(plain));
    } finally {
      createURL.mockRestore();
      canvas.restore();
    }
  });

  it("leaves export('csv') unchanged", () => {
    const { table } = mount(spec);
    const csv = table.export('csv');
    expect(csv.split('\n')[0]).toBe('Name,Score');
    expect(csv.split('\n')).toHaveLength(26);
  });

  it('rejects with an Error when the table has not drawn', async () => {
    await expect(
      exportTable({ spec, width: WIDTH, state: null, options: {} }, 'svg'),
    ).rejects.toThrow(/has not drawn/);
  });

  it('rejects with an Error naming the step when rasterizing fails', async () => {
    const { table } = mount(spec);
    // happy-dom has no 2D canvas, so the raster step fails here.
    await expect(table.export('png')).rejects.toThrow(/Table PNG export failed/);
  });
});

describe('inlineImages', () => {
  const remote = 'https://img.example.test/logo.png';
  const logoSpec: TableSpec = {
    type: 'table',
    animation: false,
    data: [
      { name: 'Works', logo: remote },
      { name: 'Broken', logo: BROKEN_LOGO_URL },
      { name: 'Again', logo: remote },
    ],
    columns: [
      { key: 'name', label: 'Name' },
      { key: 'logo', label: 'Logo', image: { width: 24, height: 24 } },
    ],
  };

  function render() {
    return renderStaticParts(
      logoSpec,
      { width: 400 },
      {
        svg: (tag) => document.createElementNS('http://www.w3.org/2000/svg', tag),
        html: (tag) => document.createElement(tag),
        text: (data) => document.createTextNode(data),
      },
    ).svg;
  }

  it('replaces each remote href with a data URI and placeholders a rejected fetch', async () => {
    const svg = render();
    const fetchImage = vi.fn(async (url: string) => {
      if (url === BROKEN_LOGO_URL) throw new Error('refused');
      return new Blob(['png-bytes'], { type: 'image/png' });
    });
    await expect(inlineImages(svg, fetchImage)).resolves.toBeUndefined();

    const images = [...svg.querySelectorAll('image')];
    expect(images.map((image) => image.getAttribute('href'))).toEqual([
      `data:image/png;base64,${btoa('png-bytes')}`,
      `data:image/png;base64,${btoa('png-bytes')}`,
    ]);
    // One fetch per distinct link.
    expect(fetchImage.mock.calls.map(([url]) => url).sort()).toEqual([remote, BROKEN_LOGO_URL]);
    const placeholders = [...svg.querySelectorAll('.oc-table-image-placeholder')];
    expect(placeholders.map((p) => p.getAttribute('display'))).toEqual(['none', null, 'none']);
    // The alt text is the link itself here, so the placeholder holds no text.
    expect(placeholders[1].textContent).toBe('');
  });

  it.each([
    ['an HTML soft 404', () => new Blob(['<html>'], { type: 'text/html' })],
    ['a blob with no type', () => new Blob(['bytes'])],
    [
      'a blob that cannot be read',
      () => {
        const blob = new Blob(['bytes'], { type: 'image/png' });
        blob.arrayBuffer = () => Promise.reject(new Error('read failed'));
        return blob;
      },
    ],
  ])('shows the placeholder for %s and still resolves', async (_, makeBlob) => {
    const svg = render();
    const fetchImage = async (url: string) => {
      if (url === remote) return makeBlob();
      return new Blob(['png-bytes'], { type: 'image/png' });
    };
    await expect(inlineImages(svg, fetchImage)).resolves.toBeUndefined();
    const placeholders = [...svg.querySelectorAll('.oc-table-image-placeholder')];
    expect(placeholders.map((p) => p.getAttribute('display'))).toEqual([null, 'none', null]);
    expect([...svg.querySelectorAll('image')].map((image) => image.getAttribute('href'))).toEqual([
      `data:image/png;base64,${btoa('png-bytes')}`,
    ]);
  });
});
