/** Settled image exports from the five SVG mounts: committed appearance, precedence and safety. */
import { type ResolvedTheme, resolveTheme } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBarList } from '../barlist-mount';
import { createGeoMap } from '../map-mount';
import { createChart } from '../mount';
import { createSankey } from '../sankey-mount';
import { type CanvasStub, stubCanvas2D } from '../scatter-canvas/__tests__/canvas-stub';
import { ExportRequestError } from '../settled-export';
import { createTileMap } from '../tilemap-mount';

type ExportFormat = 'svg' | 'svg-with-fonts' | 'png';
interface Mounted {
  export(format: unknown, options?: unknown): unknown;
  refreshTheme(): void;
  destroy(): void;
}

const chrome = { title: 'Exported evidence' };
const rows = [
  { name: 'Alpha', value: 10 },
  { name: 'Beta', value: 20 },
];
const topology = {
  type: 'Topology',
  objects: {
    regions: {
      type: 'GeometryCollection',
      geometries: [{ type: 'Polygon', id: 'Alpha', properties: { name: 'Alpha' }, arcs: [[0]] }],
    },
  },
  arcs: [
    [
      [0, 0],
      [0, 1],
      [1, 1],
      [1, 0],
      [0, 0],
    ],
  ],
};

/** Each family mounts with no publisher styles of its own, optionally with an authored theme. */
const families: Array<[string, (host: HTMLElement, theme?: object) => Mounted]> = [
  [
    'chart',
    (host, theme) =>
      createChart(
        host,
        {
          mark: 'line',
          data: [
            { year: '2020', value: 1 },
            { year: '2021', value: 2 },
          ],
          chrome,
          theme,
          animation: false,
          encoding: {
            x: { field: 'year', type: 'temporal' },
            y: { field: 'value', type: 'quantitative' },
          },
        },
        { width: 400, height: 300, autoResize: false },
      ) as unknown as Mounted,
  ],
  [
    'barlist',
    (host, theme) =>
      createBarList(
        host,
        {
          type: 'barlist',
          data: rows,
          chrome,
          theme,
          animation: false,
          encoding: {
            label: { field: 'name', type: 'nominal' },
            value: { field: 'value', type: 'quantitative' },
          },
        },
        { autoResize: false },
      ) as unknown as Mounted,
  ],
  [
    'map',
    (host, theme) =>
      createGeoMap(
        host,
        {
          type: 'map',
          data: rows,
          chrome,
          theme,
          animation: false,
          geo: { projection: 'mercator', features: topology },
          encoding: {
            key: { field: 'name', type: 'nominal' },
            color: { field: 'value', type: 'quantitative' },
          },
        } as never,
        { autoResize: false },
      ) as unknown as Mounted,
  ],
  [
    'sankey',
    (host, theme) =>
      createSankey(
        host,
        {
          type: 'sankey',
          data: [{ from: 'Alpha', to: 'Beta', value: 10 }],
          chrome,
          theme,
          animation: false,
          encoding: {
            source: { field: 'from', type: 'nominal' },
            target: { field: 'to', type: 'nominal' },
            value: { field: 'value', type: 'quantitative' },
          },
        },
        { autoResize: false },
      ) as unknown as Mounted,
  ],
  [
    'tilemap',
    (host, theme) =>
      createTileMap(
        host,
        {
          type: 'tilemap',
          data: [{ state: 'CA', value: 10 }],
          chrome,
          theme,
          animation: false,
          encoding: {
            state: { field: 'state', type: 'nominal' },
            value: { field: 'value', type: 'quantitative' },
          },
        },
        { autoResize: false },
      ) as unknown as Mounted,
  ],
];

let canvas: CanvasStub;
let rasterSources: Blob[];
const cleanup: Array<() => void> = [];

