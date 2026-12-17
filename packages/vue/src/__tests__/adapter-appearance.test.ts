/**
 * The shared adapter contract through every Vue component.
 *
 * Each family mounts a real corpus spec inside a VizThemeProvider and is driven the way an
 * app drives it: fresh inline objects on every render, provider changes, a rejected edit
 * that combines a spec typo with a theme change, a corrected retry, and a restyle while the
 * rejected draft is still on the prop. Assertions read what the reader sees (title text and
 * size, dark surface, focus or equivalent reader state), the errors Vue's handler receives
 * and the instance's own export.
 */
import type { CompileOptions, DesignDiagnostic, ThemeConfig } from '@opendata-ai/openchart-core';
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
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, onTestFinished } from 'vitest';
import { type Component, createSSRApp, defineComponent, h, reactive, ref } from 'vue';
import { renderToString } from 'vue/server-renderer';
import fixtures from '../../../../scripts/verification/inputs.json';
import {
  createFakeObserver,
  stubPageLayout,
} from '../../../vanilla/src/__test-fixtures__/visibility';
import { setObserverFactory } from '../../../vanilla/src/visibility';
import { BarList } from '../BarList';
import { Chart } from '../Chart';
import { DataTable } from '../DataTable';
import { GeoMap } from '../GeoMap';
import { Graph } from '../Graph';
import { Race } from '../Race';
import { Sankey } from '../Sankey';
import { VizThemeProvider } from '../ThemeProvider';
import { TileMap } from '../TileMap';

const ACCEPTED = 'Accepted headline';
const REJECTED = 'Headline from the rejected draft';
const RETRIED = 'Headline from the corrected retry';

type Spec = Record<string, unknown> & { chrome?: Record<string, unknown> };
type Exporter = { export?: (format: 'svg') => string | Promise<string> };
type ChildHandle = { instance: (Exporter & Record<string, unknown>) | null };

function corpusSpec(id: string, title: string): Spec {
  const row = (fixtures as unknown as Array<{ id: string; spec: Spec }>).find((r) => r.id === id);
  if (!row) throw new Error(`Verification input "${id}" is missing from inputs.json`);
  const spec = structuredClone(row.spec);
  return { ...spec, chrome: { ...spec.chrome, title } };
}

/** A strict-grammar mistake every family rejects: a misspelled chrome key. */
function misspelled(spec: Spec, title: string): Spec {
  return { ...spec, chrome: { ...spec.chrome, title, subtitel: 'typo' } };
}

/** The drawn title size: an SVG title's own style, or an HTML title's scope variable. */
function titleSize(root: Element): string | null {
  const title = root.querySelector<HTMLElement | SVGElement>('.oc-title, .oc-table-title');
  if (!title) return null;
  if (title instanceof SVGElement) return title.style.fontSize;
  const scope = title.closest<HTMLElement>('[style*="--_oc-title-size"]');
  return scope?.style.getPropertyValue('--_oc-title-size').trim() ?? null;
}

function titleText(root: Element): string | null {
  return root.querySelector('.oc-title, .oc-table-title')?.textContent ?? null;
}

/** Focus the second keyboard-navigable mark, as a reader arrowing through would. */
function focusSecondMark(root: HTMLElement) {
  const marks = root.querySelectorAll<HTMLElement>('[data-navigation-key]');
  if (marks.length < 2) throw new Error('The family rendered fewer than two navigable marks');
  marks[1].focus();
  return () => document.activeElement?.getAttribute('data-navigation-key') ?? null;
}

/** Focus the chart and step to the second mark. */
function focusChartMark(root: HTMLElement) {
  const host = root.querySelector<HTMLElement>('.oc-root') ?? root;
  host.focus();
  host.dispatchEvent(new FocusEvent('focus'));
  host.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  return () => root.querySelector('.oc-mark-focused')?.getAttribute('data-key') ?? null;
}

/** Sort by a column and move the focused cell down a row. */
function sortAndFocusTable(root: HTMLElement) {
  root.querySelector<HTMLElement>('[data-sort-column="population"]')?.click();
  const body = root.querySelector<HTMLElement>('tbody');
  body?.focus();
  body?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  return () => ({
    sort: root.querySelector('th[data-column="population"]')?.getAttribute('aria-sort'),
    focusedCell: root.querySelector('.oc-table-cell-focus')?.textContent ?? null,
  });
}

