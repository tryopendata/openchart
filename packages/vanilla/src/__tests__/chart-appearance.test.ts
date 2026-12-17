/**
 * One committed chart appearance: publisher CSS, explicit theme options and dark mode reach
 * measurement, layout, SVG and export together, survive every re-render path, and only change
 * when an action is accepted. Publisher values are inline on the mount, because happy-dom
 * resolves custom properties only from an element's own declarations.
 */
import type { ChartLayout, ChartSpec, DesignDiagnostic } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rates, sequence } from '../../../../examples/src/data/chart-sequences';
import { createAutoHeightContainer, createContainer } from '../__test-fixtures__/dom';
import { createFakeObserver, stubPageLayout } from '../__test-fixtures__/visibility';
import { createChart } from '../mount';
import type { ChartInstance, MountOptions } from '../mount-types';
import { chartSequence } from '../sequence';
import { setObserverFactory } from '../visibility';

const bars: ChartSpec = {
  mark: 'bar',
  animation: false,
  chrome: { title: 'Rail passengers returned to both towns' },
  data: [
    { town: 'Brookton', count: 5 },
    { town: 'Milton', count: 9 },
  ],
  encoding: {
    x: { field: 'town', type: 'nominal' },
    y: { field: 'count', type: 'quantitative' },
  },
};
const invalid = { ...bars, mark: 'barr' } as unknown as ChartSpec;

/** Every chart a case mounts, destroyed after the case even when it fails part way. */
const charts: ChartInstance[] = [];
function mountChart(...args: Parameters<typeof createChart>): ChartInstance {
  const chart = createChart(...args);
  charts.push(chart);
  return chart;
}
function destroyCharts() {
  for (const chart of charts.splice(0)) chart.destroy();
}

/** A mount inside a publisher scope, recording every published layout. */
function mount(options: MountOptions = {}, host = createContainer(680, 420)) {
  const scope = document.createElement('section');
  document.body.append(scope);
  scope.append(host);
  host.style.setProperty('--oc-title-size', '30px');
  const published: ChartLayout[] = [];
  const chart = mountChart(host, bars, {
    autoResize: false,
    onLayoutChange: (layout) => published.push(layout),
    ...options,
  });
  return { chart, host, scope, published };
}

/** What a reader sees of the title, and the size the layout reserved for it. */
function title(host: HTMLElement, layout: ChartLayout) {
  const element = host.querySelector<SVGElement>('.oc-title')!;
  return {
    painted: element.style.fontSize,
    ink: element.style.fill,
    laidOut: layout.theme.chrome.title.fontSize,
  };
}

const renders = (host: HTMLElement) => Number(host.dataset.ocRenderGen);

