/**
 * Appearance and rejection through every React family component.
 *
 * Each case renders the real component the way an app would (fresh inline objects on every
 * render) and checks what a reader sees: the title, the theme's text color, dark mode, the
 * focused element or playback time, and supported exports.
 */
import type { DesignDiagnostic, ThemeConfig, VizSpec } from '@opendata-ai/openchart-core';
import {
  composeMountTheme,
  createBarList,
  createChart,
  createGeoMap,
  createGraph,
  createRace,
  createSankey,
  createTable,
  createTileMap,
} from '@opendata-ai/openchart-vanilla';
import { act, render } from '@testing-library/react';
import { type CSSProperties, createRef, type ReactElement, type Ref } from 'react';
import { describe, expect, it } from 'vitest';
import fixtures from '../../../../scripts/verification/inputs.json';
import { BarList } from '../BarList';
import { Chart } from '../Chart';
import { DataTable } from '../DataTable';
import { GeoMap } from '../GeoMap';
import { Graph } from '../Graph';
import { Race } from '../Race';
import { Sankey } from '../Sankey';
import { VizThemeProvider } from '../ThemeContext';
import { TileMap } from '../TileMap';

const INK = '#123456';
const NEXT_INK = '#654321';
const OTHER_INK = '#0a0b0c';

type Instance = {
  export?: (format: 'svg' | 'csv') => unknown;
  seek?: (t: number) => void;
  getState?: () => { t: number };
};
type Handle = { readonly instance: unknown };
type Props = {
  spec: VizSpec;
  theme?: ThemeConfig;
  darkMode?: 'off' | 'force';
  onInvalidSpec?: (error: Error) => void;
  onWarn?: (message: string) => void;
  onDiagnostic?: (diagnostic: DesignDiagnostic) => void;
  style?: CSSProperties;
};
type Family = {
  name: string;
  kind: string;
  view: (props: Props, ref: Ref<Handle>) => ReactElement;
  /** The export a reader could take away, or undefined where the family has none here. */
  exported?: (instance: Instance) => Promise<string>;
};

const asSvg = async (instance: Instance) => String(await instance.export!('svg'));

// biome-ignore-start lint/suspicious/noExplicitAny: each family takes its own spec type
const families: Family[] = [
  {
    name: 'Chart',
    kind: 'chart',
    view: (p, r) => <Chart ref={r as any} {...(p as any)} />,
    exported: asSvg,
  },
  {
    name: 'DataTable',
    kind: 'table',
    view: (p, r) => <DataTable ref={r as any} {...(p as any)} />,
    exported: asSvg,
  },
  { name: 'Graph', kind: 'graph', view: (p, r) => <Graph ref={r as any} {...(p as any)} /> },
  {
    name: 'Sankey',
    kind: 'sankey',
    view: (p, r) => <Sankey ref={r as any} {...(p as any)} />,
    exported: asSvg,
  },
  {
    name: 'TileMap',
    kind: 'tilemap',
    view: (p, r) => <TileMap ref={r as any} {...(p as any)} />,
    exported: asSvg,
  },
  {
    name: 'BarList',
    kind: 'barlist',
    view: (p, r) => <BarList ref={r as any} {...(p as any)} />,
    exported: asSvg,
  },
  {
    name: 'GeoMap',
    kind: 'map',
    view: (p, r) => <GeoMap ref={r as any} {...(p as any)} />,
    exported: asSvg,
  },
  { name: 'Race', kind: 'race', view: (p, r) => <Race ref={r as any} {...(p as any)} /> },
];

/** Each family's vanilla mount, to compare what the adapter reports with vanilla's own. */
const create: Record<string, (host: HTMLElement, spec: any, options: any) => unknown> = {
  chart: createChart,
  table: createTable,
  graph: createGraph,
  sankey: createSankey,
  tilemap: createTileMap,
  barlist: createBarList,
  map: createGeoMap,
  race: createRace,
};

// biome-ignore-end lint/suspicious/noExplicitAny: each family takes its own spec type

