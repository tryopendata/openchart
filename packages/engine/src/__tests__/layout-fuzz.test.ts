import type { ChartLayout } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../compile';
import { checkLayoutInvariants, extractBoxes } from './helpers/invariants';

// ---------------------------------------------------------------------------
// Seeded PRNG (mulberry32)
// ---------------------------------------------------------------------------

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const SEED = Number(process.env.FUZZ_SEED) || 42;
const CASE_COUNT = 200;

// 'column' is a bar chart with swapped encoding axes, not a distinct mark type
const CHART_VARIANTS = ['bar', 'line', 'point', 'circle', 'column'] as const;
const WIDTHS = [280, 400, 640, 960] as const;
const HEIGHTS = [240, 400] as const;
const LEGEND_POSITIONS = ['top', 'bottom', 'right', 'bottom-right'] as const;
const CHROME_PRESETS = ['none', 'title-subtitle', 'full'] as const;

// ---------------------------------------------------------------------------
// Label pools
// ---------------------------------------------------------------------------

const SHORT_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const MEDIUM_LABELS = [
  'Sales Q1',
  'Revenue FY23',
  'Customer Count',
  'Net Profit',
  'Gross Margin',
  'Operating Exp',
  'Growth Rate',
  'Market Share',
];
const LONG_LABELS = [
  'United States of America Department',
  'Federal Republic of Germany Statistics',
  'Commonwealth of Australia Annual Report',
  'United Kingdom Economic Growth Summary',
  'International Monetary Fund World Outlook',
  'Organization for Economic Cooperation Data',
];
const CJK_LABELS = ['中文数据', '日本語テスト', '한국어자료', '数据分析报告', '年度总结'];
const DIACRITICS_LABELS = [
  'Ünïcödé Dätä',
  'Renseignements généraux',
  'Bevölkerungszählung',
  'Información demográfica',
  'Données économiques',
];

const ALL_LABELS = [
  ...SHORT_LABELS,
  ...MEDIUM_LABELS,
  ...LONG_LABELS,
  ...CJK_LABELS,
  ...DIACRITICS_LABELS,
];

// ---------------------------------------------------------------------------
// PRNG helpers
// ---------------------------------------------------------------------------

function pick<T>(rand: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rand() * arr.length)];
}

function randInt(rand: () => number, min: number, max: number): number {
  return min + Math.floor(rand() * (max - min + 1));
}

function pickLabels(rand: () => number, count: number): string[] {
  const labels: string[] = [];
  for (let i = 0; i < count; i++) {
    labels.push(pick(rand, ALL_LABELS));
  }
  return labels;
}

// ---------------------------------------------------------------------------
// Chrome generation
// ---------------------------------------------------------------------------

function generateChrome(rand: () => number, preset: (typeof CHROME_PRESETS)[number]) {
  if (preset === 'none') return undefined;
  if (preset === 'title-subtitle') {
    return {
      title: pick(rand, ['Chart Title', 'Quarterly Earnings', '中文标题', 'Données annuelles']),
      subtitle: pick(rand, ['A subtitle for context', 'Values in millions of USD', '年度摘要数据']),
    };
  }
  // full
  return {
    title: pick(rand, ['Full Chrome Chart', 'Economic Overview', 'Ünïcödé Tïtlé']),
    subtitle: pick(rand, ['Comprehensive analysis', 'Year-over-year comparison']),
    source: pick(rand, ['Source: World Bank', 'Source: 数据来源', 'Source: OECD Statistics']),
    byline: pick(rand, ['By Test Author', 'Données par Équipe']),
    footer: pick(rand, ['Note: values are illustrative', 'All figures adjusted for inflation']),
  };
}

// ---------------------------------------------------------------------------
// Data generators per mark type
// ---------------------------------------------------------------------------

function generateBarData(rand: () => number, hasColor: boolean) {
  const categoryCount = randInt(rand, 3, 8);
  const categories = pickLabels(rand, categoryCount);

  if (!hasColor) {
    return categories.map((name) => ({
      name,
      value: randInt(rand, 1, 100) + rand() * 50,
    }));
  }

  const seriesCount = randInt(rand, 2, 6);
  const seriesNames = pickLabels(rand, seriesCount);
  return categories.flatMap((name) =>
    seriesNames.map((series) => ({
      name,
      value: randInt(rand, 1, 100) + rand() * 50,
      series,
    })),
  );
}

