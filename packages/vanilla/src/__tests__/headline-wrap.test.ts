/** Headline line breaks and the space reserved for them in live and detached SVG. */
import {
  type ChartSpec,
  computeChrome,
  type GeoMapSpec,
  type MeasureTextFn,
  resolveTheme,
  type SankeySpec,
} from '@opendata-ai/openchart-core';
import { compileChart, compileGeoMap, compileSankey } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import references from '../../../../scripts/verification/inputs.json';
import { renderChromeElement } from '../renderers/chrome';
import { renderSankeySVG } from '../sankey-renderer';
import { renderStaticSVG } from '../static';

const ranking = references.find(({ id }) => id === 'comparison/bar-basic')!.spec as ChartSpec;
const map = references.find(({ id }) => id === 'maps/choropleth-basic')!.spec as GeoMapSpec;
const flow = references.find(({ id }) => id === 'flow/sankey-basic')!.spec as SankeySpec;

function parse(svg: string) {
  return new DOMParser().parseFromString(svg, 'image/svg+xml');
}

function lines(root: ParentNode, role = 'title') {
  const text = root.querySelector(`text.oc-${role}`);
  if (!text) return [];
  const spans = Array.from(text.querySelectorAll('tspan'), (span) => span.textContent);
  return spans.length ? spans : [text.textContent];
}

const measureText: MeasureTextFn = (text, size, _weight, _family, _numeric, tracking = 0) => ({
  width: text.length * (size * 0.54 + tracking),
  height: size,
});

describe.each([false, true])('headline in darkMode=%s', (darkMode) => {
  const mode = darkMode ? 'force' : 'off';
  const title = { fontFamily: 'Display', fontWeight: 700 };

  it('keeps South Dakota together in the wide map band', () => {
    const options = {
      width: 680,
      height: 460,
      theme: { chrome: { title } },
      measureText: ((text, size, weight, family, numeric, tracking = 0) => ({
        width:
          text.length *
          (size * (family === 'Display' && weight === 700 && numeric === 'normal' ? 0.51 : 0.54) +
            tracking),
        height: size,
      })) satisfies MeasureTextFn,
    };
    const { chrome } = compileGeoMap(map, { ...options, darkMode });
    expect(chrome.title?.maxWidth).toBe(635);
    expect(chrome.subtitle?.y).toBeCloseTo(85.8);
    const svg = parse(renderStaticSVG(map, { ...options, darkMode: mode }));
    expect(lines(svg)).toEqual(['Unemployment is highest in DC and lowest in', 'South Dakota']);
    expect(lines(svg, 'subtitle')).toEqual(['Unemployment rate by state (%)']);
  });

  it('keeps the year with its preposition on the phone Sankey', () => {
    const layout = compileSankey(flow, {
      width: 330,
      height: 620,
      darkMode,
      measureText,
      theme: { chrome: { title } },
    });
    expect(layout.chrome.title?.maxWidth).toBe(285);
    expect(layout.chrome.subtitle?.y).toBeCloseTo(98.45);
    expect(lines(renderSankeySVG(layout))).toEqual([
      'Rejected energy was 66% of',
      'US energy consumption',
      'in 2024',
    ]);
  });

  it('preserves the ranking band across tick sizes and a wide category', () => {
    const spec = {
      ...ranking,
      data: [{ country: 'United States of America', population: 347000000 }],
    };
    for (const axisTick of [12, 13, 14]) {
      for (const [width, maxWidth, size, subtitleY] of [
        [320, 287, 21, 68.3],
        [330, 297, 21, 68.3],
        [360, 325, 22, 71.6],
        [680, 641, 26, 52.9],
      ]) {
        const options = {
          width,
          height: 400,
          measureText,
          theme: { fonts: { sizes: { axisTick } }, chrome: { title } },
        };
        const { chrome } = compileChart(spec, { ...options, darkMode });
        expect(chrome.title?.maxWidth).toBe(maxWidth);
        expect(chrome.title?.style.fontSize).toBe(size);
        expect(chrome.subtitle?.y).toBeCloseTo(subtitleY);
        const svg = parse(renderStaticSVG(spec, { ...options, darkMode: mode }));
        expect(lines(svg)).toEqual(
          width === 680
            ? ['The ten most populous countries']
            : ['The ten most', 'populous countries'],
        );
      }
    }
  });
});

it('keeps the compact parliament title in the available rows at the cramped height boundaries', () => {
  const title = 'Republicans Hold a Narrow House Majority';
  const spec: ChartSpec = {
    mark: 'parliament',
    data: [
      { party: 'Democratic', seats: 213 },
      { party: 'Republican', seats: 222 },
    ],
    encoding: {
      theta: { field: 'seats', type: 'quantitative' },
      color: { field: 'party', type: 'nominal', scale: { range: ['#1b7fa3', '#c44e52'] } },
    },
    chrome: { title },
  };
  for (const height of [99, 100, 150, 199, 200, 420]) {
    const options = {
      width: 360,
      height,
      measureText: ((text, size, _weight, _family, _numeric, tracking = 0) => ({
        width: text.length * (size * 0.49 + tracking),
        height: size,
      })) satisfies MeasureTextFn,
    };
    const { chrome } = compileChart(spec, options);
    expect(chrome.topHeight).toBeCloseTo(height < 100 ? 0 : height < 200 ? 18.1 : 52.6);
    expect(lines(parse(renderStaticSVG(spec, options)))).toEqual(
      height < 100 ? [] : height < 200 ? [title] : ['Republicans Hold a Narrow', 'House Majority'],
    );
  }
});

