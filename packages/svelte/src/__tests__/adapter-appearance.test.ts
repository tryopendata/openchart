/**
 * Appearance and rejected-draft handling across all eight Svelte family components.
 *
 * Each family renders a real corpus spec under a VizThemeProvider, and every case checks
 * what the reader sees: the title text and size, the reader's focus or equivalent state,
 * and, where the component hands out its instance (Chart, GeoMap, Race), the instance and
 * its exported document.
 */
import type { DesignDiagnostic, ThemeConfig } from '@opendata-ai/openchart-core';
import * as vanilla from '@opendata-ai/openchart-vanilla';
import { render } from '@testing-library/svelte';
import type { Component } from 'svelte';
import { describe, expect, it } from 'vitest';
import fixtures from '../../../../scripts/verification/inputs.json';
import BarList from '../BarList.svelte';
import Chart from '../Chart.svelte';
import DataTable from '../DataTable.svelte';
import GeoMap from '../GeoMap.svelte';
import Graph from '../Graph.svelte';
import Race from '../Race.svelte';
import Sankey from '../Sankey.svelte';
import TileMap from '../TileMap.svelte';
import ProviderHarness from './ProviderHarness.svelte';

const ORIGINAL = 'Last valid headline';
const REJECTED = 'Headline from the rejected draft';
const RETRIED = 'Headline from the valid retry';
const POINTER = '/chrome/subtitel';

type Spec = Record<string, unknown> & { chrome?: Record<string, unknown> };
type View = ReturnType<typeof render<typeof ProviderHarness>>;
type Exportable = { export(format: 'svg'): string | Promise<string> };

/** The live instance, through the `getInstance` the component exports. */
function liveInstance<T>(view: View): T {
  const instance = view.component.call('getInstance') as T | null;
  if (!instance) throw new Error('The component has no live instance');
  return instance;
}

function corpus(id: string, title: string, animation = true): Spec {
  const row = (fixtures as unknown as Array<{ id: string; spec: Spec }>).find((r) => r.id === id);
  if (!row) throw new Error(`Verification input "${id}" is missing from inputs.json`);
  const spec = { ...row.spec, chrome: { ...row.spec.chrome, title } };
  return animation ? { ...spec, animation: false } : spec;
}

function misspelled(spec: Spec): Spec {
  return { ...spec, chrome: { ...spec.chrome, title: REJECTED, subtitel: 'Misspelled subtitle' } };
}

function titleNode(root: Element): HTMLElement | null {
  return root.querySelector<HTMLElement>('.oc-title, .oc-table-title');
}

/** The drawn title size: inline on SVG titles, a private variable above HTML titles. */
function titleSize(root: Element): string | undefined {
  const title = titleNode(root);
  if (title?.style.fontSize) return title.style.fontSize;
  for (let el: HTMLElement | null = title; el; el = el.parentElement) {
    const size = el.style.getPropertyValue('--_oc-title-size').trim();
    if (size) return size;
  }
  return undefined;
}

function drawn(root: Element) {
  return { title: titleNode(root)?.textContent, size: titleSize(root) };
}

/** Focus the chart and step to a mark, as a keyboard reader would. */
function focusChartMark(root: Element) {
  const host = root.querySelector<HTMLElement>('.oc-root')!;
  host.focus();
  host.dispatchEvent(new FocusEvent('focus'));
  host.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  return () => root.querySelector('.oc-mark-focused')?.getAttribute('data-key') ?? null;
}

/** Focus the first navigable mark and step to the next one. */
function focusMark(selector: string) {
  return (root: Element) => {
    const first = root.querySelector<SVGElement>(selector)!;
    first.focus();
    first.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
    );
    return () => document.activeElement?.getAttribute('data-navigation-key') ?? null;
  };
}

function sortAndFocusTable(root: Element) {
  root.querySelector<HTMLElement>('[data-sort-column="population"]')?.click();
  const body = root.querySelector<HTMLElement>('tbody')!;
  body.focus();
  body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  return () => ({
    sort: root.querySelector('th[data-column="population"]')?.getAttribute('aria-sort'),
    focusedCell: root.querySelector('.oc-table-cell-focus')?.textContent ?? null,
  });
}

