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
    const body = note.querySelector('.oc-footnote-body')!;
    const number = note.querySelector('.oc-footnote-number')!;
    expect(
      [...body.children].map((span, index) =>
        index === 0 ? `${number.textContent}. ${span.textContent}` : span.textContent,
      ),
    ).toEqual(resolved.lines);
    expect(Number(body.getAttribute('x'))).toBeGreaterThan(Number(number.getAttribute('x')) + 8);
    expect(note.getAttribute('data-note-id')).toBe(resolved.id);
    const top = Number(body.getAttribute('y'));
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
  expect(y(withNotes, '.oc-source')).toBeGreaterThan(y(withNotes, '.oc-footnote-body'));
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

it('uses the display stack and inherits RTL alignment on table and graph headings', async () => {
  const { compileGraph, compileTable } = await import('@opendata-ai/openchart-engine');
  const { renderTable } = await import('../table-renderer');
  const { createGraphShell } = await import('../graph/shell');
  const host = document.createElement('div');
  host.dir = 'rtl';
  const table = compileTable(
    {
      type: 'table',
      data: [{ name: 'A' }],
      columns: [{ key: 'name' }],
      chrome: { title: 'Title' },
    },
    { width: 600, height: 400 },
  );
  renderTable(table, host);
  const title = host.querySelector<HTMLElement>('.oc-table-title')!;
  expect([
    title.textContent,
    title.style.fontFamily,
    title.style.textAlign,
    title.closest('[dir]')?.getAttribute('dir'),
  ]).toEqual([
    'Title',
    expect.stringMatching(/^\x22Schibsted Grotesk Variable\x22, .*Inter Variable/),
    '',
    'rtl',
  ]);
  const spec = {
    type: 'graph' as const,
    nodes: [{ id: 'a' }],
    edges: [],
    chrome: { title: 'Title' },
  };
  const graph = compileGraph(spec, { width: 600, height: 400 });
  const shell = createGraphShell(host, spec, graph, { autoResize: false }, () => {});
  try {
    shell.renderChrome(graph);
    const heading = host.querySelector<HTMLElement>('.oc-graph-chrome .oc-title')!;
    expect([
      heading.textContent,
      heading.style.fontFamily,
      heading.style.textAlign,
      heading.closest('[dir]')?.getAttribute('dir'),
    ]).toEqual([
      'Title',
      expect.stringMatching(/^\x22Schibsted Grotesk Variable\x22, .*Inter Variable/),
      '',
      'rtl',
    ]);
  } finally {
    shell.destroy();
  }
});

it('passes no family to wrapping for chrome using its body family', async () => {
  const { createRenderContext } = await import('../render-context');
  const parent = document.createElementNS(SVG_NS, 'g');
  const families: Array<string | undefined> = [];
  renderChromeElement(
    parent,
    makeElement({
      text: 'Host subtitle',
      style: {
        fontFamily: 'Georgia',
        fontSize: 16,
        fontWeight: 400,
        fill: '#000',
        textAnchor: 'start',
        lineHeight: 1.3,
      },
    }),
    'oc-subtitle',
    'subtitle',
    (text, _size, _weight, family) => {
      families.push(family);
      return { width: text.length * 7 };
    },
    false,
    createRenderContext({ bodyFamily: 'Georgia' }),
  );
  expect([...new Set(families)]).toEqual([undefined]);
});

it('measures an explicit default Inter title even when the host body is Georgia', async () => {
  const { DEFAULT_THEME } = await import('@opendata-ai/openchart-core');
  const { createMeasureText } = await import('../measure-text');
  const { createRenderContext } = await import('../render-context');
  const { stubCanvas2D } = await import('../scatter-canvas/__tests__/canvas-stub');
  const canvas = stubCanvas2D();
  try {
    const title = makeElement({
      text: 'Headline',
      style: {
        fontFamily: DEFAULT_THEME.fonts.family,
        fontSize: 14,
        fontWeight: 600,
        fill: '#000',
        lineHeight: 1.3,
      },
    });
    renderChromeElement(
      document.createElementNS(SVG_NS, 'g'),
      title,
      'oc-title',
      'title',
      createMeasureText('Georgia'),
      false,
      createRenderContext({ bodyFamily: 'Georgia' }),
    );
    expect(
      canvas.sets.filter((entry) => entry.prop === 'font').map((entry) => entry.value),
    ).toEqual([`600 14px ${DEFAULT_THEME.fonts.family}`]);
  } finally {
    canvas.restore();
  }
});

it('renders the already-resolved prefix without a second duplicate check', async () => {
  const { chromeText } = await import('../renderers/chrome');
  expect(chromeText(makeElement({ text: 'Sourceful data', prefix: 'Source' }))).toBe(
    'SourceSourceful data',
  );
});

it('creates a portable footer when a logo is the only footer item', async () => {
  const { createAttributionFooter } = await import('../renderers/attribution-footer');
  const source = 'data:image/png;base64,iVBORw0KGgo=';
  const footer = createAttributionFooter(
    {
      topHeight: 0,
      bottomHeight: 20,
      logo: { href: source, x: 4, y: 2, width: 10, height: 10, position: 'bottom-left' },
    },
    100,
  )!;
  expect([
    footer.getAttribute('class'),
    footer.style.display,
    footer.style.flex,
    footer.querySelector('image')?.getAttribute('href'),
  ]).toEqual(['oc-attribution-footer', 'block', '0 0 auto', source]);
});

