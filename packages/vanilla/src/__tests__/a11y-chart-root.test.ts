import {
  BRAND_MIN_WIDTH,
  type ChartSpec,
  type RaceSpec,
  type TextAnnotation,
} from '@opendata-ai/openchart-core';
import { compileChart } from '@opendata-ai/openchart-engine';
import { expect, it, onTestFinished, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import {
  barSpec,
  lineSpec,
  multiSeriesBarSpec,
  pieSpec,
  scatterSpec,
  singleSeriesLineSpec,
} from '../__test-fixtures__/specs';
import { FOCUSABLE_SELECTOR, hasFocusableDescendant } from '../a11y/focusable';
import { exportSVG, getSVGBackgroundColor } from '../export';
import { createChart } from '../mount';
import { createRace } from '../race-mount';
import { stubCanvas2D } from '../scatter-canvas/__tests__/canvas-stub';
import { renderRaceStaticSVG, renderStaticSVG } from '../static';
import { renderChartSVG } from '../svg-renderer';

const initialSize = { width: 330, height: 400 };
const source = { text: 'Original survey', href: 'https://example.org/survey' };
const text = 'Figures are rounded';
const description = 'Survey responses in thousands. Figures are rounded.';
const cases = [
  ['line', lineSpec, { x: '2020-01-01', y: 10 }, 'svg'],
  ['bar', multiSeriesBarSpec, { x: 10, y: 'A' }, 'svg'],
  [
    'pie',
    {
      ...pieSpec,
      encoding: {
        ...pieSpec.encoding,
        x: { field: 'category', type: 'nominal' },
        y: { field: 'value', type: 'quantitative' },
      },
    },
    { x: 'Red', y: 30 },
    'svg',
  ],
  ['scatter', scatterSpec, { x: 10, y: 20 }, 'canvas'],
] as const satisfies readonly [
  string,
  ChartSpec,
  Pick<TextAnnotation, 'x' | 'y'>,
  'svg' | 'canvas',
][];

function input(spec: ChartSpec, anchor: Pick<TextAnnotation, 'x' | 'y'>): ChartSpec {
  return {
    ...spec,
    chrome: { ...spec.chrome, source },
    a11y: { description },
    watermark: true,
    legend: { show: true, position: 'top' },
    annotations: [{ type: 'text', ...anchor, text }],
    responsive: { compactAnnotationLimit: 0 },
    animation: false,
  };
}

function liveRoot(host: Element, selector = 'svg.oc-chart') {
  const svg = host.querySelector(selector);
  if (!svg) throw new Error(`Missing ${selector}`);
  return svg;
}

function parsedRoot(source: string) {
  return new DOMParser().parseFromString(source, 'image/svg+xml').documentElement;
}

function expectGraphic(svg: Element, name: string, scope: ParentNode = svg) {
  expect(
    Array.from(scope.querySelectorAll('[role="img"], [aria-hidden="true"]'))
      .filter(hasFocusableDescendant)
      .map((parent) => [
        parent.getAttribute('class'),
        Array.from(parent.querySelectorAll(FOCUSABLE_SELECTOR)).map((el) =>
          el.getAttribute('class'),
        ),
      ]),
  ).toEqual([]);
  // A standalone SVG is itself outside its own querySelectorAll.
  expect(svg.getAttribute('role')).toBe('group');
  expect(svg.getAttribute('aria-label')).toBeNull();
  expect(svg.getAttribute('aria-hidden')).toBeNull();
  expect(svg.getAttribute('aria-describedby')).toBeNull();
  expect(
    Array.from(svg.children)
      .filter((el) => el.getAttribute('role') === 'img')
      .map((el) => [el.localName, el.getAttribute('class'), el.getAttribute('aria-label')]),
  ).toEqual([['g', 'oc-graphic', name]]);
}

function expectArtwork(svg: Element, artwork: string[], controls: string[]) {
  const graphic = svg.querySelector('.oc-graphic')!;
  expect(artwork.filter((selector) => !graphic.querySelector(selector))).toEqual([]);
  const outside = Array.from(svg.children).filter(
    (el) => !el.matches('.oc-graphic, defs, style, rect:not(.oc-placement-surface)'),
  );
  expect(
    outside.map((layer) => {
      for (const selector of [
        '.oc-legend',
        '[data-note-marker-index]',
        'g[role="list"]',
        '.oc-chrome-link',
        '.oc-chrome-ref',
        '.oc-placement-surface',
      ]) {
        if (layer.matches(selector) || layer.querySelector(selector)) return selector;
      }
      return layer.localName;
    }),
  ).toEqual(controls);
}

const marker = '[data-note-marker-index]';
const notes = 'g[role="list"]';
const linkedSource = '.oc-chrome-link';
const watermark = '.oc-chrome-ref';
const legend = '.oc-legend';
const placement = '.oc-placement-surface';
const seriesArtwork = ['.oc-axis', '.oc-marks', '.oc-title'];

function expectChartControls(svg: Element, interactive: boolean) {
  expect(
    Array.from(svg.querySelectorAll('a[href]')).map((link) => [
      link.getAttribute('class'),
      link.getAttribute('href'),
    ]),
  ).toEqual([
    ['oc-chrome-link', source.href],
    ['oc-chrome-ref', 'https://openchart.steamfield.io'],
  ]);
  expect(svg.querySelector('.oc-annotation-footnote-number')?.textContent).toBe('1');
  expect(svg.querySelector('.oc-footnotes')?.getAttribute('aria-label')).toBe(`1. ${text}`);
  expect(Boolean(svg.querySelector('.oc-legend-entry[role="button"][tabindex="0"]'))).toBe(
    interactive,
  );
  expect(svg.querySelector('[data-note-marker-index][tabindex]')?.getAttribute('tabindex')).toBe(
    interactive ? '0' : undefined,
  );
  expect(svg.querySelector('.oc-footnotes')?.getAttribute('tabindex')).toBe(
    interactive ? '0' : null,
  );
}

it.each(
  cases,
)('keeps %s controls reachable on mount, resize, update, theme and export', (_name, base, anchor, renderer) => {
  if (renderer === 'canvas') onTestFinished(stubCanvas2D().restore);
  let { width } = initialSize;
  const host = document.createElement('div');
  const measure = () => new DOMRect(0, 0, width, initialSize.height);
  host.getBoundingClientRect = measure;
  document.body.append(host);
  const spec = input(base, anchor);
  const chart = createChart(host, spec, {
    autoResize: false,
    interaction: 'edit',
    renderer,
    onEdit: () => {},
  });
  onTestFinished(() => {
    chart.destroy();
    host.remove();
  });
  chart.setPlacementTool({ type: 'text' });
  const check = (svg: Element, name: string, scope?: ParentNode) => {
    expectGraphic(svg, name, scope);
    expectChartControls(svg, true);
    expectArtwork(
      svg,
      [
        '.oc-marks',
        ...(_name === 'pie' ? [] : ['.oc-axis']),
        ...(_name === 'line' ? ['.oc-title'] : []),
      ],
      [marker, legend, notes, linkedSource, watermark, placement],
    );
    expect(svg.querySelector('.oc-placement-surface')?.getAttribute('role')).toBe('application');
    expect(svg.getAttribute('tabindex')).toBe('0');
  };
  if (renderer === 'canvas')
    expect(host.querySelector('canvas')?.getAttribute('aria-hidden')).toBe('true');
  check(liveRoot(host), description, host);

  width = 350;
  chart.resize();
  expect(liveRoot(host).getAttribute('viewBox')?.split(' ')[2]).toBe(String(width));
  check(liveRoot(host), description, host);

  const updated = `${description} Includes preliminary estimates.`;
  chart.update({ ...spec, a11y: { description: updated } });
  check(liveRoot(host), updated, host);

  chart.setTheme({ darkMode: 'force' });
  expect(liveRoot(host).getAttribute('data-theme')).toBe('dark');
  check(liveRoot(host), updated, host);
  const live = host.querySelector<SVGSVGElement>('svg.oc-chart')!;
  check(parsedRoot(exportSVG(live)), updated);

  const settled = parsedRoot(chart.export('svg'));
  expectGraphic(settled, updated);
  expectChartControls(settled, true);
  expectArtwork(settled, ['.oc-marks'], [marker, legend, notes, linkedSource, watermark]);
  expect(settled.querySelector('.oc-placement-surface')).toBeNull();
});

it.each(
  cases,
)('keeps the %s static graphic named and its source and attribution reachable', (_name, base, anchor) => {
  const svg = parsedRoot(renderStaticSVG(input(base, anchor), initialSize));
  expectChartControls(svg, false);
  expectGraphic(svg, description);
  expectArtwork(svg, ['.oc-marks', legend, marker, notes], [linkedSource, watermark]);
});

it.each([
  ['the default multi-series line', lineSpec, ['.oc-subtitle', '.oc-source'], [legend, watermark]],
  [
    'a single-series line',
    { ...singleSeriesLineSpec, chrome: { title: 'Trend' } },
    [],
    [watermark],
  ],
  [
    'a linked source',
    { ...lineSpec, chrome: { ...lineSpec.chrome, source }, legend: { show: false } },
    ['.oc-subtitle'],
    [linkedSource, watermark],
  ],
  [
    'a bar with an interactive legend',
    { ...multiSeriesBarSpec, chrome: { title: 'Totals' } },
    [],
    [legend, watermark],
  ],
] as const)('keeps the artwork for %s in the named graphic', (_name, spec, chrome, controls) => {
  const host = createContainer(initialSize.width, initialSize.height);
  const chart = createChart(host, { ...spec, animation: false, a11y: { description } });
  onTestFinished(() => {
    chart.destroy();
    host.remove();
  });
  expectGraphic(liveRoot(host), description, host);
  expectArtwork(liveRoot(host), [...seriesArtwork, ...chrome], [...controls]);
});

it('keeps non-marker annotations and bar labels in the graphic beside the note controls', () => {
  const spec = input(barSpec, { x: 10, y: 'A' });
  const host = createContainer(initialSize.width, initialSize.height);
  const chart = createChart(host, {
    ...spec,
    labels: { density: 'all' },
    annotations: [...(spec.annotations ?? []), { type: 'refline', x: 20, label: 'Threshold' }],
  });
  onTestFinished(() => {
    chart.destroy();
    host.remove();
  });
  const svg = liveRoot(host);
  expectGraphic(svg, description, host);
  expectArtwork(
    svg,
    [...seriesArtwork, '.oc-mark-labels text', '.oc-annotation-line'],
    [marker, notes, linkedSource, watermark],
  );
  const control = svg.querySelector('[data-note-marker-index][tabindex]')!;
  const paint = svg.querySelector('.oc-graphic .oc-annotation-footnote-marker');
  expect(paint?.closest('.oc-annotations')).toBeTruthy();
  expect(paint?.closest('[opacity="0"]')).toBeNull();
  const hit = control.querySelector('.oc-note-hit')!;
  expect(hit.getAttribute('fill')).toBe('transparent');
  expect(hit.getAttribute('pointer-events')).toBe('all');
  for (const key of ['cx', 'cy', 'r']) {
    expect(hit.getAttribute(key)).toBe(paint?.getAttribute(key));
  }
  expect(svg.querySelector('use[href^="#oc-note-paint"]')).toBeNull();
  expect(
    (paint?.compareDocumentPosition(svg.querySelector('.oc-mark-labels')!) ?? 0) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
});

it('keeps both facet panels and navigates between moved markers and their shared note', () => {
  const spec = input(barSpec, { x: 10, y: 'A' });
  const host = createContainer(initialSize.width, initialSize.height);
  const chart = createChart(host, {
    ...spec,
    data: spec.data.flatMap((row) => [
      { ...row, panel: 'One' },
      { ...row, panel: 'Two' },
    ]),
    encoding: { ...spec.encoding, facet: { field: 'panel', type: 'nominal' } },
  });
  onTestFinished(() => {
    chart.destroy();
    host.remove();
  });
  const svg = liveRoot(host);
  expectGraphic(svg, description, host);
  expectArtwork(
    svg,
    [
      ...seriesArtwork,
      '.oc-facet-panel[data-facet="One"] .oc-marks',
      '.oc-facet-panel[data-facet="Two"] .oc-marks',
    ],
    [marker, marker, notes, linkedSource, watermark],
  );
  const markers = Array.from(svg.querySelectorAll<SVGElement>(`${marker}[tabindex]`));
  expect(markers.map((el) => el.getAttribute('data-facet-instance'))).toEqual(['One', 'Two']);
  expect(
    [...svg.querySelectorAll('.oc-graphic .oc-annotation-footnote-marker')].map((paint) =>
      paint.closest('[data-facet]')?.getAttribute('data-facet'),
    ),
  ).toEqual(['One', 'Two']);
  const enter = (el: SVGElement) =>
    el.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
  markers[1].focus();
  enter(markers[1]);
  const note = svg.querySelector<SVGElement>('.oc-footnotes')!;
  expect(document.activeElement).toBe(note);
  expect(markers.map((el) => el.classList.contains('oc-note-active'))).toEqual([true, true]);
  enter(note);
  expect(document.activeElement).toBe(markers[0]);
});

it('keeps hidden artwork and legend buttons out of the accessibility tree while mouse toggles work', () => {
  const host = createContainer(initialSize.width, initialSize.height);
  const spec = input(
    { ...multiSeriesBarSpec, chrome: { title: 'Totals', subtitle: 'Original figures' } },
    { x: 10, y: 'A' },
  );
  const chart = createChart(host, { ...spec, a11y: { description, hidden: true } });
  onTestFinished(() => {
    chart.destroy();
    host.remove();
  });
  const svg = liveRoot(host);
  expectGraphic(svg, description, host);
  expect(svg.querySelector('.oc-graphic')?.getAttribute('aria-hidden')).toBe('true');
  expect(svg.querySelector('.oc-legend [role="button"]')).toBeNull();
  expectArtwork(
    svg,
    [...seriesArtwork, '.oc-subtitle', '.oc-legend-entry', marker, notes],
    [linkedSource, watermark],
  );
  expect(
    [...svg.querySelectorAll('text')]
      .filter((text) => !text.closest('[aria-hidden="true"], a[href]'))
      .map((text) => text.textContent),
  ).toEqual([]);
  expect(
    [...svg.querySelectorAll('a[href]')].map((link) => [
      link.textContent,
      link.getAttribute('tabindex'),
      link.closest('[aria-hidden="true"]') !== null,
    ]),
  ).toEqual([
    ['Original survey', null, false],
    ['OpenChart', null, false],
  ]);
  svg
    .querySelector('.oc-legend-entry[data-legend-label="X"]')
    ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(
    liveRoot(host)
      .querySelector('.oc-legend-entry[data-legend-label="X"]')
      ?.getAttribute('data-legend-active'),
  ).toBe('false');
});

it('keeps the direct backdrop available for opaque image exports', () => {
  const layout = compileChart(lineSpec, {
    ...initialSize,
    theme: { colors: { background: '#102030' } },
  });
  const svg = renderChartSVG(layout, document.createElement('div'));
  expect(svg.querySelector(':scope > rect')?.getAttribute('fill')).toBe('#102030');
  expect([...svg.children].slice(0, 3).map((el) => el.tagName)).toEqual(['defs', 'rect', 'g']);
  expect(getSVGBackgroundColor(svg, '#f0f1f2')).toBe('#102030');
});

it('keeps the full name and controls after a late font re-render', async () => {
  const fonts = Object.getOwnPropertyDescriptor(document, 'fonts');
  let loaded = false;
  let resolveReady = () => {};
  const ready = new Promise<void>((resolve) => {
    resolveReady = resolve;
  });
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: { check: () => loaded, ready },
  });
  const host = createContainer(initialSize.width, initialSize.height);
  const chart = createChart(host, input(lineSpec, { x: '2020-01-01', y: 10 }), {
    autoResize: false,
  });
  onTestFinished(() => {
    chart.destroy();
    host.remove();
    if (fonts) Object.defineProperty(document, 'fonts', fonts);
    else Reflect.deleteProperty(document, 'fonts');
  });
  expect(host.dataset.ocFontsState).toBe('pending');
  loaded = true;
  resolveReady();
  await vi.waitFor(() => expect(host.dataset.ocFontsState).toBe('ready'));

  expectChartControls(liveRoot(host), true);
  expectGraphic(liveRoot(host), description, host);
});