function fixture(kind: string, title: string): VizSpec {
  const row = fixtures.find(
    ({ spec }) => ('type' in spec ? spec.type : 'layer' in spec ? 'layer' : 'chart') === kind,
  );
  if (!row) throw new Error(`Missing verification input for ${kind}`);
  return {
    ...row.spec,
    chrome: { ...row.spec.chrome, title },
    animation: false,
  } as unknown as VizSpec;
}

/** The same document with a locale of the wrong type, which strict validation rejects. */
function rejected(kind: string, title: string): VizSpec {
  return { ...fixture(kind, title), locale: 5 } as unknown as VizSpec;
}

const ink = (color: string): ThemeConfig => ({ colors: { text: color } });
/** A text color of the wrong type, which the shared theme checks drop with a warning. */
const malformedInk = (value: number | string): ThemeConfig =>
  ({ colors: { text: value } }) as unknown as ThemeConfig;

function mount(family: Family, props: Props) {
  const ref = createRef<Handle>();
  const view = render(family.view(props, ref));
  return {
    ...view,
    instance: () => ref.current?.instance as Instance | undefined,
    html: () => view.container.innerHTML.toLowerCase(),
    text: () => view.container.textContent ?? '',
    dark: () => view.container.querySelector('.oc-dark') !== null,
    update: (next: Props) => view.rerender(family.view(next, ref)),
  };
}

type Mounted = ReturnType<typeof mount>;

/**
 * Captures what the reader is doing: the focused element, or a race's playhead. Returns a
 * check that the same reader state is still there.
 */
function holdReaderState(family: Family, view: Mounted): () => void {
  const race = view.instance();
  if (family.kind === 'race' && race?.seek) {
    act(() => race.seek!(1.5));
    const t = race.getState!().t;
    return () => expect(view.instance()!.getState!().t).toBe(t);
  }
  const target = view.container.querySelector<HTMLElement>('[tabindex]');
  if (!target) throw new Error(`${family.name} rendered nothing focusable`);
  act(() => target.focus());
  const identity = (el: Element | null) =>
    el &&
    `${el.tagName}|${el.getAttribute('aria-label') ?? ''}|${el.getAttribute('data-key') ?? ''}`;
  const before = identity(document.activeElement);
  return () => {
    expect(view.container.contains(document.activeElement)).toBe(true);
    expect(identity(document.activeElement)).toBe(before);
  };
}

/**
 * Focuses the first keyboard stop and returns a check that the same control still holds
 * focus inside the figure. A restyle may redraw the control, so compare what it is.
 */
function holdFocus(container: HTMLElement): () => void {
  const target = container.querySelector<HTMLElement>('[tabindex], button');
  if (!target) throw new Error('Nothing focusable rendered');
  act(() => target.focus());
  const identity = (el: Element | null) => el && `${el.tagName}|${el.getAttribute('aria-label')}`;
  const before = identity(target);
  return () => {
    expect(container.contains(document.activeElement)).toBe(true);
    expect(identity(document.activeElement)).toBe(before);
  };
}