afterEach(() => {
  destroyCharts();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('initial create', () => {
  it('lays out and paints the publisher title size, below an explicit option', () => {
    const { chart, host } = mount();
    expect(title(host, chart.layout)).toMatchObject({ painted: '30px', laidOut: 30 });
    const explicit = mount({ theme: { chrome: { title: { fontSize: 36 } } } });
    expect(title(explicit.host, explicit.chart.layout)).toMatchObject({
      painted: '36px',
      laidOut: 36,
    });
    expect(chart.export('svg')).toMatch(/class="oc-title"/);
    expect(chart.export('svg')).toContain('font-size: 30px');
  });

  it('uses one publisher read for every auto-height sizing pass', () => {
    // Each read sees a larger title, as a stylesheet loading mid-render would produce.
    const reads = ['30px', '44px', '58px', '72px'];
    const computed = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
      const style = computed(element, pseudo);
      return new Proxy(style, {
        get: (target, key) =>
          key === 'getPropertyValue'
            ? (name: string) =>
                name === '--oc-title-size' && (element as HTMLElement).classList.contains('oc-root')
                  ? (reads.shift() ?? '72px')
                  : target.getPropertyValue(name)
            : Reflect.get(target, key),
      });
    });
    const host = createAutoHeightContainer(600);
    const chart = mountChart(host, bars, { autoResize: false });
    vi.restoreAllMocks();
    const control = mountChart(createAutoHeightContainer(600), bars, {
      autoResize: false,
      theme: { chrome: { title: { fontSize: 30 } } },
    });
    expect(title(host, chart.layout)).toMatchObject({ painted: '30px', laidOut: 30 });
    expect(chart.layout.dimensions).toEqual(control.layout.dimensions);
    expect(chart.layout.area).toEqual(control.layout.area);
  });

  it.each([
    'var(--brand, #123456)',
    'var(--unbound)',
  ])('keeps unreadable siblings out of paint resolution for %s', (value) => {
    const diagnostics: DesignDiagnostic[] = [];
    const colors = Object.freeze({
      text: 'var(--brand, #123456)',
      sequential: { blue: [value, '#abcdef'] },
      get axis(): string {
        throw new Error('unreadable axis');
      },
    });
    const { chart } = mount({
      theme: Object.freeze({ colors }),
      onDiagnostic: (issue) => diagnostics.push(issue),
    });
    expect(chart.layout.theme.colors.text).toBe('#123456');
    expect(
      diagnostics.filter((d) => d.code === 'theme.invalid-override').map((d) => d.path),
    ).toEqual(['/options/theme/colors/axis']);
    expect(diagnostics.filter((d) => d.code === 'paint.unresolved').map((d) => d.path)).toEqual(
      value === 'var(--unbound)' ? ['/options/theme/colors/sequential/blue/0'] : [],
    );
    expect(colors.text).toBe('var(--brand, #123456)');
    chart.destroy();
  });

  it('reports an invalid option override once across auto-height passes', () => {
    const diagnostics: DesignDiagnostic[] = [];
    const warnings: string[] = [];
    const theme = { chrome: { title: { fontSize: 'big' } } } as never;
    const chart = mountChart(createAutoHeightContainer(600), bars, {
      autoResize: false,
      theme,
      onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
    });
    mountChart(createAutoHeightContainer(600), bars, {
      autoResize: false,
      theme,
      onWarn: (message) => warnings.push(message),
    });
    const themeIssues = diagnostics.filter(({ code }) => code === 'theme.invalid-override');
    expect(themeIssues).toEqual([
      expect.objectContaining({
        path: '/options/theme/chrome/title/fontSize',
        severity: 'warning',
        status: 'failed',
        viewport: { width: 600, height: chart.layout.dimensions.height },
      }),
    ]);
    expect(warnings.filter((w) => w.includes('/options/theme/chrome/title/fontSize'))).toHaveLength(
      1,
    );
    expect(Number.isFinite(chart.layout.theme.chrome.title.fontSize)).toBe(true);
  });
});