function selectGraphNode(_root: Element, view: View) {
  view.component.call('selectNode', 'Mia');
  return () => view.component.call('getSelectedNodes');
}

function seekRace(_root: Element, view: View) {
  const race = liveInstance<vanilla.RaceInstance>(view);
  race.pause();
  race.seek(1.5);
  return () => {
    const { t, playing } = liveInstance<vanilla.RaceInstance>(view).getState();
    return { t, playing };
  };
}

interface Family {
  name: string;
  component: Component<never>;
  spec: (title: string) => Spec;
  engage: (root: Element, view: View) => () => unknown;
  /** The family's vanilla mount, to compare what the component reports with vanilla's own. */
  create: (...args: unknown[]) => { destroy(): void };
  /** Whether the component exports `getInstance`. */
  handle: boolean;
  /** Whether that instance exports SVG. */
  exports: boolean;
}

const families: Family[] = [
  {
    name: 'Chart',
    component: Chart as Component<never>,
    create: vanilla.createChart as Family['create'],
    spec: (title) => corpus('comparison/bar-basic', title),
    engage: focusChartMark,
    handle: true,
    exports: true,
  },
  {
    name: 'DataTable',
    component: DataTable as Component<never>,
    create: vanilla.createTable as Family['create'],
    spec: (title) => corpus('tables/basic', title),
    engage: sortAndFocusTable,
    handle: false,
    exports: false,
  },
  {
    name: 'Graph',
    component: Graph as Component<never>,
    create: vanilla.createGraph as Family['create'],
    spec: (title) => corpus('flow/graph-basic', title),
    engage: selectGraphNode,
    handle: false,
    exports: false,
  },
  {
    name: 'Sankey',
    component: Sankey as Component<never>,
    create: vanilla.createSankey as Family['create'],
    spec: (title) => corpus('flow/sankey-basic', title),
    engage: focusMark('.oc-sankey-node'),
    handle: false,
    exports: false,
  },
  {
    name: 'BarList',
    component: BarList as Component<never>,
    create: vanilla.createBarList as Family['create'],
    spec: (title) => corpus('comparison/barlist-groups', title),
    engage: focusMark('.oc-barlist-row'),
    handle: false,
    exports: false,
  },
  {
    name: 'TileMap',
    component: TileMap as Component<never>,
    create: vanilla.createTileMap as Family['create'],
    spec: (title) => corpus('maps/tile-basic', title),
    engage: focusMark('.oc-tilemap-tile'),
    handle: false,
    exports: false,
  },
  {
    name: 'GeoMap',
    component: GeoMap as Component<never>,
    create: vanilla.createGeoMap as Family['create'],
    spec: (title) => corpus('maps/choropleth-basic', title),
    engage: focusMark('.oc-map-feature'),
    handle: true,
    exports: true,
  },
  {
    name: 'Race',
    component: Race as Component<never>,
    create: vanilla.createRace as Family['create'],
    spec: (title) => corpus('change-over-time/race', title, false),
    engage: seekRace,
    handle: true,
    exports: false,
  },
];

const UNRESOLVED_PAINT = 'color-mix(in srgb, var(--missing) 50%, red)';

const providerSize = (title: number): ThemeConfig => ({ fonts: { sizes: { title } } });
const localSize = (title: number): ThemeConfig => ({
  colors: { text: '#123456' },
  fonts: { sizes: { title } },
});

function mount(family: Family, props: Record<string, unknown>, providerTheme?: ThemeConfig) {
  return render(ProviderHarness, {
    props: { component: family.component as Component<never>, providerTheme, childProps: props },
  });
}

async function exported(view: View): Promise<string> {
  return await liveInstance<Exportable>(view).export('svg');
}

/** Reads the live instance where the component hands it out, else nothing to compare. */
function instanceOf(family: Family, view: View): unknown {
  return family.handle ? liveInstance(view) : null;
}