it('retains the static word wrap when no font metrics are available', () => {
  const svg = renderStaticSVG(ranking, { width: 330, height: 400 });
  expect(lines(parse(svg))).toEqual(['The ten most populous', 'countries']);
});

it('adds the four reserved rows once to a growing mobile frame', () => {
  const spec: ChartSpec = {
    ...ranking,
    chromeLayout: 'grow',
    chrome: {
      title:
        'Inside Austin ISD, campus accountability ratings track student poverty with near-mechanical precision',
    },
  };
  const options = { width: 330, height: 500, measureText };
  const { chrome, dimensions, area } = compileChart(spec, options);
  expect(chrome.topHeight).toBeCloseTo(98.6);
  expect(chrome.grownHeight).toBeCloseTo(140.2);
  expect(dimensions.height).toBeCloseTo(640.2);
  expect(area.height).toBeCloseTo(406);
  expect(lines(parse(renderStaticSVG(spec, options)))).toEqual([
    'Inside Austin ISD, campus',
    'accountability ratings',
    'track student poverty with',
    'near-mechanical precision',
  ]);
});

const tracked: MeasureTextFn = (text, size, weight, family, numeric, tracking = 0) => ({
  width:
    text.length *
    ((family === 'News' && weight === 650 && numeric === 'normal' ? 9 : 12) + tracking),
  height: size,
});

function drawBand(text: string, width = 150, maxLines?: number) {
  const style = { fontFamily: 'News', fontSize: 20, fontWeight: 650, maxLines };
  const src = 'data:image/png;base64,iVBORw0KGgo=';
  const logoWidth = 320 - 2 * 20 - 5 - 6 - width;
  const theme = resolveTheme({
    logo: { src, width: logoWidth, height: 20, position: 'top-right' },
    chrome: { title: { align: 'right', letterSpacing: 1 }, subtitle: { letterSpacing: 1 } },
  });
  const chrome = computeChrome(
    { title: { text, style, offset: { dx: -2, dy: 3 } }, subtitle: { text, style } },
    theme,
    320,
    tracked,
  );
  const parent = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  for (const role of ['title', 'subtitle'] as const) {
    renderChromeElement(parent, chrome[role]!, `oc-${role}`, role, tracked);
  }
  return { chrome, parent, title: lines(parent), subtitle: lines(parent, 'subtitle') };
}

it('uses the final face and positive tracking up to the exact logo boundary', () => {
  const { chrome, parent, subtitle } = drawBand('Sales up since September');
  expect(chrome.title).toMatchObject({ x: 173, y: 23, maxWidth: 150 });
  expect(chrome.subtitle?.y).toBe(72);
  const title = parent.querySelector('.oc-title')!;
  expect(title.getAttribute('text-anchor')).toBe('end');
  expect(title.getAttribute('y')).toBe('39');
  const rows = Array.from(title.children, (span) => [
    span.textContent,
    span.getAttribute('x'),
    span.getAttribute('dy'),
  ]);
  expect(rows).toEqual([
    ['Sales up', '173', '0'],
    ['since September', '173', '23'],
  ]);
  expect(subtitle).toEqual(['Sales up since', 'September']);
});

it('keeps a pair one pixel wider than the logo band on separate lines', () => {
  const { chrome, title } = drawBand('Sales up since September', 149);
  expect(chrome.title?.maxWidth).toBe(149);
  expect(title).toEqual(['Sales up since', 'September']);
});

it('leaves both a generous line cap and an ellipsized title alone', () => {
  expect(drawBand('Sales up since September', 150, 2).title).toEqual([
    'Sales up since',
    'September',
  ]);
  expect(drawBand('Sales up since September', 150, 1).title).toEqual(['Sales up since…']);
});

it('preserves authored line breaks including an empty row', () => {
  expect(drawBand('Sales up since\n\nSeptember').title).toEqual([
    'Sales up since',
    '',
    'September',
  ]);
  expect(drawBand('Sales up since\nSeptember').title).toEqual(['Sales up since', 'September']);
});

it('leaves at least two words behind and respects existing multiword endings', () => {
  expect(drawBand('Monthly sales rose').title).toEqual(['Monthly sales', 'rose']);
  expect(drawBand('Sales up since last week').title).toEqual(['Sales up since', 'last week']);
});

it('keeps the existing reservation for a trailing space beyond the band', () => {
  const { chrome, title } = drawBand('Sales up since! ');
  expect(chrome.subtitle?.y).toBe(72);
  expect(title).toEqual(['Sales up since! ']);
});

it('preserves unusual whitespace and unbreakable text', () => {
  expect(drawBand('Sales  up since September').title).toEqual(['Sales  up since', 'September']);
  expect(drawBand('Sales up since September').title).toEqual(['Sales up', 'since September']);
  expect(drawBand('再生可能エネルギーの利用が急速に拡大').title).toEqual([
    '再生可能エネルギーの利用が急速に拡大',
  ]);
});

it('moves a complete accented word without normalizing its combining mark', () => {
  expect(drawBand('Le prix baisse déjà').title).toEqual(['Le prix', 'baisse déjà']);
});

it('keeps a trailing unit with its word without changing the subtitle height', () => {
  const band = drawBand('Sales by state (%)');
  expect(band.subtitle).toEqual(['Sales by', 'state (%)']);
  expect(band.chrome.subtitle?.y).toBe(72);
  expect(drawBand('Sales by state (%)', 150, 2).subtitle).toEqual(['Sales by state', '(%)']);
  expect(drawBand('Sales by state 100').subtitle).toEqual(['Sales by state', '100']);
});