describe('update with appearance', () => {
  it('replaces, keeps when omitted, and clears with an empty object', () => {
    const { chart, host, published } = mount();
    const appearance = {
      theme: { chrome: { title: { fontSize: 40 } } },
      darkMode: 'force' as const,
    };
    chart.update(bars, { appearance });
    expect(title(host, chart.layout)).toMatchObject({ painted: '40px', laidOut: 40 });
    expect(host.classList.contains('oc-dark')).toBe(true);
    chart.update({ ...bars, chrome: { title: 'Second edition' } });
    expect(title(host, chart.layout).laidOut).toBe(40);
    expect(chart.layout.theme.isDark).toBe(true);
    chart.update(bars, { appearance: { theme: { chrome: { title: { color: '#163848' } } } } });
    expect(title(host, chart.layout)).toMatchObject({ ink: '#163848' });
    expect(chart.layout.theme.isDark).toBe(false);
    expect(published.map((layout) => layout.theme.chrome.title.fontSize)).toEqual([40, 40, 30]);
  });

  it.each([
    ['a string', 'dark'],
    ['null', null],
    ['undefined', undefined],
  ])('keeps the current appearance for %s', (_name, value) => {
    const { chart, host } = mount({
      theme: { chrome: { title: { color: '#163848' } } },
      darkMode: 'force',
    });
    expect(() => chart.update(bars, { appearance: value as never })).not.toThrow();
    expect(title(host, chart.layout).ink).toBe('#163848');
    expect(chart.layout.theme.isDark).toBe(true);
  });

  it('falls back to light for an unknown dark mode without throwing', () => {
    const { chart, host } = mount({ darkMode: 'force' });
    chart.update(bars, { appearance: { darkMode: 'sometimes' as never } });
    expect(chart.layout.theme.isDark).toBe(false);
    expect(host.classList.contains('oc-dark')).toBe(false);
  });

  it('keeps the last view when a combined update is rejected, and applies it on retry', () => {
    const { chart, host, published } = mount();
    const before = host.innerHTML;
    const appearance = {
      theme: { chrome: { title: { fontSize: 50 } } },
      darkMode: 'force' as const,
    };
    host.style.setProperty('--oc-title-size', '26px');
    expect(() => chart.update(invalid, { appearance })).toThrow(/barr/);
    expect(host.innerHTML).toBe(before);
    expect(title(host, chart.layout)).toMatchObject({ painted: '30px', laidOut: 30 });
    expect(chart.export('svg')).toContain('font-size: 30px');
    expect(published).toEqual([]);
    // A later reflow takes the new publisher value but none of the rejected options.
    chart.resize();
    expect(title(host, chart.layout)).toMatchObject({ painted: '26px', laidOut: 26 });
    expect(chart.layout.theme.isDark).toBe(false);
    chart.update(bars, { appearance });
    expect(title(host, chart.layout)).toMatchObject({ painted: '50px', laidOut: 50 });
    expect(chart.layout.theme.isDark).toBe(true);
    expect(published.map((layout) => layout.theme.chrome.title.fontSize)).toEqual([26, 50]);
  });
});

describe('refreshTheme', () => {
  it('applies an inline publisher change and publishes the committed layout', () => {
    const { chart, host, published } = mount({
      theme: { chrome: { title: { color: '#163848' } } },
    });
    host.style.setProperty('--oc-title-size', '26px');
    expect(title(host, chart.layout).laidOut).toBe(30);
    chart.refreshTheme();
    expect(title(host, chart.layout)).toMatchObject({
      painted: '26px',
      laidOut: 26,
      ink: '#163848',
    });
    expect(published).toEqual([chart.layout]);
    expect(chart.export('svg')).toContain('font-size: 26px');
  });

  it('does nothing when the publisher has not changed', () => {
    const { chart, host, published } = mount();
    const svg = host.querySelector('svg');
    const generation = renders(host);
    chart.refreshTheme();
    expect(renders(host)).toBe(generation);
    expect(host.querySelector('svg')).toBe(svg);
    expect(published).toEqual([]);
  });

  it('is ignored after destroy and leaves no stamped properties', () => {
    const { chart, host, published } = mount({ theme: { colors: { text: '#163848' } } });
    expect(host.style.getPropertyValue('--oc-text')).toBe('');
    expect(host.style.getPropertyValue('--_oc-text')).toBe('#163848');
    chart.destroy();
    expect(host.style.getPropertyValue('--_oc-text')).toBe('');
    expect(host.style.getPropertyValue('--oc-text')).toBe('');
    expect(host.style.getPropertyValue('--oc-title-size')).toBe('30px');
    host.style.setProperty('--oc-title-size', '26px');
    chart.refreshTheme();
    chart.resize();
    expect(host.innerHTML).toBe('');
    expect(published).toEqual([]);
  });
});

