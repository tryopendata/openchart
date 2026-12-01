import type { ChartSpec, MeasureTextFn, ResolvedChromeElement } from '@opendata-ai/openchart-core';
import { broadsheet } from '@opendata-ai/openchart-core';
import { compileChart } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { renderChrome, renderChromeElement } from '../renderers/chrome';
import { renderStaticSVG } from '../static';

const SVG_NS = 'http://www.w3.org/2000/svg';

// Deterministic monospace-style measure so wrapping is independent of the
// happy-dom font heuristic: every character is 10px wide at any size.
const measureText: MeasureTextFn = (text: string) => ({ width: text.length * 10 });

function makeElement(overrides: Partial<ResolvedChromeElement>): ResolvedChromeElement {
  return {
    text: '',
    x: 0,
    y: 0,
    maxWidth: 100,
    style: {
      fontFamily: 'sans-serif',
      fontSize: 16,
      fontWeight: 700,
      fill: '#000',
      lineHeight: 1.3,
      textAnchor: 'start',
    },
    ...overrides,
  };
}

describe('renderChromeElement maxLines truncation', () => {
  it('caps a long title to maxLines tspans and ellipsizes the last line', () => {
    const parent = document.createElementNS(SVG_NS, 'g');
    const element = makeElement({
      text: 'Global Economic Recovery Trends Show Surprising Resilience Across Major Markets',
      maxWidth: 100, // ~10 chars per line at 10px/char
      maxLines: 2,
    });

    renderChromeElement(parent, element, 'oc-title', 'title', measureText);

    const text = parent.querySelector('text');
    expect(text).not.toBeNull();
    const tspans = text!.querySelectorAll('tspan');
    expect(tspans.length).toBe(2);
    expect(tspans[1].textContent?.endsWith('…')).toBe(true);
    // The last line carries exactly one ellipsis, not a doubled '……' from the
    // truncation helper appending to an already-ellipsized string.
    expect(tspans[1].textContent?.endsWith('……')).toBe(false);
  });

  it('does not truncate when the wrapped output is within maxLines', () => {
    const parent = document.createElementNS(SVG_NS, 'g');
    const element = makeElement({
      text: 'Short title',
      maxWidth: 1000, // fits on one line
      maxLines: 2,
    });

    renderChromeElement(parent, element, 'oc-title', 'title', measureText);

    const text = parent.querySelector('text');
    expect(text!.textContent).toBe('Short title');
    expect(text!.querySelectorAll('tspan').length).toBe(0);
    expect(text!.textContent?.endsWith('…')).toBe(false);
  });
});

describe('editorial rule', () => {
  const spec: ChartSpec = {
    mark: 'bar',
    data: [
      { x: 'A', y: 3 },
      { x: 'B', y: 5 },
    ],
    encoding: {
      x: { field: 'x', type: 'nominal' },
      y: { field: 'y', type: 'quantitative' },
    },
    chrome: { eyebrow: 'Kicker', title: 'A Headline', subtitle: 'A subtitle' },
  };

  it('draws an oc-chrome-rule rect in the theme rule color', () => {
    const svg = renderStaticSVG({ ...spec, theme: broadsheet }, { width: 640, height: 420 });
    expect(svg).toContain('class="oc-chrome-rule"');
    expect(svg).toContain('fill="#e3120b"');
    expect(svg).toContain('height="3"');
  });

  it('draws nothing when the theme has no rule', () => {
    const svg = renderStaticSVG(spec, { width: 640, height: 420 });
    expect(svg).not.toContain('oc-chrome-rule');
  });
});

it('uses the engine note lines for rendering, footer spacing, and static export', () => {
  const spec: ChartSpec = {
    mark: 'line',
    data: [
      { x: 0, y: 1 },
      { x: 1, y: 2 },
    ],
    encoding: { x: { field: 'x', type: 'ordinal' }, y: { field: 'y', type: 'quantitative' } },
    chrome: { source: 'Source' },
    annotations: [0, 1].map((x) => ({
      type: 'text',
      id: `note-${x}`,
      x,
      y: x + 1,
      text: 'A very long callout heading that must become a note',
      subtitle: 'A subtitle that should wrap without overlapping the next note or the source row.',
    })),
  };
  const layout = compileChart(spec, { width: 292, height: 500 });
  const parent = document.createElementNS(SVG_NS, 'g');
  renderChrome(parent, layout);
  const notes = [...parent.querySelectorAll('.oc-footnotes')];
  expect(notes.length).toBeGreaterThan(0);
  let previousBottom = 0;
  for (const [i, note] of notes.entries()) {
    const resolved = layout.chrome.footnotes![i];
    expect([...note.querySelectorAll(':scope > tspan')].map((span) => span.textContent)).toEqual(
      resolved.lines,
    );
    expect(note.getAttribute('data-note-id')).toBe(resolved.id);
    const top = Number(note.getAttribute('y'));
    expect(top).toBeGreaterThan(previousBottom);
    previousBottom = top + (resolved.lines!.length - 1) * layout.theme.fonts.sizes.small * 1.3;
  }
  expect(Number(parent.querySelector('.oc-source')!.getAttribute('y'))).toBeGreaterThan(
    previousBottom,
  );
  const svg = renderStaticSVG(spec, { width: 292, height: 500 });
  const exported = new DOMParser().parseFromString(svg, 'image/svg+xml');
  expect(
    [...exported.querySelectorAll('.oc-footnotes tspan')].map((span) => span.textContent),
  ).toEqual([...parent.querySelectorAll('.oc-footnotes tspan')].map((span) => span.textContent));
});