interface FamilyCase {
  name: string;
  component: Component;
  spec: (title: string) => Spec;
  /** Puts the reader somewhere and returns a reading of that state. */
  engage: (root: HTMLElement, child: ChildHandle) => () => unknown;
  /** Whether the instance exports SVG. */
  exportsSvg: boolean;
  /** Whether the mount has an entrance the binding hands to a replacement. */
  entrance: boolean;
  /** The family's vanilla mount, to compare what the adapter reports with vanilla's own. */
  // biome-ignore lint/suspicious/noExplicitAny: each family takes its own spec and options
  create: (host: HTMLElement, spec: any, options: any) => unknown;
}

/**
 * Focuses the first keyboard stop and returns a reading of whether the same control still
 * holds focus inside the figure. A restyle may redraw the control, so compare what it is.
 */
function holdFocus(root: HTMLElement): () => boolean {
  const target = root.querySelector<HTMLElement>('[tabindex], button');
  if (!target) throw new Error('Nothing focusable rendered');
  target.focus();
  const identity = (el: Element | null) => el && `${el.tagName}|${el.getAttribute('aria-label')}`;
  const before = identity(target);
  return () => root.contains(document.activeElement) && identity(document.activeElement) === before;
}

const families: FamilyCase[] = [
  {
    name: 'Chart',
    component: Chart,
    create: createChart,
    spec: (title) => ({ ...corpusSpec('comparison/bar-basic', title), animation: false }),
    engage: focusChartMark,
    exportsSvg: true,
    entrance: true,
  },
  {
    name: 'DataTable',
    component: DataTable,
    create: createTable,
    spec: (title) => ({ ...corpusSpec('tables/basic', title), animation: false }),
    engage: sortAndFocusTable,
    exportsSvg: true,
    entrance: true,
  },
  {
    name: 'Graph',
    component: Graph,
    create: createGraph,
    spec: (title) => corpusSpec('flow/graph-basic', title),
    engage: (_root, child) => {
      const graph = child.instance as unknown as {
        selectNode: (id: string) => void;
        getSelectedNodes: () => string[];
      };
      const [first] = (corpusSpec('flow/graph-basic', '').nodes as Array<{ id: string }>) ?? [];
      graph.selectNode(first.id);
      return () => (child.instance as unknown as typeof graph).getSelectedNodes();
    },
    exportsSvg: false,
    entrance: false,
  },
  {
    name: 'Sankey',
    component: Sankey,
    create: createSankey,
    spec: (title) => ({ ...corpusSpec('flow/sankey-basic', title), animation: false }),
    engage: focusSecondMark,
    exportsSvg: true,
    entrance: true,
  },
  {
    name: 'BarList',
    component: BarList,
    create: createBarList,
    spec: (title) => ({ ...corpusSpec('comparison/barlist-groups', title), animation: false }),
    engage: focusSecondMark,
    exportsSvg: true,
    entrance: true,
  },
  {
    name: 'TileMap',
    component: TileMap,
    create: createTileMap,
    spec: (title) => ({ ...corpusSpec('maps/tile-basic', title), animation: false }),
    engage: focusSecondMark,
    exportsSvg: true,
    entrance: true,
  },
  {
    name: 'GeoMap',
    component: GeoMap,
    create: createGeoMap,
    spec: (title) => ({ ...corpusSpec('maps/choropleth-basic', title), animation: false }),
    engage: focusSecondMark,
    exportsSvg: true,
    entrance: true,
  },
  {
    name: 'Race',
    component: Race,
    create: createRace,
    spec: (title) => corpusSpec('change-over-time/race', title),
    engage: (_root, child) => {
      const race = child.instance as unknown as {
        seek: (t: number) => void;
        getState: () => { time: number };
      };
      race.seek(0.4);
      return () => (child.instance as unknown as typeof race).getState().time;
    },
    // Race exports GIF only.
    exportsSvg: false,
    entrance: false,
  },
];

const SIZE_31: ThemeConfig = { fonts: { sizes: { title: 31 } } };
const SIZE_37: ThemeConfig = { fonts: { sizes: { title: 37 } } };

interface Harness {
  root: HTMLElement;
  child: ChildHandle;
  props: Record<string, unknown>;
  provider: { theme?: ThemeConfig; darkMode?: 'off' | 'force' };
  errors: unknown[];
}