it('names a directly rendered narrow graphic when alt text is blank and there is no watermark', () => {
  const layout = compileChart(
    { ...lineSpec, a11y: { description: '' } },
    { width: BRAND_MIN_WIDTH - 1, height: 320 },
  );
  const svg = renderChartSVG(layout, document.createElement('div'));
  expect(svg.querySelector('.oc-chrome-ref')).toBeNull();
  expectGraphic(svg, 'Chart');
});

it('uses the generated name when the author supplies no description', () => {
  const svg = parsedRoot(renderStaticSVG(lineSpec, initialSize));
  expectGraphic(
    svg,
    'Line chart showing GDP Growth from 2020 to 2021 with 2 series (US, UK) (4 data points)',
  );
});

it('uses a fallback name when the rendered layout has non-string alt text', () => {
  const layout = compileChart(lineSpec, initialSize);
  Reflect.set(layout.a11y, 'altText', 42);
  const svg = renderChartSVG(layout, document.createElement('div'));
  expectGraphic(svg, 'Chart');
});

const raceSpec: RaceSpec = {
  type: 'race',
  mark: 'bar',
  data: [
    { year: 2020, key: 'North', value: 10 },
    { year: 2020, key: 'South', value: 5 },
    { year: 2021, key: 'North', value: 12 },
    { year: 2021, key: 'South', value: 8 },
  ],
  encoding: { time: { field: 'year' }, key: { field: 'key' }, value: { field: 'value' } },
  race: { autoplay: false, top: 2 },
  chrome: { title: 'Annual standings', source },
  a11y: { description },
  watermark: true,
};