describe.each(families)('$name', (family) => {
  const { kind } = family;

  it('keeps the drawing for an equivalent inline spec and theme', () => {
    const view = mount(family, { spec: fixture(kind, 'Steady title'), theme: ink(INK) });
    const instance = view.instance();
    const root = view.container.firstElementChild?.firstElementChild;
    expect(view.text()).toContain('Steady title');

    view.update({ spec: structuredClone(fixture(kind, 'Steady title')), theme: ink(INK) });
    expect(view.instance()).toBe(instance);
    expect(view.container.firstElementChild?.firstElementChild).toBe(root);
    expect(view.html()).toContain(INK);
  });

  it('restyles in place for a changed provider and keeps reader state', () => {
    const tree = (theme: ThemeConfig, darkMode: 'off' | 'force', local?: 'off') => (
      <VizThemeProvider theme={theme} darkMode={darkMode}>
        {family.view({ spec: fixture(kind, 'Provider title'), darkMode: local }, ref)}
      </VizThemeProvider>
    );
    const ref = createRef<Handle>();
    const view = render(tree(ink(INK), 'off'));
    const instance = ref.current?.instance;
    const mounted = { ...view, instance: () => ref.current?.instance as Instance };
    const stillReading = holdReaderState(family, mounted as unknown as Mounted);
    expect(view.container.innerHTML.toLowerCase()).toContain(INK);

    view.rerender(tree(ink(NEXT_INK), 'force'));
    expect(ref.current?.instance).toBe(instance);
    expect(view.container.innerHTML.toLowerCase()).toContain(NEXT_INK);
    expect(view.container.innerHTML.toLowerCase()).not.toContain(INK);
    expect(view.container.querySelector('.oc-dark')).not.toBeNull();
    stillReading();

    // A component's own mode wins over the provider's.
    view.rerender(tree(ink(NEXT_INK), 'force', 'off'));
    expect(view.container.querySelector('.oc-dark')).toBeNull();
  });

  it('rejects a combined edit atomically, restyles the held draft, then commits a retry', async () => {
    const reports: string[] = [];
    const onInvalidSpec = (error: Error) => reports.push(error.message);
    const view = mount(family, {
      spec: fixture(kind, 'Accepted title'),
      theme: ink(INK),
      onInvalidSpec,
    });
    const instance = view.instance();
    const exported = family.exported && (await family.exported(instance!));

    view.update({ spec: rejected(kind, 'Refused title'), theme: ink(NEXT_INK), onInvalidSpec });
    expect(reports).toHaveLength(1);
    expect(reports[0]).toContain('/locale');
    expect(view.text()).toContain('Accepted title');
    expect(view.text()).not.toContain('Refused title');
    // The refused appearance never paints the accepted geometry.
    expect(view.html()).toContain(INK);
    expect(view.html()).not.toContain(NEXT_INK);
    expect(view.instance()).toBe(instance);
    if (family.exported) {
      const held = await family.exported(view.instance()!);
      expect(held).toContain('Accepted title');
      expect(held).not.toContain('Refused title');
      expect(exported).toContain('Accepted title');
    }

    // Only the theme moves on: the held draft is not reported again.
    view.update({ spec: rejected(kind, 'Refused title'), theme: ink(OTHER_INK), onInvalidSpec });
    expect(reports).toHaveLength(1);
    expect(view.html()).toContain(OTHER_INK);
    expect(view.text()).toContain('Accepted title');

    view.update({ spec: fixture(kind, 'Retried title'), theme: ink(NEXT_INK), onInvalidSpec });
    expect(reports).toHaveLength(1);
    expect(view.text()).toContain('Retried title');
    expect(view.html()).toContain(NEXT_INK);
    expect(view.instance()).toBe(instance);
    if (family.exported) expect(await family.exported(view.instance()!)).toContain('Retried title');
  });

  it('uses the provider value for a malformed component leaf and reports its path', () => {
    const diagnostics: DesignDiagnostic[] = [];
    const warnings: string[] = [];
    const onWarn = (message: string) => warnings.push(message);
    const tree = (theme: ThemeConfig, onDiagnostic?: (d: DesignDiagnostic) => void) => (
      <VizThemeProvider theme={ink(INK)}>
        {family.view({ spec: fixture(kind, 'Checked title'), theme, onWarn, onDiagnostic }, ref)}
      </VizThemeProvider>
    );
    const ref = createRef<Handle>();
    const view = render(tree(malformedInk(42)));
    expect(view.container.innerHTML.toLowerCase()).toContain(INK);
    // Without a structured listener the warning falls back to onWarn.
    expect(warnings.some((w) => w.includes('/component/theme/colors/text'))).toBe(true);
    expect(diagnostics).toEqual([]);

    // A listener supplied later takes over from the string warning. The mount reports a
    // repeated issue once, so the later draft carries a different problem at the same leaf.
    warnings.length = 0;
    view.rerender(tree(malformedInk(''), (d) => diagnostics.push(d)));
    expect(diagnostics.map((d) => d.path)).toContain('/component/theme/colors/text');
    expect(warnings).toEqual([]);
    expect(view.container.innerHTML.toLowerCase()).toContain(INK);
  });

  it('drops a malformed provider leaf and warns with its path', () => {
    const warnings: string[] = [];
    const tree = (provider: ThemeConfig) => (
      <VizThemeProvider theme={provider}>
        {family.view(
          { spec: fixture(kind, 'Default title'), onWarn: (m) => warnings.push(m) },
          createRef<Handle>(),
        )}
      </VizThemeProvider>
    );
    const view = render(tree(malformedInk(42)));
    expect(view.container.textContent).toContain('Default title');
    expect(warnings.some((w) => w.includes('/provider/theme/colors/text'))).toBe(true);
  });

  it('keeps the figure and reader state while diagnostic handlers come and go', () => {
    const warnings: string[] = [];
    const first: DesignDiagnostic[] = [];
    const second: DesignDiagnostic[] = [];
    const onWarn = (message: string) => warnings.push(message);
    const ref = createRef<Handle>();
    // Each step breaks one more theme leaf, so every step has a new report to route.
    const tree = (theme: Record<string, unknown>, onDiagnostic?: (d: DesignDiagnostic) => void) =>
      family.view(
        { spec: fixture(kind, 'Handler title'), theme: theme as ThemeConfig, onWarn, onDiagnostic },
        ref,
      );
    const reached = (list: DesignDiagnostic[], path: string) =>
      list.filter((d) => d.path === path).length;
    const warned = (path: string) => warnings.filter((w) => w.includes(path)).length;
    const TEXT = '/component/theme/colors/text';
    const TITLE = '/component/theme/fonts/sizes/title';
    const SUBTITLE = '/component/theme/fonts/sizes/subtitle';
    const SOURCE = '/component/theme/fonts/sizes/source';

    const view = render(tree({ colors: { text: 42 } }));
    const mounted = { ...view, instance: () => ref.current?.instance as Instance };
    const stillReading = holdReaderState(family, mounted as unknown as Mounted);
    // A race carries its playhead into a replacement, so also hold keyboard focus there.
    const stillFocused = kind === 'race' ? holdFocus(view.container) : () => {};
    expect(warned(TEXT)).toBe(1);

    const titled = { colors: { text: 42 }, fonts: { sizes: { title: 'big' } } };
    view.rerender(tree(titled, (d) => first.push(d)));
    expect(reached(first, TITLE)).toBe(1);
    expect(warned(TITLE)).toBe(0);
    stillReading();
    stillFocused();

    const subtitled = { ...titled, fonts: { sizes: { title: 'big', subtitle: -4 } } };
    view.rerender(tree(subtitled, (d) => second.push(d)));
    expect(reached(second, SUBTITLE)).toBe(1);
    expect(reached(first, SUBTITLE)).toBe(0);
    expect(warned(SUBTITLE)).toBe(0);
    stillReading();
    stillFocused();

    view.rerender(
      tree({ ...titled, fonts: { sizes: { title: 'big', subtitle: -4, source: 'x' } } }),
    );
    expect(warned(SOURCE)).toBe(1);
    expect(reached(first, SOURCE) + reached(second, SOURCE)).toBe(0);
    stillReading();
    stillFocused();
  });

  it('warns with the text vanilla writes when no structured listener is installed', () => {
    const provider = malformedInk(42);
    const local = { fonts: { sizes: { subtitle: -4 } } } as unknown as ThemeConfig;
    // A spec color the engine can only compute in a browser falls back headlessly.
    const spec = {
      ...fixture(kind, 'Warning title'),
      theme: { colors: { gridline: 'color-mix(in srgb, var(--missing) 50%, red)' } },
    } as unknown as VizSpec;
    const publisher = { '--oc-title-weight': 'heavy' } as CSSProperties;

    const direct: string[] = [];
    const host = document.createElement('div');
    host.style.setProperty('--oc-title-weight', 'heavy');
    document.body.append(host);
    create[kind](host, spec, {
      theme: composeMountTheme(provider, local),
      onWarn: (message: string) => direct.push(message),
    });

    const warnings: string[] = [];
    render(
      <VizThemeProvider theme={provider}>
        {family.view(
          { spec, theme: local, style: publisher, onWarn: (message) => warnings.push(message) },
          createRef<Handle>(),
        )}
      </VizThemeProvider>,
    );
    expect(direct.some((w) => w.includes('/hostTheme/--oc-title-weight'))).toBe(true);
    expect(direct.some((w) => w.includes('/provider/theme/colors/text'))).toBe(true);
    expect(warnings).toEqual(direct);
    host.remove();
  });
});