/** Mount one family under a provider, with reactive props an app would re-render. */
async function mountFamily(
  family: FamilyCase,
  props: Record<string, unknown>,
  provider: Harness['provider'] = {},
): Promise<Harness & { unmount: () => void }> {
  const reactiveProps = reactive({ ...props });
  const reactiveProvider = reactive({ ...provider });
  const child = ref<ChildHandle | null>(null);
  const errors: unknown[] = [];
  const Host = defineComponent({
    setup: () => () =>
      h(
        VizThemeProvider,
        { theme: reactiveProvider.theme, darkMode: reactiveProvider.darkMode },
        () => h(family.component, { ...reactiveProps, ref: child }),
      ),
  });
  const view = mount(Host, {
    attachTo: document.body,
    global: { config: { errorHandler: (error) => errors.push(error) } },
  });
  await flushPromises();
  return {
    root: view.element as HTMLElement,
    get child() {
      if (!child.value) throw new Error(`${family.name} did not mount`);
      return child.value;
    },
    props: reactiveProps,
    provider: reactiveProvider,
    errors,
    unmount: () => view.unmount(),
  };
}

async function exportedSvg(child: ChildHandle): Promise<string> {
  const exporter = child.instance?.export;
  if (!exporter) throw new Error('The instance has no export');
  return Promise.resolve(exporter.call(child.instance, 'svg'));
}

afterEach(() => {
  document.body.replaceChildren();
});