function expectRaceArtwork(svg: Element) {
  expectArtwork(
    svg,
    ['.oc-chrome .oc-title', '.oc-race-axis', '.oc-race-mark'],
    [linkedSource, watermark],
  );
}

it('keeps the final frame name and ranked description on the static race graphic', () => {
  const svg = parsedRoot(renderRaceStaticSVG(raceSpec, initialSize));
  expectRaceArtwork(svg);
  expectGraphic(svg, 'Annual standings (2021)');
  const graphic = svg.querySelector('.oc-graphic');
  const desc = graphic?.querySelector('desc');
  expect(desc?.id).toBe(graphic?.getAttribute('aria-describedby'));
  expect(desc?.textContent).toBe(`${description} 1. North, 12. 2. South, 8.`);
});

it('keeps the live race name, description and links after resize, update and theme change', () => {
  let { width } = initialSize;
  const host = document.createElement('div');
  Object.defineProperties(host, {
    clientWidth: { get: () => width },
    clientHeight: { value: initialSize.height },
  });
  document.body.append(host);
  const race = createRace(host, raceSpec, { autoResize: false });
  onTestFinished(() => {
    race.destroy();
    host.remove();
  });
  const check = (name: string, fullDescription: string) => {
    const svg = liveRoot(host, 'svg.oc-race');
    expectRaceArtwork(svg);
    expectGraphic(svg, name, host);
    const reference = svg.querySelector('.oc-graphic')?.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(reference)?.textContent).toBe(fullDescription);
  };

  check('Annual standings', description);
  width = 350;
  race.resize();
  expect(liveRoot(host, 'svg.oc-race').getAttribute('viewBox')?.split(' ')[2]).toBe(String(width));
  check('Annual standings', description);

  const updated = `${description} Includes preliminary estimates.`;
  race.update({
    ...raceSpec,
    chrome: { title: 'Updated standings', source },
    a11y: { description: updated },
  });
  check('Updated standings', updated);

  race.setTheme({ darkMode: 'force' });
  expect(host.querySelector('.oc-race-root')?.classList.contains('oc-dark')).toBe(true);
  check('Updated standings', updated);
});

it.each([
  'live',
  'static',
] as const)('keeps only reachable link names exposed by a hidden %s race SVG', (kind) => {
  const spec = { ...raceSpec, a11y: { ...raceSpec.a11y, hidden: true } };
  const host = createContainer(initialSize.width, initialSize.height);
  const race = kind === 'live' ? createRace(host, spec, { autoResize: false }) : undefined;
  onTestFinished(() => {
    race?.destroy();
    host.remove();
  });
  const svg = race
    ? liveRoot(host, 'svg.oc-race')
    : parsedRoot(renderRaceStaticSVG(spec, initialSize));
  expect(
    [...svg.querySelectorAll('text')]
      .filter((text) => !text.closest('[aria-hidden="true"], a[href]'))
      .map((text) => text.textContent),
  ).toEqual([]);
  expect(
    [...svg.querySelectorAll('a[href]')].map((link) => [
      link.textContent,
      link.getAttribute('tabindex'),
      link.closest('[aria-hidden="true"]') !== null,
    ]),
  ).toEqual([
    ['Original survey', null, false],
    ['OpenChart', null, false],
  ]);
});
