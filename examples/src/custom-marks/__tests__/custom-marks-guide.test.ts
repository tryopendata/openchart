/** docs/custom-marks.md prints these modules and states these limits. Keep both true. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type ChartRendererKey,
  compileChart,
  compileTable,
  registerChartRenderer,
  validateSpec,
} from '@opendata-ai/openchart-engine';
import { afterEach, describe, expect, it } from 'vitest';
import { clinicWaitsTable, drawClinicWaits } from '../clinic-waits';
import { renderClinicWaits } from '../clinic-waits-static';

const root = join(import.meta.dirname, '../../../..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const guide = read('docs/custom-marks.md');

describe('the custom marks guide', () => {
  it('prints every recipe module exactly as tested', () => {
    const fences = [...guide.matchAll(/^```ts\n([\s\S]*?)^```$/gm)].map((match) => match[1]);
    const modules = ['expand', 'boxplot', 'host', 'clinic-waits', 'clinic-waits-static'];
    expect(fences).toEqual(modules.map((name) => read(`examples/src/custom-marks/${name}.ts`)));
  });

  it('is linked from the pages where an author looks for custom marks', () => {
    const pages: [string, string][] = [
      ['README.md', 'docs/custom-marks.md'],
      ['llms.txt', './docs/custom-marks.md'],
      ['docs/chart-types.md', 'custom-marks.md'],
      ['docs/reference/marks.md', '../custom-marks.md'],
      ['docs/reference/layer-spec.md', '../custom-marks.md'],
      ['packages/engine/README.md', '../../docs/custom-marks.md'],
    ];
    expect(pages.filter(([page, link]) => !read(page).includes(`](${link})`))).toEqual([]);
  });
});

describe('the clinic waits example', () => {
  const container = document.createElement('div');
  container.getBoundingClientRect = () => new DOMRect(0, 0, 640, 400);

  it('draws a box per clinic live and on the server', () => {
    const host = drawClinicWaits(container);
    const live = [...container.querySelectorAll('.oc-mark-rect')].map((box) =>
      box.getAttribute('aria-label'),
    );
    host.destroy();
    expect(live).toEqual([
      'Harbor: median 25, middle half 20 to 32, whiskers 12 to 34, 8 values',
      'Hillside: median 38, middle half 31 to 44, whiskers 20 to 52, 7 values',
      'Riverside: median 17, middle half 15 to 21, whiskers 9 to 25, 7 values',
    ]);
    const svg = new DOMParser().parseFromString(renderClinicWaits(), 'image/svg+xml');
    const titles = [...svg.querySelectorAll('.oc-mark-rect title')].map((t) => t.textContent);
    expect(titles).toEqual(live);
  });

  it('tabulates all five statistics, the count and the outliers', () => {
    const table = compileTable(clinicWaitsTable(), { width: 640, height: 300 });
    expect(table.rows.map((row) => row.cells.map((cell) => cell.value))).toEqual([
      ['Harbor', 12, 20.25, 25, 31.75, 34, 8, '72'],
      ['Hillside', 20, 30.5, 38, 44, 52, 7, 'None'],
      ['Riverside', 9, 14.5, 17, 20.5, 25, 7, 'None'],
    ]);
  });
});

describe('the limits the guide states', () => {
  const size = { width: 400, height: 300 };
  const data = [{ g: 'a', v: 1, low: 0, high: 1 }];
  const v = { field: 'v', type: 'quantitative' } as const;
  const dots = {
    mark: 'tick',
    data,
    encoding: { x: v, y: { field: 'g', type: 'nominal' } },
  } as const;
  let dispose = () => {};
  afterEach(() => dispose());

  it('layers cannot mix a category axis with a measured one, as a violin needs', () => {
    const low = { field: 'low', type: 'quantitative' };
    const curve = { mark: 'area', data, encoding: { x: v, y: low, y2: { ...low, field: 'high' } } };
    expect(validateSpec({ layer: [dots, curve] }).errors).toMatchObject([
      { path: '/layer/1/encoding/y/type', message: 'Layers require matching y-field types.' },
    ]);
  });

  it('a renderer override cannot name a new mark', () => {
    expect(() => registerChartRenderer('newsroom/boxplot' as ChartRendererKey, () => [])).toThrow(
      'Unknown chart renderer key "newsroom/boxplot".',
    );
  });

  it('a renderer override reaches every chart in the module until disposed', () => {
    const lengths = () => compileChart(dots, size).marks.length;
    expect(lengths()).toBe(1);
    dispose = registerChartRenderer('tick', () => []);
    expect(lengths()).toBe(0);
    dispose();
    expect(lengths()).toBe(1);
  });
});