describe('setTheme', () => {
  it('restyles in place and clears an option back to the publisher', () => {
    const { chart, host, published } = mount();
    const svg = host.querySelector('svg');
    chart.setTheme({ theme: { fonts: { family: 'Georgia, serif' } } });
    expect(host.querySelector('svg')).toBe(svg);
    expect(chart.layout.theme.fonts.family).toBe('Georgia, serif');
    chart.setTheme({});
    expect(chart.layout.theme.fonts.family).not.toBe('Georgia, serif');
    expect(title(host, chart.layout).laidOut).toBe(30);
    expect(published.map((layout) => layout.theme.fonts.family)).toEqual([
      'Georgia, serif',
      chart.layout.theme.fonts.family,
    ]);
  });

  it('keeps explicit options through a later refresh', () => {
    const { chart, host } = mount();
    chart.setTheme({ theme: { chrome: { title: { color: '#724216' } } }, darkMode: 'force' });
    host.style.setProperty('--oc-title-size', '28px');
    chart.refreshTheme();
    expect(title(host, chart.layout)).toMatchObject({ laidOut: 28, ink: '#724216' });
    expect(chart.layout.theme.isDark).toBe(true);
  });

  it('clears an authored title back to the publisher value', () => {
    const { chart, host } = mount();
    chart.setTheme({ theme: { chrome: { title: { fontSize: 40 } } } });
    chart.setTheme({});
    expect(title(host, chart.layout)).toMatchObject({ painted: '30px', laidOut: 30 });
  });
});

describe('deferred drag renders', () => {
  const annotated: ChartSpec = {
    mark: 'line',
    animation: false,
    chrome: { title: 'Ridership' },
    data: [
      { date: '2021-01-01', value: 40 },
      { date: '2021-06-01', value: 55 },
    ],
    encoding: {
      x: { field: 'date', type: 'temporal' },
      y: { field: 'value', type: 'quantitative' },
    },
    annotations: [{ type: 'text', x: '2021-01-01', y: 40, text: 'Peak' }],
  };

  function startDrag() {
    const host = createContainer(680, 420);
    host.style.setProperty('--oc-title-size', '30px');
    const published: ChartLayout[] = [];
    const chart = mountChart(host, annotated, {
      autoResize: false,
      interaction: 'edit',
      onEdit: vi.fn(),
      onLayoutChange: (layout) => published.push(layout),
    });
    host
      .querySelector('.oc-annotation-text')!
      .dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 100, clientY: 100 }));
    document.dispatchEvent(
      new MouseEvent('mousemove', { bubbles: true, clientX: 140, clientY: 130 }),
    );
    const end = () =>
      document.dispatchEvent(
        new MouseEvent('mouseup', { bubbles: true, clientX: 140, clientY: 130 }),
      );
    return { chart, host, published, end };
  }

  it('holds a refresh and a restyle until the drag ends, then applies both once', () => {
    const { chart, host, published, end } = startDrag();
    const svg = host.querySelector('svg');
    const generation = renders(host);
    chart.setTheme({ theme: { chrome: { title: { color: '#724216' } } } });
    host.style.setProperty('--oc-title-size', '26px');
    chart.refreshTheme();
    expect(renders(host)).toBe(generation);
    expect(title(host, chart.layout)).toMatchObject({ laidOut: 30 });
    expect(published).toEqual([]);
    end();
    expect(host.querySelector('svg')).toBe(svg);
    expect(title(host, chart.layout)).toMatchObject({
      painted: '26px',
      laidOut: 26,
      ink: '#724216',
    });
    expect(renders(host)).toBe(generation + 1);
    expect(published).toEqual([chart.layout]);
  });

  it('lets an update cancel the drag and carry the held restyle', () => {
    const { chart, host, end } = startDrag();
    chart.setTheme({ theme: { chrome: { title: { color: '#724216' } } } });
    chart.update({ ...annotated, chrome: { title: 'Updated' } });
    expect(title(host, chart.layout).ink).toBe('#724216');
    end();
    expect(title(host, chart.layout).ink).toBe('#724216');
  });
});