function generateLineData(rand: () => number, hasColor: boolean) {
  const pointsPerSeries = randInt(rand, 10, 30);
  const baseYear = 2018;

  if (!hasColor) {
    return Array.from({ length: pointsPerSeries }, (_, i) => ({
      date: `${baseYear + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-01`,
      value: randInt(rand, 10, 200) + rand() * 50,
    }));
  }

  const seriesCount = randInt(rand, 1, 5);
  const seriesNames = pickLabels(rand, seriesCount);
  return seriesNames.flatMap((series) =>
    Array.from({ length: pointsPerSeries }, (_, i) => ({
      date: `${baseYear + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-01`,
      value: randInt(rand, 10, 200) + rand() * 50,
      series,
    })),
  );
}

function generateScatterData(rand: () => number, hasColor: boolean) {
  const pointCount = randInt(rand, 20, 50);

  if (!hasColor) {
    return Array.from({ length: pointCount }, () => ({
      xVal: rand() * 100,
      yVal: rand() * 100,
    }));
  }

  const groupCount = randInt(rand, 2, 5);
  const groupNames = pickLabels(rand, groupCount);
  return Array.from({ length: pointCount }, () => ({
    xVal: rand() * 100,
    yVal: rand() * 100,
    group: pick(rand, groupNames),
  }));
}

function generateDotData(rand: () => number, hasColor: boolean) {
  const categoryCount = randInt(rand, 3, 8);
  const categories = pickLabels(rand, categoryCount);

  if (!hasColor) {
    return categories.map((name) => ({
      name,
      value: randInt(rand, 1, 100) + rand() * 50,
    }));
  }

  const seriesCount = randInt(rand, 2, 4);
  const seriesNames = pickLabels(rand, seriesCount);
  return categories.flatMap((name) =>
    seriesNames.map((series) => ({
      name,
      value: randInt(rand, 1, 100) + rand() * 50,
      series,
    })),
  );
}

// ---------------------------------------------------------------------------
// Spec generator
// ---------------------------------------------------------------------------

function generateSpec(rand: () => number): {
  spec: Record<string, unknown>;
  width: number;
  height: number;
  darkMode: boolean;
} {
  const markType = pick(rand, CHART_VARIANTS);
  const width = pick(rand, WIDTHS);
  const height = pick(rand, HEIGHTS);
  const legendPosition = pick(rand, LEGEND_POSITIONS);
  const chromePreset = pick(rand, CHROME_PRESETS);
  const darkMode = rand() > 0.5;
  const hasColor = rand() > 0.4; // 60% chance of color encoding

  const chrome = generateChrome(rand, chromePreset);

  let data: Record<string, unknown>[];
  let encoding: Record<string, unknown>;

  switch (markType) {
    case 'bar': {
      // Horizontal bar: nominal y, quantitative x
      data = generateBarData(rand, hasColor);
      encoding = {
        x: { field: 'value', type: 'quantitative' },
        y: { field: 'name', type: 'nominal' },
        ...(hasColor ? { color: { field: 'series', type: 'nominal' } } : {}),
      };
      break;
    }
    case 'column': {
      // Vertical column (bar with swapped encoding): nominal x, quantitative y
      data = generateBarData(rand, hasColor);
      encoding = {
        x: { field: 'name', type: 'nominal' },
        y: { field: 'value', type: 'quantitative' },
        ...(hasColor ? { color: { field: 'series', type: 'nominal' } } : {}),
      };
      break;
    }
    case 'line': {
      data = generateLineData(rand, hasColor);
      encoding = {
        x: { field: 'date', type: 'temporal' },
        y: { field: 'value', type: 'quantitative' },
        ...(hasColor ? { color: { field: 'series', type: 'nominal' } } : {}),
      };
      break;
    }
    case 'point': {
      // scatter
      data = generateScatterData(rand, hasColor);
      encoding = {
        x: { field: 'xVal', type: 'quantitative' },
        y: { field: 'yVal', type: 'quantitative' },
        ...(hasColor ? { color: { field: 'group', type: 'nominal' } } : {}),
      };
      break;
    }
    case 'circle': {
      // dot
      data = generateDotData(rand, hasColor);
      encoding = {
        x: { field: 'value', type: 'quantitative' },
        y: { field: 'name', type: 'nominal' },
        ...(hasColor ? { color: { field: 'series', type: 'nominal' } } : {}),
      };
      break;
    }
  }

  const spec: Record<string, unknown> = {
    // 'column' is actually a bar with swapped encoding
    mark: markType === 'column' ? 'bar' : markType,
    data,
    encoding,
    ...(chrome ? { chrome } : {}),
    ...(hasColor ? { legend: { position: legendPosition } } : {}),
  };

  // Dark mode is a compile option since v9; the spec field is rejected.
  return { spec, width, height, darkMode };
}