beforeEach(() => {
  const pending = document.createElement('style');
  pending.textContent = '.pending-ink, .pending-ink svg { --oc-text: #246802; }';
  document.head.append(pending);
  cleanup.push(() => pending.remove());
  canvas = stubCanvas2D();
  rasterSources = [];
  // happy-dom has no image decoder or encoder: keep the pipeline and read the SVG it would decode.
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    rasterSources.push(blob as Blob);
    return 'blob:settled-export-test';
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  vi.stubGlobal(
    'Image',
    class {
      onload?: () => void;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback, type) => {
    callback(new Blob(['encoded'], { type }));
  });
});
afterEach(() => {
  for (const release of cleanup.splice(0)) release();
  canvas.restore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

function mount(create: (host: HTMLElement, theme?: object) => Mounted, theme?: object) {
  const host = document.createElement('div');
  host.getBoundingClientRect = () => new DOMRect(0, 0, 600, 400);
  document.body.append(host);
  const instance = create(host, theme);
  cleanup.push(() => instance.destroy());
  return { host, instance, live: host.querySelector('svg') as SVGElement };
}

/** Serialize through the public method and parse the document a viewer or decoder receives. */
async function exported(instance: Mounted, format: ExportFormat, options?: unknown) {
  const result = await instance.export(format, { embedFonts: false, ...(options as object) });
  const text = typeof result === 'string' ? result : await rasterSources.at(-1)!.text();
  return new DOMParser().parseFromString(text, 'image/svg+xml')
    .documentElement as unknown as SVGElement;
}

/** The value a detached viewer computes for a root token: inline beats the embedded sheet. */
function rootToken(svg: SVGElement, name: string): string {
  const inline = svg.style.getPropertyValue(name).trim();
  if (inline) return inline;
  let value = '';
  for (const style of svg.querySelectorAll('style')) {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(style.textContent ?? '');
    for (const rule of sheet.cssRules) {
      if (rule instanceof CSSStyleRule && svg.matches(rule.selectorText))
        value = rule.style.getPropertyValue(name).trim() || value;
    }
  }
  return value;
}

function themeText(svg: SVGElement): string {
  return Array.from(svg.querySelectorAll('style[data-oc-theme]'), (s) => s.textContent).join('\n');
}

describe.each(families)('%s settled export', (_name, create) => {
  it.each([
    'svg',
    'svg-with-fonts',
    'png',
  ] as const)('serializes the committed publisher value in %s, not a pending one', async (format) => {
    const { host, instance } = mount(create);
    host.style.setProperty('--oc-text', '#135790');
    instance.refreshTheme();
    // The publisher restyles the host and the drawn root, but no sample has committed it yet.
    host.classList.add('pending-ink');
    const svg = await exported(instance, format);
    expect(rootToken(svg, '--oc-text')).toBe('#135790');
    expect(svg.querySelectorAll('style[data-oc-theme]')).toHaveLength(1);
    expect(themeText(svg)).toContain('.oc-title');
  });

  it('serializes the publisher change once it is committed', async () => {
    const { host, instance } = mount(create);
    host.classList.add('pending-ink');
    instance.refreshTheme();
    expect(rootToken(await exported(instance, 'svg'), '--oc-text')).toBe('#246802');
  });

  it('keeps an authored spec color above a publisher variable', async () => {
    const host = document.createElement('div');
    host.getBoundingClientRect = () => new DOMRect(0, 0, 600, 400);
    host.style.setProperty('--oc-text', '#135790');
    host.style.setProperty('--oc-positive', '#0b6e4f');
    document.body.append(host);
    const instance = create(host, { colors: { text: '#654321' } });
    cleanup.push(() => instance.destroy());
    const svg = await exported(instance, 'svg');
    expect([rootToken(svg, '--oc-text'), rootToken(svg, '--oc-positive')]).toEqual([
      '#654321',
      '#0b6e4f',
    ]);
  });

  it.each([
    'svg',
    'png',
  ] as const)('lets an explicit export theme win over spec, publisher and inline values in %s', async (format) => {
    const { host, instance, live } = mount(create, { colors: { text: '#654321' } });
    host.style.setProperty('--oc-text', '#135790');
    instance.refreshTheme();
    live.style.setProperty('--oc-text', '#123456');
    const before = live.outerHTML;
    const svg = await exported(instance, format, {
      theme: resolveTheme({ colors: { text: '#abcdef' } }),
    });
    expect(rootToken(svg, '--oc-text')).toBe('#abcdef');
    expect(live.outerHTML).toBe(before);
  });

  it('falls back without evaluating a failed getter while copying valid siblings', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { instance } = mount(create, { colors: { text: '#654321' } });
    const base = resolveTheme({ colors: { negative: '#a12345' } });
    const theme = {
      ...base,
      colors: {
        ...base.colors,
        get text(): string {
          throw new Error('unreadable');
        },
      },
    };
    const svg = await exported(instance, 'svg-with-fonts', { theme });
    expect([rootToken(svg, '--oc-text'), rootToken(svg, '--oc-negative')]).toEqual([
      '#654321',
      '#a12345',
    ]);
  });

  it('replaces each unsafe explicit leaf with the committed one and keeps valid siblings', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { instance } = mount(create, {
      colors: { positive: '#0b6e4f' },
      fonts: { family: 'Georgia, serif' },
    });
    const base = resolveTheme({ colors: { text: '#abcdef', negative: '#aa2233' } });
    const hostile = {
      ...base,
      fonts: { ...base.fonts, family: 'Inter; } svg { display: none' },
      chrome: { ...base.chrome, title: { ...base.chrome.title, fontSize: Number.NaN } },
      colors: {
        ...base.colors,
        positive: 'red</style><script>alert(1)</script>',
        gridline: 'url(https://example.test/x.png)',
      },
    } as ResolvedTheme;
    const svg = await exported(instance, 'png', { theme: hostile });
    const css = themeText(svg);
    expect({
      text: rootToken(svg, '--oc-text'),
      negative: rootToken(svg, '--oc-negative'),
      positive: rootToken(svg, '--oc-positive'),
      family: rootToken(svg, '--oc-font-family'),
    }).toEqual({
      text: '#abcdef',
      negative: '#aa2233',
      positive: '#0b6e4f',
      family: 'Georgia, serif',
    });
    expect(css).not.toMatch(/script|display: none|example\.test|NaN/);
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0][0]).toBe(
      '[openchart] Export theme leaves were invalid and use the chart theme instead: /fonts/family, /chrome/title/fontSize, /colors/gridline, /colors/positive.',
    );
  });

  it.each([
    ['a string', 'dark'],
    ['an empty object', {}],
    ['null', null],
  ])('exports the committed theme when the explicit theme is %s', async (_label, theme) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { instance } = mount(create, { colors: { text: '#654321' } });
    const svg = await exported(instance, 'svg', { theme });
    expect(rootToken(svg, '--oc-text')).toBe('#654321');
  });

  it('keeps committed accent and tracking for leaves an empty or partial explicit theme leaves out', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { instance } = mount(create, {
      colors: { text: '#654321', categorical: ['#a14d22', '#2266aa'] },
      chrome: { title: { letterSpacing: 1.5 }, eyebrow: { letterSpacing: 2 } },
    });
    for (const theme of [{}, { colors: { text: '#abcdef' } }]) {
      const svg = await exported(instance, 'svg', { theme });
      expect({
        accent: rootToken(svg, '--oc-accent'),
        title: rootToken(svg, '--oc-title-tracking'),
        eyebrow: rootToken(svg, '--oc-eyebrow-tracking'),
      }).toEqual({ accent: '#a14d22', title: '1.5px', eyebrow: '2px' });
    }
    expect(rootToken(await exported(instance, 'svg', { theme: {} }), '--oc-text')).toBe('#654321');
    expect(warn).not.toHaveBeenCalled();
  });

  it('resolves explicit role references and fallbacks into concrete values', async () => {
    const { instance, live } = mount(create, {
      colors: { text: '#654321', hairline: '#5a5a5a' },
      fonts: { family: 'Inter, sans-serif' },
    });
    const theme = {
      colors: {
        text: 'var(--oc-positive)',
        positive: '#0b6e4f',
        gridline: 'var(--rule, #c0c0c0)',
        negative: 'color-mix(in srgb, var(--oc-text) 50%, white)',
        // A leaf naming its own role reads the committed value beneath it.
        hairline: 'var(--oc-axis)',
        axis: 'var(--publisher-ink, var(--oc-text))',
      },
      fonts: { family: 'var(--oc-font-family)', mono: 'var(--brand-mono, Menlo), monospace' },
    };
    const before = structuredClone(theme);
    const markup = live.outerHTML;
    const svg = await exported(instance, 'svg-with-fonts', { theme });
    expect(
      Object.fromEntries(
        [
          '--oc-text',
          '--oc-positive',
          '--oc-gridline',
          '--oc-negative',
          '--oc-axis',
          '--oc-text-muted',
          '--oc-font-family',
          '--oc-font-mono',
        ].map((name) => [name, rootToken(svg, name)]),
      ),
    ).toEqual({
      '--oc-text': '#0b6e4f',
      '--oc-positive': '#0b6e4f',
      '--oc-gridline': '#c0c0c0',
      '--oc-negative': 'color-mix(in srgb, #0b6e4f 50%, white)',
      '--oc-axis': '#5a5a5a',
      '--oc-text-muted': '#0b6e4f',
      '--oc-font-family': 'Inter, sans-serif',
      '--oc-font-mono': 'Menlo, monospace',
    });
    // The root rule declares every serialized role; none may still need the page.
    expect(themeText(svg).split('\n')[0]).not.toMatch(/var\(|currentcolor/i);
    expect(theme).toEqual(before);
    expect(live.outerHTML).toBe(markup);
  });

  it.each([
    'svg',
    'png',
  ] as const)('refuses explicit leaves only a page could resolve in %s, naming each pointer', (format) => {
    const { instance } = mount(create);
    const theme = {
      colors: { text: 'var(--brand)', gridline: 'currentColor', axis: 'var(--oc-gridline)' },
      fonts: { family: 'var(--font)' },
    };
    let refusal: unknown;
    try {
      instance.export(format, { embedFonts: false, theme });
    } catch (error) {
      refusal = error;
    }
    expect(refusal).toBeInstanceOf(ExportRequestError);
    const { code, unresolved, message } = refusal as ExportRequestError;
    expect({ code, unresolved, message }).toEqual({
      code: 'UNRESOLVED_PAINT',
      unresolved: [
        { path: '/theme/fonts/family', expression: 'var(--font)' },
        { path: '/theme/colors/text', expression: 'var(--brand)' },
        { path: '/theme/colors/axis', expression: 'var(--oc-gridline)' },
        { path: '/theme/colors/gridline', expression: 'currentColor' },
      ],
      message:
        'Export cannot resolve /theme/fonts/family ("var(--font)"), /theme/colors/text ("var(--brand)"), ' +
        '/theme/colors/axis ("var(--oc-gridline)"), /theme/colors/gridline ("currentColor"): ' +
        'a standalone file has no page CSS. Use a concrete color, a fallback such as var(--brand, #1b7fa3), ' +
        'or a theme role such as var(--oc-text).',
    });
  });

  it('refuses an unknown format before checking readiness, and a destroyed mount as not ready', () => {
    const { instance } = mount(create);
    instance.destroy();
    const refusal = (format: unknown) => {
      try {
        instance.export(format);
      } catch (error) {
        return error instanceof ExportRequestError ? [error.code, error.message] : error;
      }
      return 'no error';
    };
    expect([refusal('pdf'), refusal(Symbol('svg')), refusal('svg')]).toEqual([
      ['UNKNOWN_FORMAT', 'Unsupported export format: pdf'],
      ['UNKNOWN_FORMAT', 'Unsupported export format: symbol'],
      ['NOT_READY', 'Chart is not rendered yet'],
    ]);
  });
});