describe('entrance', () => {
  let fake: ReturnType<typeof createFakeObserver>;
  let page: ReturnType<typeof stubPageLayout>;
  beforeEach(() => {
    vi.useFakeTimers();
    fake = createFakeObserver();
    setObserverFactory(fake.factory);
    page = stubPageLayout();
  });
  afterEach(() => {
    // Destroy under the fake clock and observer the charts were created with.
    destroyCharts();
    setObserverFactory(null);
    page.mockRestore();
    vi.useRealTimers();
  });

  it('transfers a waiting entrance across recreation, then suppresses a repeat after it plays', () => {
    const host = createContainer(680, 420);
    const spec = { ...bars, animation: true };
    const first = mountChart(host, spec, { autoResize: false });
    const waiting = first.hasEntered();
    expect(waiting).toBe(false);
    first.destroy();
    const second = mountChart(host, spec, { autoResize: false, suppressEntrance: waiting });
    expect(
      host.querySelector<SVGElement>('svg.oc-chart')!.style.getPropertyValue('--oc-play-state'),
    ).toBe('paused');
    fake.fire(host, 1, 400);
    vi.advanceTimersByTime(10_000);
    const played = second.hasEntered();
    expect(played).toBe(true);
    second.destroy();
    const last = mountChart(host, spec, { autoResize: false, suppressEntrance: played });
    expect(host.querySelector('svg.oc-chart.oc-animate')).toBeNull();
    expect(last.hasEntered()).toBe(true);
    last.replayEntrance();
    expect(host.querySelector('svg.oc-chart.oc-animate')).not.toBeNull();
    last.destroy();
  });

  it('keeps a waiting entrance armed through a refresh and never replays a played one', () => {
    const host = createContainer(680, 420);
    host.style.setProperty('--oc-title-size', '30px');
    const chart = mountChart(host, { ...bars, animation: true }, { autoResize: false });
    host.style.setProperty('--oc-title-size', '26px');
    chart.refreshTheme();
    const svg = host.querySelector<SVGElement>('svg.oc-chart')!;
    expect(svg.classList.contains('oc-animate')).toBe(true);
    expect(svg.style.getPropertyValue('--oc-play-state')).toBe('paused');
    expect(title(host, chart.layout).laidOut).toBe(26);
    fake.fire(host, 1, 400);
    vi.advanceTimersByTime(10_000);
    host.style.setProperty('--oc-title-size', '30px');
    chart.refreshTheme();
    expect(host.querySelector('svg.oc-chart')!.classList.contains('oc-animate')).toBe(false);
    expect(title(host, chart.layout).laidOut).toBe(30);
  });
});

describe('automatic refresh', () => {
  it('follows a publisher scope change and stops after destroy', async () => {
    const { chart, host, scope, published } = mount();
    // A live chart in the same scope shows when the next delivery has rendered.
    const { chart: control, host: controlHost } = mount();
    scope.append(controlHost);
    host.style.setProperty('--oc-title-size', '26px');
    scope.dataset.edition = 'evening';
    await vi.waitFor(() => expect(title(host, chart.layout).laidOut).toBe(26));
    expect(published).toEqual([chart.layout]);
    chart.destroy();
    host.style.setProperty('--oc-title-size', '30px');
    controlHost.style.setProperty('--oc-title-size', '22px');
    const controlRenders = renders(controlHost);
    scope.dataset.edition = 'morning';
    await vi.waitFor(() => expect(title(controlHost, control.layout).laidOut).toBe(22));
    expect(renders(controlHost)).toBe(controlRenders + 1);
    expect(host.innerHTML).toBe('');
    expect(published).toHaveLength(1);
  });

  it('follows the publisher on resize', async () => {
    const { chart, host, published } = mount();
    host.style.setProperty('--oc-title-size', '24px');
    chart.resize();
    expect(title(host, chart.layout)).toMatchObject({ painted: '24px', laidOut: 24 });
    expect(published).toEqual([chart.layout]);
  });

  it('ignores a layout listener that is not a function', () => {
    const host = createContainer();
    host.style.setProperty('--oc-title-size', '30px');
    const chart = mountChart(host, bars, {
      autoResize: false,
      onLayoutChange: 'not a function' as never,
    });
    host.style.setProperty('--oc-title-size', '26px');
    expect(() => chart.refreshTheme()).not.toThrow();
    expect(title(host, chart.layout).laidOut).toBe(26);
  });
});