it.each([
  'center',
  'right',
] as const)('puts the %s eyebrow dot before its anchored text', async (align) => {
  const { renderChromeRuleAndEyebrow } = await import('../renderers/chrome');
  const parent = document.createElementNS(SVG_NS, 'g');
  const anchor = align === 'center' ? 'middle' : 'end';
  const x = align === 'center' ? 165 : 310;
  renderChromeRuleAndEyebrow(
    parent,
    {
      topHeight: 0,
      bottomHeight: 0,
      eyebrow: makeElement({
        text: 'Report',
        x,
        style: {
          fontFamily: 'serif',
          fontSize: 12,
          fontWeight: 400,
          fill: '#000',
          lineHeight: 1.3,
          textAnchor: anchor,
        },
      }),
    },
    (text) => ({ width: text.length * 10 }),
  );
  const text = parent.querySelector('text')!;
  const dot = parent.querySelector('circle')!;
  expect(text.getAttribute('x')).toBe(String(x));
  expect(Number(dot.getAttribute('cx')) + 3).toBeLessThanOrEqual(
    x - (align === 'center' ? 30 : 60),
  );
});

it('reserves and paints the same subtitle lines in static rendering with a host measurer', () => {
  const spec: ChartSpec = {
    mark: 'bar',
    animation: false,
    data: [{ x: 'A', y: 1 }],
    encoding: { x: { field: 'x', type: 'nominal' }, y: { field: 'y', type: 'quantitative' } },
    chrome: { subtitle: 'The subtitle has several words to wrap across two lines' },
  };
  const measure: MeasureTextFn = (text, _size, _weight, family) => ({
    width: text.length * (family ? 4 : 9),
  });
  const layout = compileChart(spec, { width: 330, height: 400, measureText: measure });
  const svg = renderStaticSVG(spec, { width: 330, height: 400, measureText: measure });
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const subtitle = doc.querySelector('.oc-subtitle')!;
  const lines = subtitle.querySelectorAll('tspan').length || 1;
  const style = layout.chrome.subtitle!.style;
  const reserved = Math.round(
    (layout.chrome.topHeight - Math.min(layout.theme.spacing.chromeToChart, 2)) /
      (style.fontSize * style.lineHeight),
  );
  expect(lines).toBeGreaterThan(1);
  expect(lines).toBe(reserved);
});

it('places race controls after a prefixed wrapped source and a bottom-left logo', async () => {
  const { layoutRace, prepareRace } = await import('@opendata-ai/openchart-engine');
  const { controlsLift } = await import('../race/shell');
  const spec = {
    type: 'race' as const,
    mark: 'bar' as const,
    data: [
      { year: 2024, name: 'A', value: 1 },
      { year: 2025, name: 'A', value: 2 },
    ],
    encoding: { time: { field: 'year' }, key: { field: 'name' }, value: { field: 'value' } },
  };
  const model = prepareRace(spec, {});
  const layout = layoutRace(model, { width: 400, height: 400 });
  const bottom = 100;
  layout.measureText = (text, _size, _weight, family) => ({
    width: text.length * (family === 'Headline' ? 10 : 1),
  });
  layout.chrome = {
    topHeight: 0,
    bottomHeight: 100,
    bottomAnchorY: bottom,
    source: makeElement({
      text: 'BLS',
      prefix: 'Source: ',
      x: 20,
      y: 0,
      maxWidth: 70,
      style: {
        fontFamily: 'Headline',
        fontSize: 10,
        fontWeight: 400,
        fill: '#000',
        lineHeight: 1.3,
      },
    }),
  };
  expect(controlsLift(layout)).toBeCloseTo(Math.max(0, layout.height - (bottom + 23) - 8));
  layout.chrome.logo = {
    href: 'data:image/png;base64,iVBORw0KGgo=',
    x: 20,
    y: 30,
    width: 20,
    height: 10,
    position: 'bottom-left',
  };
  expect(controlsLift(layout)).toBeCloseTo(Math.max(0, layout.height - (bottom + 40) - 8));
});

it('uses the host measurer for a standalone chart watermark', async () => {
  const { renderBrand } = await import('../renderers/brand');
  const families: Array<string | undefined> = [];
  const layout = compileChart(
    {
      mark: 'bar',
      animation: false,
      data: [{ x: 'A', y: 1 }],
      encoding: { x: { field: 'x', type: 'nominal' }, y: { field: 'y', type: 'quantitative' } },
      chrome: { title: 'Title' },
    },
    {
      width: 600,
      height: 400,
      measureText: (text, _size, _weight, family) => {
        if (text === 'OpenChart') families.push(family);
        return { width: text.length * 7 };
      },
    },
  );
  families.length = 0;
  renderBrand(document.createElementNS(SVG_NS, 'g'), layout);
  expect(families).toEqual([undefined]);
});