describe.each(families)('$name appearance', (family) => {
  it('keeps the live view for equivalent inline themes and an equal spec', async () => {
    const view = mount(
      family,
      { spec: family.spec(ORIGINAL), theme: { colors: { text: '#123456' } } },
      providerSize(30),
    );
    const live = instanceOf(family, view);
    const title = titleNode(view.container);
    expect(drawn(view.container)).toEqual({ title: ORIGINAL, size: '30px' });

    await view.rerender({
      providerTheme: providerSize(30),
      childProps: { spec: family.spec(ORIGINAL), theme: { colors: { text: '#123456' } } },
    });

    expect(instanceOf(family, view)).toBe(live);
    expect(titleNode(view.container)).toBe(title);
  });

  it('restyles in place for a changed provider and keeps the reader state', async () => {
    const view = mount(family, { spec: family.spec(ORIGINAL) }, providerSize(30));
    const live = instanceOf(family, view);
    const readState = family.engage(view.container, view);
    const engaged = readState();
    expect(engaged).toBeTruthy();

    await view.rerender({
      providerTheme: providerSize(36),
      childProps: { spec: family.spec(ORIGINAL) },
    });

    expect(drawn(view.container)).toEqual({ title: ORIGINAL, size: '36px' });
    // A replacement would start without the reader's focus, sort, selection or playhead.
    expect(instanceOf(family, view)).toBe(live);
    expect(readState()).toEqual(engaged);
  });

  it('keeps both accepted inputs through a rejected combined edit, then applies a valid retry', async () => {
    const view = mount(family, { spec: family.spec(ORIGINAL), theme: localSize(30) });
    const readState = family.engage(view.container, view);
    const engaged = readState();
    const invalid = misspelled(family.spec(ORIGINAL));
    const authored = structuredClone(invalid);

    await expect(
      view.rerender({ childProps: { spec: invalid, theme: localSize(40) } }),
    ).rejects.toThrow(POINTER);

    expect(invalid).toEqual(authored);
    expect(drawn(view.container)).toEqual({ title: ORIGINAL, size: '30px' });
    expect(readState()).toEqual(engaged);
    if (family.exports) {
      const svg = await exported(view);
      expect(svg).toContain(ORIGINAL);
      expect(svg).not.toContain(REJECTED);
    }

    await view.rerender({ childProps: { spec: family.spec(RETRIED), theme: localSize(40) } });

    expect(drawn(view.container)).toEqual({ title: RETRIED, size: '40px' });
    expect(readState()).toEqual(engaged);
    if (family.exports) expect(await exported(view)).toContain(RETRIED);
  });

  it('restyles the accepted view while a rejected draft is held, without reporting it again', async () => {
    const view = mount(family, { spec: family.spec(ORIGINAL), theme: localSize(30) });
    const invalid = misspelled(family.spec(ORIGINAL));
    await expect(
      view.rerender({ childProps: { spec: invalid, theme: localSize(30) } }),
    ).rejects.toThrow(POINTER);

    await view.rerender({ childProps: { spec: { ...invalid }, theme: localSize(44) } });

    expect(drawn(view.container)).toEqual({ title: ORIGINAL, size: '44px' });
    if (family.exports) expect(await exported(view)).not.toContain(REJECTED);
  });

  it('falls back past malformed provider and component leaves and reports each path', async () => {
    const diagnostics: DesignDiagnostic[] = [];
    const warnings: string[] = [];
    const provider = { fonts: { sizes: { title: 30 } }, colors: { text: 55 } } as never;
    const local = { fonts: { sizes: { title: 'big' } } } as never;
    const view = mount(
      family,
      { spec: family.spec(ORIGINAL), theme: local, onWarn: (w: string) => warnings.push(w) },
      provider,
    );

    expect(drawn(view.container)).toEqual({ title: ORIGINAL, size: '30px' });
    const paths = ['/provider/theme/colors/text', '/component/theme/fonts/sizes/title'];
    // Without a structured handler the paths reach the warning channel.
    for (const path of paths) expect(warnings.some((w) => w.includes(path))).toBe(true);

    // A handler supplied later receives the next report, and onWarn no longer does.
    const warned = warnings.length;
    await view.rerender({
      providerTheme: provider,
      childProps: {
        spec: family.spec(RETRIED),
        theme: { fonts: { sizes: { subtitle: 'huge' } } },
        onWarn: (w: string) => warnings.push(w),
        onDiagnostic: (d: DesignDiagnostic) => diagnostics.push(d),
      },
    });
    expect(diagnostics.map((d) => d.path)).toContain('/component/theme/fonts/sizes/subtitle');
    expect(warnings.slice(warned).filter((w) => w.includes('/component/theme'))).toEqual([]);
  });

  it('warns with the text vanilla writes when no structured listener is installed', () => {
    const provider = { colors: { text: 42 } } as unknown as ThemeConfig;
    const local = { fonts: { sizes: { subtitle: -4 } } } as unknown as ThemeConfig;
    // A spec color the engine can only compute in a browser falls back headlessly where the
    // family paints that field.
    const spec = {
      ...family.spec(ORIGINAL),
      theme: { colors: { gridline: UNRESOLVED_PAINT } },
    };

    const direct: string[] = [];
    const host = document.createElement('div');
    host.style.setProperty('--oc-title-weight', 'heavy');
    document.body.append(host);
    family
      .create(host, spec, {
        theme: vanilla.composeMountTheme(provider, local),
        onWarn: (message: string) => direct.push(message),
      })
      .destroy();
    host.remove();

    const warnings: string[] = [];
    mount(
      family,
      {
        spec,
        theme: local,
        style: '--oc-title-weight: heavy',
        onWarn: (message: string) => warnings.push(message),
      },
      provider,
    );
    expect(direct.some((w) => w.startsWith('/provider/theme/colors/text: '))).toBe(true);
    expect(warnings).toEqual(direct);
  });

  it('rejects a null spec and keeps the last valid view', async () => {
    const view = mount(family, { spec: family.spec(ORIGINAL), theme: localSize(30) });
    const readState = family.engage(view.container, view);
    const engaged = readState();

    await expect(
      view.rerender({ childProps: { spec: null, theme: localSize(30) } }),
    ).rejects.toThrow('Invalid spec');

    expect(drawn(view.container)).toEqual({ title: ORIGINAL, size: '30px' });
    expect(readState()).toEqual(engaged);
  });

  it('removes its surface on teardown', () => {
    const view = mount(family, { spec: family.spec(ORIGINAL) });
    expect(titleNode(view.container)).not.toBeNull();
    view.unmount();
    expect(titleNode(view.container)).toBeNull();
    expect(view.container.querySelector('svg, table, canvas')).toBeNull();
  });
});