describe.each(families)('$name under the adapter contract', (family) => {
  it('keeps the instance and its drawing for an equivalent inline spec and theme', async () => {
    const view = await mountFamily(family, { spec: family.spec(ACCEPTED), theme: SIZE_31 });
    const instance = view.child.instance;
    const title = view.root.querySelector('.oc-title, .oc-table-title');
    expect(titleSize(view.root)).toBe('31px');

    view.props.spec = family.spec(ACCEPTED);
    view.props.theme = structuredClone(SIZE_31);
    await flushPromises();

    expect(view.child.instance).toBe(instance);
    expect(view.root.querySelector('.oc-title, .oc-table-title')).toBe(title);
    expect(view.errors).toEqual([]);
    view.unmount();
  });

  it('restyles in place when the provider changes, keeping reader state', async () => {
    const view = await mountFamily(family, { spec: family.spec(ACCEPTED) }, { theme: SIZE_31 });
    const instance = view.child.instance;
    const readState = family.engage(view.root, view.child);
    const engaged = readState();
    expect(titleSize(view.root)).toBe('31px');

    view.provider.theme = SIZE_37;
    view.provider.darkMode = 'force';
    await flushPromises();

    expect(view.child.instance).toBe(instance);
    expect(titleSize(view.root)).toBe('37px');
    expect(view.root.querySelector('.oc-dark')).not.toBeNull();
    expect(readState()).toEqual(engaged);
    view.unmount();
  });

  it('keeps both accepted inputs after a rejected combined edit, then applies the corrected retry', async () => {
    const view = await mountFamily(family, { spec: family.spec(ACCEPTED), theme: SIZE_31 });
    const instance = view.child.instance;
    const readState = family.engage(view.root, view.child);
    const engaged = readState();

    view.props.spec = misspelled(family.spec(ACCEPTED), REJECTED);
    view.props.theme = SIZE_37;
    await flushPromises();

    expect(view.errors).toHaveLength(1);
    expect((view.errors[0] as Error).message).toContain('/chrome/subtitel');
    expect(titleText(view.root)).toBe(ACCEPTED);
    expect(titleSize(view.root)).toBe('31px');
    expect(readState()).toEqual(engaged);
    if (family.exportsSvg) {
      const svg = await exportedSvg(view.child);
      expect(svg).toContain(ACCEPTED);
      expect(svg).not.toContain(REJECTED);
    }

    view.props.spec = family.spec(RETRIED);
    await flushPromises();

    expect(view.errors).toHaveLength(1);
    expect(view.child.instance).toBe(instance);
    expect(titleText(view.root)).toBe(RETRIED);
    expect(titleSize(view.root)).toBe('37px');
    if (family.exportsSvg) expect(await exportedSvg(view.child)).toContain(RETRIED);
    view.unmount();
  });

  it('restyles the accepted view while a rejected draft is held, without reporting it again', async () => {
    const view = await mountFamily(family, { spec: family.spec(ACCEPTED), theme: SIZE_31 });
    const invalid = misspelled(family.spec(ACCEPTED), REJECTED);
    view.props.spec = invalid;
    await flushPromises();
    expect(view.errors).toHaveLength(1);

    view.props.theme = SIZE_37;
    await flushPromises();

    expect(view.errors).toHaveLength(1);
    expect(titleText(view.root)).toBe(ACCEPTED);
    expect(titleSize(view.root)).toBe('37px');
    view.unmount();
  });

  it('falls back per leaf for malformed provider and component themes and reports both paths', async () => {
    const diagnostics: DesignDiagnostic[] = [];
    const onDiagnostic: CompileOptions['onDiagnostic'] = (diagnostic) =>
      diagnostics.push(diagnostic);
    const view = await mountFamily(
      family,
      {
        spec: family.spec(ACCEPTED),
        theme: { fonts: { sizes: { title: 'huge' } } } as unknown as ThemeConfig,
        onDiagnostic,
      },
      { theme: { fonts: { sizes: { title: 33, subtitle: -4 } } } },
    );

    expect(titleSize(view.root)).toBe('33px');
    const paths = diagnostics.map((diagnostic) => diagnostic.path);
    expect(paths).toContain('/component/theme/fonts/sizes/title');
    expect(paths).toContain('/provider/theme/fonts/sizes/subtitle');
    view.unmount();
  });

  it('keeps the figure and reader state while diagnostic handlers come and go', async () => {
    const warnings: string[] = [];
    const first: DesignDiagnostic[] = [];
    const second: DesignDiagnostic[] = [];
    const reached = (list: DesignDiagnostic[], path: string) =>
      list.filter((d) => d.path === path).length;
    const warned = (path: string) => warnings.filter((w) => w.includes(path)).length;
    // Each step breaks one more leaf, so every step has a new report to route.
    const theme = (sizes: Record<string, unknown>) => ({ fonts: { sizes } }) as never;
    const view = await mountFamily(family, {
      spec: family.spec(ACCEPTED),
      theme: theme({ title: 'huge' }),
      onWarn: (message: string) => warnings.push(message),
    });
    const readState = family.engage(view.root, view.child);
    const engaged = readState();
    // A race carries its playhead into a replacement, so also hold keyboard focus there.
    const focused = family.name === 'Race' ? holdFocus(view.root) : () => true;
    const unchanged = () => {
      expect(readState()).toEqual(engaged);
      expect(focused()).toBe(true);
    };
    expect(warned('/component/theme/fonts/sizes/title')).toBe(1);

    view.props.onDiagnostic = (diagnostic: DesignDiagnostic) => first.push(diagnostic);
    view.props.theme = theme({ title: 'huge', subtitle: -4 });
    await flushPromises();
    expect(reached(first, '/component/theme/fonts/sizes/subtitle')).toBe(1);
    expect(warned('/component/theme/fonts/sizes/subtitle')).toBe(0);
    unchanged();

    view.props.onDiagnostic = (diagnostic: DesignDiagnostic) => second.push(diagnostic);
    view.props.theme = theme({ title: 'huge', subtitle: -4, source: 'x' });
    await flushPromises();
    expect(reached(second, '/component/theme/fonts/sizes/source')).toBe(1);
    expect(reached(first, '/component/theme/fonts/sizes/source')).toBe(0);
    unchanged();

    view.props.onDiagnostic = undefined;
    view.props.theme = theme({ title: 'huge', subtitle: -4, source: 'x', axisTick: 0 });
    await flushPromises();
    expect(warned('/component/theme/fonts/sizes/axisTick')).toBe(1);
    expect(reached(second, '/component/theme/fonts/sizes/axisTick')).toBe(0);
    unchanged();
    expect(view.errors).toEqual([]);
    view.unmount();
  });

  it('warns with the text vanilla writes when no structured listener is installed', async () => {
    const provider = { colors: { text: 42 } } as unknown as ThemeConfig;
    const local = { fonts: { sizes: { subtitle: -4 } } } as unknown as ThemeConfig;
    // A spec color the engine can only compute in a browser falls back headlessly.
    const spec = {
      ...family.spec(ACCEPTED),
      theme: { colors: { gridline: 'color-mix(in srgb, var(--missing) 50%, red)' } },
    };

    const direct: string[] = [];
    const host = document.createElement('div');
    host.style.setProperty('--oc-title-weight', 'heavy');
    document.body.append(host);
    family.create(host, spec, {
      theme: composeMountTheme(provider, local),
      onWarn: (message: string) => direct.push(message),
    });

    const warnings: string[] = [];
    const view = await mountFamily(
      family,
      {
        spec,
        theme: local,
        style: { '--oc-title-weight': 'heavy' },
        onWarn: (message: string) => warnings.push(message),
      },
      { theme: provider },
    );
    expect(direct.some((w) => w.includes('/hostTheme/--oc-title-weight'))).toBe(true);
    expect(direct.some((w) => w.includes('/provider/theme/colors/text'))).toBe(true);
    expect(warnings).toEqual(direct);
    view.unmount();
  });

  it('applies an edit made in place to a reactive spec', async () => {
    const view = await mountFamily(family, { spec: family.spec(ACCEPTED) });
    const instance = view.child.instance;
    (view.props.spec as Spec).chrome!.title = RETRIED;
    await flushPromises();

    expect(view.child.instance).toBe(instance);
    expect(titleText(view.root)).toBe(RETRIED);
    view.unmount();
  });

  it('renders its root on the server without mounting a figure', async () => {
    const app = createSSRApp({
      render: () =>
        h(VizThemeProvider, { theme: SIZE_31 }, () =>
          h(family.component, { spec: family.spec(ACCEPTED), theme: SIZE_37 }),
        ),
    });
    const html = await renderToString(app);
    expect(html).toMatch(/<div class="[^"]*oc-[a-z-]*root[^"]*"/);
    expect(html).not.toContain(ACCEPTED);
  });

  it('destroys the rendered output on unmount', async () => {
    const view = await mountFamily(family, { spec: family.spec(ACCEPTED) });
    const root = view.root;
    expect(titleText(root)).toBe(ACCEPTED);
    view.unmount();
    expect(root.querySelector('.oc-title, .oc-table-title')).toBeNull();
  });
});

