/**
 * Legend labels that cannot fit their room: a name wider than the right
 * column or a whole row is measured at the room it has (the renderer shortens
 * the drawn text), the brand reserve gives way to a bottom entry that could not
 * sit beside it, a single kept name shortens to share a maxRows: 1 row with the
 * chip, and a top legend is measured from where the final plot starts.
 */

import type {
  CategoricalLegendLayout,
  LayoutStrategy,
  LegendConfig,
} from '@opendata-ai/openchart-core';
import { estimateTextWidth, resolveTheme } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { checkLayoutInvariants } from '../../__tests__/helpers/invariants';
import { compileChart } from '../../compile';
import { normalizeSpec } from '../../compiler/normalize';
import type { NormalizedChartSpec } from '../../compiler/types';
import { computeLegend } from '../compute';

const strategy: LayoutStrategy = {
  labelMode: 'none',
  legendPosition: 'top',
  annotationPosition: 'tooltip-only',
  axisLabelDensity: 'minimal',
  chromeMode: 'full',
  legendMaxHeight: -1,
};

/** Default 12px legend label width. */
const w = (label: string) => estimateTextWidth(label, 12, 400);

const LONG = [
  'Información demográfica',
  'Renseignements généraux',
  'Données économiques',
  'Sales Q1',
  'United Kingdom Economic Growth Summary',
  'Federal Republic of Germany Statistics',
];

function legendFor(names: string[], legend: LegendConfig, width: number, watermark = true) {
  const spec = normalizeSpec({
    mark: 'line',
    data: names.map((country) => ({ date: '2020', value: 10, country })),
    encoding: {
      x: { field: 'date', type: 'temporal' },
      y: { field: 'value', type: 'quantitative' },
      color: { field: 'country', type: 'nominal' },
    },
    legend: { show: true, ...legend },
  }) as NormalizedChartSpec;
  return computeLegend(
    spec,
    strategy,
    resolveTheme(),
    { x: 40, y: 30, width, height: 600 },
    watermark,
  ) as CategoricalLegendLayout;
}

/** Label, row and box width of every entry. */
const entries = (legend: CategoricalLegendLayout) =>
  legend.entries.map((entry, i) => [
    entry.label,
    legend.entryPositions?.[i]?.row,
    legend.entryPositions?.[i]?.width,
  ]);

describe('right legend column', () => {
  it.each([
    'right',
    'bottom-right',
  ] as const)('measures names wider than the 120px %s column at the column', (position) => {
    const legend = legendFor(LONG, { position }, 800);
    // 120 less the 12px swatch, 6px gap and 4px trailing gap leaves 98px of text.
    expect(legend.bounds.width).toBe(120);
    expect(entries(legend)).toEqual(
      LONG.map((label, i) => [label, i, 22 + Math.min(w(label), 98)]),
    );
    expect(LONG.filter((label) => w(label) > 98)).toHaveLength(5);
    for (const position of legend.entryPositions ?? []) {
      expect(position.x + position.width).toBeLessThanOrEqual(legend.bounds.x + 120);
    }
  });

  it('keeps a narrow column at its own width when every name fits', () => {
    const names = ['Coal', 'Natural Gas', 'Hydro'];
    const legend = legendFor(names, { position: 'right' }, 800);
    expect(legend.bounds.width).toBe(18 + w('Natural Gas') + 16);
    expect(entries(legend)).toEqual(names.map((label, i) => [label, i, 22 + w(label)]));
  });
});

describe('horizontal rows', () => {
  it('measures a name wider than the row at the row and starts the next name below it', () => {
    // 200px is compact: 2px padding each side and 10px gaps leave a 196px row.
    const legend = legendFor([LONG[4], 'Coal'], { position: 'top' }, 200);
    expect(w(LONG[4])).toBeGreaterThan(178);
    expect(entries(legend)).toEqual([
      [LONG[4], 0, 196],
      ['Coal', 1, 18 + w('Coal') + 10],
    ]);
    expect(legend.bounds.width).toBe(196);
  });

  it('keeps names that fit at their measured width', () => {
    const legend = legendFor(['Coal', 'Gas'], { position: 'top' }, 300);
    expect(entries(legend)).toEqual([
      ['Coal', 0, 18 + w('Coal') + 10],
      ['Gas', 0, 18 + w('Gas') + 10],
    ]);
  });
});