it('Graph warns about an unresolved spec paint with the engine prefix vanilla writes', () => {
  const warnings: string[] = [];
  const spec = {
    ...corpus('flow/graph-basic', ORIGINAL),
    theme: { colors: { gridline: UNRESOLVED_PAINT } },
  };
  render(Graph, { props: { spec, onWarn: (w: string) => warnings.push(w) } as never });
  expect(warnings).toEqual([
    `Ignored paint at /theme/colors/gridline: "${UNRESOLVED_PAINT}" needs a browser to compute this color, so this field falls back to its default. Use a concrete color, a fallback such as var(--brand, #1b7fa3), or a theme role such as var(--oc-text).`,
  ]);
});

it('Graph refuses an invalid dimension edit before tearing down the 2D graph', async () => {
  const graph = families.find((family) => family.name === 'Graph')!;
  const view = mount(graph, { spec: graph.spec(ORIGINAL) });
  const canvas = view.container.querySelector('canvas');
  const readState = graph.engage(view.container, view);
  const engaged = readState();

  const invalid = { ...misspelled(graph.spec(ORIGINAL)), dimensions: 3 };
  await expect(view.rerender({ childProps: { spec: invalid } })).rejects.toThrow(POINTER);

  expect(view.container.querySelector('canvas')).toBe(canvas);
  expect(view.container.querySelector('.oc-graph-3d')).toBeNull();
  expect(drawn(view.container).title).toBe(ORIGINAL);
  expect(readState()).toEqual(engaged);
});