describe('sequence and playback publication', () => {
  it('publishes settled sequence steps only and restyles a bound chart', () => {
    const host = createContainer(640, 420);
    const published: ChartLayout[] = [];
    const chart = mountChart(host, rates(), {
      sequence: chartSequence({ ...sequence(), start: 'manual' }),
      autoResize: false,
      onLayoutChange: (layout) => published.push(layout),
    });
    const control = chart.sequence!;
    control.goTo('zoom');
    expect(published.at(-1)!.marks.length).toBeGreaterThan(0);
    host.style.setProperty('--oc-title-size', '34px');
    const before = published.length;
    chart.refreshTheme();
    expect(published.length).toBe(before + 1);
    expect(published.at(-1)!.theme.chrome.title.fontSize).toBe(34);
    // Mid-motion frames are sampled, not committed.
    control.seek(7500);
    expect(published.length).toBe(before + 1);
    control.goTo('return');
    expect(published.length).toBe(before + 2);
    expect(published.at(-1)!.theme.chrome.title.fontSize).toBe(34);
    expect(chart.sequence).toBe(control);
  });

  it('does not publish playback frames', () => {
    const host = createContainer(640, 420);
    const published: ChartLayout[] = [];
    const chart = mountChart(
      host,
      {
        mark: 'point',
        animation: false,
        data: [2000, 2001, 2002].map((year) => ({
          country: 'Avalon',
          year,
          x: year - 1999,
          y: year - 1990,
        })),
        encoding: {
          x: { field: 'x', type: 'quantitative' },
          y: { field: 'y', type: 'quantitative' },
          key: { field: 'country', type: 'nominal' },
          time: { field: 'year', type: 'temporal' },
        },
      },
      { autoResize: false, onLayoutChange: (layout) => published.push(layout) },
    );
    chart.playback!.seek(0.5);
    chart.playback!.seek(1.5);
    expect(published).toEqual([]);
  });
});

it.each([
  [null, 'Invalid spec:'],
  [4, 'Invalid spec:'],
  [{ layer: [null] }, '/layer/0'],
  [{ layer: [bars], transform: 5 }, '/transform'],
])('keeps preflight theme measurement from masking a malformed draft %j', (draft, path) => {
  const { chart, host } = mount();
  const before = host.innerHTML;
  try {
    expect(() => chart.update(draft as never)).toThrow(path);
    expect(host.innerHTML).toBe(before);
    chart.resize();
    expect(title(host, chart.layout).laidOut).toBe(30);
  } finally {
    chart.destroy();
  }
});

it.each([
  'off',
  'force',
] as const)('keeps publisher rules distinct from tick labels in %s mode', (darkMode) => {
  const host = createContainer(680, 420);
  host.style.setProperty('--oc-axis', '#685556');
  host.style.setProperty('--oc-text-muted', '#246357');
  const { chart } = mount({ darkMode }, host);
  const read = (root: ParentNode) => ({
    rule: root.querySelector('.oc-axis-line')?.getAttribute('stroke'),
    tick: root.querySelector<SVGElement>('.oc-axis-tick')?.style.fill,
  });
  const verify = (rule: string, tick: string) => {
    const saved = new DOMParser().parseFromString(chart.export('svg'), 'image/svg+xml');
    expect(read(host)).toEqual({ rule, tick });
    expect(read(saved)).toEqual({ rule, tick });
  };
  verify('#685556', '#246357');
  chart.setTheme({ darkMode, theme: { colors: { hairline: '#974512', axis: '#182934' } } });
  verify('#974512', '#182934');
  chart.setTheme({ darkMode });
  verify('#685556', '#246357');
  chart.destroy();
});