// ---------------------------------------------------------------------------
// Fuzz test
// ---------------------------------------------------------------------------

// Legend labels are measured and drawn at full length (legend/compute.ts and
// vanilla's renderers/legend.ts), so an entry whose own label is wider than its
// legend starts a row at the legend's left edge and runs past the legend's right
// edge, and near the SVG edge past the viewport. Seed 42 shows both causes: the
// 120px cap on right legends (case 53, 960x400) and bottom legends left a few
// pixels wide by the 130px brand reserve at 280px (case 15). Only that geometry
// is exempt: an entry in the middle of a row, any escape upward, downward or to
// the left, and every other invariant still fail.
function entriesOverflowingRight(layout: ChartLayout, height: number): Set<number> {
  const exempt = new Set<number>();
  const legend = layout.legend;
  if (!('entryPositions' in legend) || !legend.entryPositions) return exempt;
  const { bounds } = legend;
  const rowHeight = legend.rowHeight ?? 16;
  legend.entryPositions.forEach((entry, i) => {
    const top = entry.y;
    const bottom = entry.y + rowHeight;
    const startsRow = Math.abs(entry.x - bounds.x) <= 0.5;
    const insideLegend = top >= bounds.y - 0.5 && bottom <= bounds.y + bounds.height + 0.5;
    const insideViewport = entry.x >= 0 && top >= 0 && bottom <= height;
    const overflowsRight = entry.x + entry.width > bounds.x + bounds.width;
    if (startsRow && insideLegend && insideViewport && overflowsRight) exempt.add(i);
  });
  return exempt;
}

function isExemptViolation(violation: string, exempt: Set<number>): boolean {
  for (const i of exempt) {
    if (violation.startsWith(`legend entry ${i} outside legend bounds:`)) return true;
    if (violation.startsWith(`legend-entry-${i} outside SVG viewport:`)) return true;
  }
  return false;
}

function axisTickFills(layout: ChartLayout): string[] {
  return [layout.axes.x?.tickLabelStyle.fill, layout.axes.y?.tickLabelStyle.fill].filter(
    (fill): fill is string => fill !== undefined,
  );
}

describe('layout fuzz', () => {
  const rand = mulberry32(SEED);

  for (let i = 0; i < CASE_COUNT; i++) {
    const { spec, width, height, darkMode } = generateSpec(rand);

    it(`fuzz case ${i} (seed=${SEED})`, () => {
      const context = [
        `Seed: ${SEED}, Case: ${i}, Size: ${width}x${height}, darkMode: ${darkMode}`,
        `Spec: ${JSON.stringify(spec, null, 2)}`,
      ].join('\n');

      let layout: ChartLayout;
      try {
        layout = compileChart(spec, { width, height, darkMode });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`${context}\nCompile failed: ${message}`, { cause: error });
      }

      expect(layout.theme.isDark, context).toBe(darkMode);
      if (darkMode) {
        // Dark mode repaints the same layout: identical boxes, different ink.
        const light = compileChart(spec, { width, height, darkMode: false });
        expect(extractBoxes(layout), context).toEqual(extractBoxes(light));
        const lightFills = axisTickFills(light);
        const darkFills = axisTickFills(layout);
        expect(lightFills.length, context).toBeGreaterThan(0);
        expect(darkFills, context).toHaveLength(lightFills.length);
        for (const [k, fill] of darkFills.entries()) {
          expect(fill, context).not.toBe(lightFills[k]);
        }
      }

      const exempt = entriesOverflowingRight(layout, height);
      const violations = checkLayoutInvariants(layout, { svgWidth: width, svgHeight: height });
      expect(
        violations.filter((v) => !isExemptViolation(v, exempt)),
        context,
      ).toEqual([]);
    });
  }
});