// Notes inside the budget keep their reserve, so nothing below the plot moves.
// Outside it the export grows by the notes it draws (see the grow test below).
it.each([
  'subtract',
] as const)('keeps exported source and watermark fixed when notes disappear in %s', (chromeLayout) => {
  const spec: ChartSpec = {
    mark: 'point',
    chromeLayout,
    data: [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ],
    encoding: { x: { field: 'x', type: 'quantitative' }, y: { field: 'y', type: 'quantitative' } },
    chrome: { source: 'Source' },
    annotations: Array.from({ length: 4 }, (_, i) => ({
      type: 'text',
      id: `note-${i}`,
      x: 0.5,
      y: 0.5,
      text: `A long explanatory callout ${i}`,
      subtitle: 'Additional context',
    })),
  };
  const parse = (spec: ChartSpec) =>
    new DOMParser().parseFromString(
      renderStaticSVG(spec, { width: 390, height: 600 }),
      'image/svg+xml',
    );
  const before = parse(spec);
  const after = parse({
    ...spec,
    annotations: spec.annotations!.map((annotation) => ({ ...annotation, responsive: false })),
  });
  expect(before.querySelectorAll('.oc-footnotes').length).toBeGreaterThan(0);
  expect(after.querySelectorAll('.oc-footnotes')).toHaveLength(0);
  for (const selector of ['.oc-source', '.oc-chrome-ref text']) {
    expect(before.querySelector(selector)).not.toBeNull();
    expect(after.querySelector(selector)!.getAttribute('y')).toEqual(
      before.querySelector(selector)!.getAttribute('y'),
    );
  }
  expect(after.documentElement.getAttribute('viewBox')).toEqual(
    before.documentElement.getAttribute('viewBox'),
  );
});

it('grows an exported figure in grow mode only by the notes it draws', () => {
  const spec: ChartSpec = {
    mark: 'point',
    chromeLayout: 'grow',
    data: [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ],
    encoding: { x: { field: 'x', type: 'quantitative' }, y: { field: 'y', type: 'quantitative' } },
    chrome: { source: 'Source' },
    annotations: Array.from({ length: 4 }, (_, i) => ({
      type: 'text',
      id: `note-${i}`,
      x: 0.5,
      y: 0.5,
      text: `A long explanatory callout ${i}`,
      subtitle: 'Additional context',
    })),
  };
  const parse = (spec: ChartSpec) =>
    new DOMParser().parseFromString(
      renderStaticSVG(spec, { width: 390, height: 600 }),
      'image/svg+xml',
    );
  const height = (doc: Document) =>
    Number(doc.documentElement.getAttribute('viewBox')!.split(' ')[3]);
  const y = (doc: Document, selector: string) =>
    Math.max(...[...doc.querySelectorAll(selector)].map((el) => Number(el.getAttribute('y'))));
  const withNotes = parse(spec);
  const withoutNotes = parse({
    ...spec,
    annotations: spec.annotations!.map((annotation) => ({ ...annotation, responsive: false })),
  });
  expect(withNotes.querySelectorAll('.oc-footnotes').length).toBeGreaterThan(0);
  expect(withoutNotes.querySelectorAll('.oc-footnotes')).toHaveLength(0);
  expect(height(withNotes)).toBeGreaterThan(height(withoutNotes));
  // The source still sits below the last note once the band is added late.
  expect(y(withNotes, '.oc-source')).toBeGreaterThan(y(withNotes, '.oc-footnotes'));
  expect(y(withNotes, '.oc-source')).toBeLessThanOrEqual(height(withNotes));
});

it('paints the prefix and measures wrapped centered text in its resolved family', () => {
  const parent = document.createElementNS(SVG_NS, 'g');
  const families: Array<string | undefined> = [];
  renderChromeElement(
    parent,
    makeElement({
      text: 'BLS',
      prefix: 'Source: ',
      x: 100,
      maxWidth: 500,
      style: {
        fontFamily: 'Georgia, serif',
        fontSize: 16,
        fontWeight: 700,
        fill: '#000',
        textAnchor: 'middle',
      },
    }),
    'oc-source',
    'source',
    (text, _size, _weight, family) => {
      families.push(family);
      return { width: text.length * 10 };
    },
  );
  const text = parent.querySelector('text')!;
  expect(text.textContent).toBe('Source: BLS');
  expect(text.getAttribute('text-anchor')).toBe('middle');
  expect(families).toEqual(['Georgia, serif']);
});