it('draws bar list tracks in the exported theme text through currentColor', async () => {
  const { instance } = mount(families[1][1], { colors: { text: '#654321' } });
  for (const theme of [undefined, resolveTheme({ colors: { text: '#abcdef' } })]) {
    const svg = await exported(instance, 'svg', { theme });
    expect({
      track: svg.querySelector('.oc-barlist-track')?.getAttribute('fill'),
      color: svg.style.color,
    }).toEqual({ track: 'currentColor', color: 'var(--oc-text)' });
  }
});

it('refuses chart paint only a page could resolve with its pointer, after format and readiness', () => {
  const { instance } = mount(
    (host) =>
      createChart(
        host,
        {
          mark: 'bar',
          animation: false,
          data: rows,
          labels: { color: 'var(--unavailable)' },
          encoding: {
            x: { field: 'name', type: 'nominal' },
            y: { field: 'value', type: 'quantitative' },
          },
        },
        { autoResize: false },
      ) as unknown as Mounted,
  );
  const refusal = (format: unknown) => {
    try {
      instance.export(format);
    } catch (error) {
      if (!(error instanceof ExportRequestError)) return error;
      return { code: error.code, unresolved: error.unresolved, message: error.message };
    }
    return 'no error';
  };
  expect(refusal('pdf')).toEqual({
    code: 'UNKNOWN_FORMAT',
    unresolved: [],
    message: 'Unsupported export format: pdf',
  });
  expect(refusal('svg')).toEqual({
    code: 'UNRESOLVED_PAINT',
    unresolved: [{ path: '/labels/color', expression: 'var(--unavailable)' }],
    message:
      'Static rendering cannot resolve /labels/color ("var(--unavailable)"): a standalone file has no page CSS. ' +
      'Use a concrete color, a fallback such as var(--brand, #1b7fa3), or a theme role such as var(--oc-text).',
  });
  expect(instance.export('csv')).toBe('name,value\nAlpha,10\nBeta,20');
  instance.destroy();
  expect(refusal('svg')).toMatchObject({ code: 'NOT_READY' });
});