/** Whether an entrance is armed or playing anywhere in the figure. */
function animating(root: Element): boolean {
  // classList, because happy-dom doesn't match class selectors on SVG roots.
  return [...root.querySelectorAll('*')].some((element) =>
    element.classList.contains('oc-animate'),
  );
}

/**
 * Fakes the visibility observer and page layout for one entrance case, restored when the case
 * ends even if it fails. Returns a way to make every observed figure visible.
 */
function holdEntrancesUntilSeen(): () => void {
  const fake = createFakeObserver();
  setObserverFactory(fake.factory);
  const layout = stubPageLayout();
  onTestFinished(() => {
    setObserverFactory(null);
    layout.mockRestore();
  });
  return () => {
    for (const element of [...fake.observed]) fake.fire(element, 1, 400);
  };
}

/** The family's spec with its default entrance, which waits to be seen. */
function animated(family: FamilyCase, title: string): Spec {
  const { animation: _off, ...spec } = family.spec(title);
  return spec;
}

type Entering = { hasEntered: () => boolean };

/**
 * The creation-only prop changes that recreate a Vue component which has an entrance. Only
 * the chart has one: the table, sankey, bar list, tile map and geo map components have no
 * creation-only prop (useTable's watermark is covered in diagnostic-handlers.test.ts), the
 * graph's handoff is covered in Graph.suppress-entrance.test.ts, and the race has no entrance.
 */
const recreations = [
  {
    family: families.find((family) => family.name === 'Chart')!,
    change: { selectionColor: '#c0392b' },
  },
].map((row) => ({ ...row, name: row.family.name }));

describe.each(recreations)('$name entrance across a recreation', ({ family, change }) => {
  it('keeps a waiting entrance armed on the replacement', async () => {
    const seeEverything = holdEntrancesUntilSeen();
    const view = await mountFamily(family, { spec: animated(family, ACCEPTED) });
    const first = view.child.instance as unknown as Entering;
    expect(first.hasEntered()).toBe(false);

    Object.assign(view.props, change);
    await flushPromises();
    const second = view.child.instance as unknown as Entering;
    expect(second).not.toBe(first);
    expect(second.hasEntered()).toBe(false);
    expect(animating(view.root)).toBe(true);

    seeEverything();
    expect(second.hasEntered()).toBe(true);
    view.unmount();
  });

  it('does not replay a completed entrance on the replacement', async () => {
    const seeEverything = holdEntrancesUntilSeen();
    const view = await mountFamily(family, { spec: animated(family, ACCEPTED) });
    seeEverything();
    const first = view.child.instance as unknown as Entering;
    expect(first.hasEntered()).toBe(true);

    Object.assign(view.props, change);
    await flushPromises();
    const second = view.child.instance as unknown as Entering;
    expect(second).not.toBe(first);
    expect(second.hasEntered()).toBe(true);
    expect(animating(view.root)).toBe(false);
    view.unmount();
  });
});

describe.each(
  families.filter((family) => family.entrance),
)('$name entrance across a recreation', (family) => {
  it('keeps a waiting entrance armed while diagnostic handlers come and go', async () => {
    const seeEverything = holdEntrancesUntilSeen();
    const view = await mountFamily(family, { spec: animated(family, ACCEPTED) });
    const entering = view.child.instance as unknown as Entering;

    view.props.onDiagnostic = () => {};
    await flushPromises();
    view.props.onDiagnostic = undefined;
    await flushPromises();
    expect(entering.hasEntered()).toBe(false);
    expect(animating(view.root)).toBe(true);

    seeEverything();
    expect(entering.hasEntered()).toBe(true);
    expect(view.child.instance).toBe(entering);
    view.unmount();
  });
});