it('keeps every wrapped line at the centered anchor', () => {
  const parent = document.createElementNS(SVG_NS, 'g');
  renderChromeElement(
    parent,
    makeElement({
      text: 'one two three',
      x: 100,
      maxWidth: 60,
      style: {
        fontFamily: 'serif',
        fontSize: 16,
        fontWeight: 700,
        fill: '#000',
        textAnchor: 'middle',
      },
    }),
    'oc-title',
    'title',
    measureText,
  );
  const text = parent.querySelector('text')!;
  expect(text.getAttribute('text-anchor')).toBe('middle');
  expect(
    [...text.querySelectorAll('tspan')].map((span) => [span.getAttribute('x'), span.textContent]),
  ).toEqual([
    ['100', 'one'],
    ['100', 'two'],
    ['100', 'three'],
  ]);
});

it('applies resolved typography and prefix to an HTML table heading', async () => {
  const { compileTable } = await import('@opendata-ai/openchart-engine');
  const { renderTable } = await import('../table-renderer');
  const layout = compileTable(
    { type: 'table', data: [{ name: 'A' }], columns: [{ key: 'name' }], chrome: { title: 'BLS' } },
    { width: 600, height: 400 },
  );
  layout.chrome.title = makeElement({
    text: 'BLS',
    prefix: 'Source: ',
    style: {
      fontFamily: 'Georgia, serif',
      fontSize: 16,
      fontWeight: 700,
      fill: '#000',
      textAnchor: 'middle',
    },
  });
  const container = document.createElement('div');
  renderTable(layout, container);
  const title = container.querySelector<HTMLElement>('.oc-table-title')!;
  expect([title.textContent, title.style.fontFamily, title.style.textAlign]).toEqual([
    'Source: BLS',
    'Georgia, serif',
    'center',
  ]);
});

it('measures an authored title family while a subtitle is measured in the host family', async () => {
  const { createChart } = await import('../mount');
  const { createContainer } = await import('../__test-fixtures__/dom');
  const { stubCanvas2D } = await import('../scatter-canvas/__tests__/canvas-stub');
  const spec: ChartSpec = {
    mark: 'bar',
    animation: false,
    data: [{ x: 'A', y: 1 }],
    encoding: { x: { field: 'x', type: 'nominal' }, y: { field: 'y', type: 'quantitative' } },
    chrome: { title: 'Theme headline', subtitle: 'Host subtitle' },
    theme: { chrome: { title: { fontFamily: 'HeadlineFont' } } },
  };
  const measurements: Array<[string, string | undefined]> = [];
  compileChart(spec, {
    width: 600,
    height: 400,
    measureText: (text, _size, _weight, family) => {
      if (text === 'Theme headline' || text === 'Host subtitle') measurements.push([text, family]);
      return { width: text.length * 7 };
    },
  });
  expect([
    ...new Set(
      measurements.filter(([text]) => text === 'Theme headline').map(([, family]) => family),
    ),
  ]).toEqual(['HeadlineFont']);
  expect([
    ...new Set(
      measurements.filter(([text]) => text === 'Host subtitle').map(([, family]) => family),
    ),
  ]).toEqual([undefined]);
  const canvas = stubCanvas2D();
  const container = createContainer();
  container.style.setProperty('--oc-font-family', 'HostFont');
  try {
    const chart = createChart(container, spec, { autoResize: false });
    try {
      const title = container.querySelector<SVGElement>('.oc-title')!;
      const subtitle = container.querySelector<SVGElement>('.oc-subtitle')!;
      // Painting is unchanged from 9.6: every chrome element carries its family inline.
      expect([title.textContent, title.style.fontFamily, subtitle.textContent]).toEqual([
        'Theme headline',
        'HeadlineFont',
        'Host subtitle',
      ]);
      const fonts = canvas.sets
        .filter((entry) => entry.prop === 'font')
        .map((entry) => entry.value);
      expect(fonts.some((font) => typeof font === 'string' && font.endsWith('HeadlineFont'))).toBe(
        true,
      );
      expect(fonts.some((font) => typeof font === 'string' && font.endsWith('HostFont'))).toBe(
        true,
      );
    } finally {
      chart.destroy();
    }
  } finally {
    canvas.restore();
    container.remove();
  }
});

it('treats a chrome family equal to the body family as unset when measuring', () => {
  const families: Array<string | undefined> = [];
  const body = compileChart(
    {
      mark: 'bar',
      animation: false,
      data: [{ x: 'A', y: 1 }],
      encoding: { x: { field: 'x', type: 'nominal' }, y: { field: 'y', type: 'quantitative' } },
      chrome: { title: 'Same family' },
      theme: { fonts: { family: 'BodyFont' }, chrome: { title: { fontFamily: 'BodyFont' } } },
    },
    {
      width: 600,
      height: 400,
      measureText: (text, _size, _weight, family) => {
        if (text === 'Same family') families.push(family);
        return { width: text.length * 7 };
      },
    },
  );
  expect(body.chrome.title?.style.fontFamily).toBe('BodyFont');
  expect([...new Set(families)]).toEqual([undefined]);
});