describe('bottom legend beside the brand', () => {
  const names = ['Coal', 'Natural Gas', 'Hydro', 'Wind', 'Solar', 'Nuclear', 'Geothermal', 'Oil'];

  it('keeps the 130px brand reserve while every entry fits beside it', () => {
    // 500 less 8px padding each side and the brand's 130px leaves 354px.
    const legend = legendFor(names, { position: 'bottom' }, 500);
    expect(legend.bounds.width).toBe(354);
    const rowEnds = (legend.entryPositions ?? []).map((p) => p.x - legend.bounds.x + p.width);
    expect(Math.max(...rowEnds)).toBeLessThanOrEqual(354 + 16);
  });

  it('gives the reserve back when an entry cannot fit beside the brand', () => {
    const wide = 'Organization for Economic Cooperation and Development average';
    // The entry needs more than 354px, and fits the 484px the padding leaves.
    expect(18 + w(wide)).toBeGreaterThan(354);
    const legend = legendFor([wide, ...names], { position: 'bottom' }, 500);
    expect(legend.bounds.width).toBe(484);
    expect(entries(legend)[0]).toEqual([wide, 0, 18 + w(wide) + 16]);
  });

  it('reserves nothing for the brand without a watermark', () => {
    expect(legendFor(names, { position: 'bottom' }, 500, false).bounds.width).toBe(484);
  });
});

describe('maxRows: 1 with a long first name', () => {
  const names = [
    'Organization for Economic Cooperation and Development average',
    'Germany',
    'France',
    'Italy',
    'Spain',
    'Japan',
  ];

  it('shortens the first name to share the row with the chip', () => {
    const legend = legendFor(names, { position: 'top', maxRows: 1 }, 330);
    // A compact 326px row holds the chip and its 28px entry chrome, the first
    // swatch, gaps and whatever is left of the name.
    const room = Math.floor(326 - 2 * 28 - w('+5 more'));
    expect(room).toBeLessThan(w(names[0]));
    expect(entries(legend)).toEqual([
      [names[0], 0, 18 + room + 10],
      ['+5 more', 0, 18 + w('+5 more') + 10],
    ]);
    expect(legend.bounds.height).toBe(16 + 4);
  });

  it('gives the chip its own row when the name would keep fewer than four ems', () => {
    const legend = legendFor(names, { position: 'top', maxRows: 1 }, 150);
    expect(146 - 2 * 28 - w('+5 more')).toBeLessThan(48);
    expect(entries(legend)).toEqual([
      [names[0], 0, 146],
      ['+5 more', 1, 18 + w('+5 more') + 10],
    ]);
  });
});

describe('top legend after the plot moves right', () => {
  // FUZZ_SEED=4 case 158: rotated x labels widen the left gutter after the
  // legend was first measured, so the legend kept its wider width and ran past
  // the 400px frame.
  const CATEGORIES = [
    'United Kingdom Economic Growth Summary',
    '日本語テスト',
    'Operating Exp',
    'Gross Margin',
    'Net Profit',
    'E',
    'Organization for Economic Cooperation Data',
    'H',
  ];
  const VALUES = [
    [44.043794211000204, 32.50016525993124],
    [94.52417711168528, 33.703799223992974],
    [71.38641890184954, 45.01214687526226],
    [59.5296938046813, 89.14321035007015],
    [85.44650250300765, 105.37620104150847],
    [96.0663690189831, 61.771295060869306],
    [32.915998969227076, 58.6468301913701],
    [71.85518160415813, 95.93779754498973],
  ];
  const SERIES = ['Commonwealth of Australia Annual Report', 'Données économiques'];

  it('measures the legend from the final plot edge and keeps it inside the frame', () => {
    const layout = compileChart(
      {
        mark: 'bar',
        data: CATEGORIES.flatMap((name, i) =>
          SERIES.map((series, k) => ({ name, value: VALUES[i][k], series })),
        ),
        encoding: {
          x: { field: 'name', type: 'nominal' },
          y: { field: 'value', type: 'quantitative' },
          color: { field: 'series', type: 'nominal' },
        },
        chrome: { title: '中文标题', subtitle: '年度摘要数据' },
        legend: { position: 'top' },
      },
      { width: 400, height: 400 },
    );
    const legend = layout.legend as CategoricalLegendLayout;
    expect(legend.entries.map((entry) => entry.label)).toEqual(SERIES);
    expect(legend.bounds.x).toBe(layout.area.x);
    expect(legend.bounds.x + legend.bounds.width).toBeLessThanOrEqual(400);
    expect(checkLayoutInvariants(layout, { svgWidth: 400, svgHeight: 400 })).toEqual([]);
  });
});
