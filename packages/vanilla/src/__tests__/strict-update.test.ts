/**
 * Strict live updates through every vanilla mount.
 *
 * A spec that fails validation must leave the mounted view exactly as the last
 * valid spec drew it: same markup, same reader state, still resizable and
 * exportable. A later valid spec then commits normally. Each case mounts a
 * frozen verification fixture, rejects an update that also carries an
 * otherwise valid title change, and checks the rejected title never appears.
 */
import type {
  BarListSpec,
  ChartSpec,
  GeoMapSpec,
  GraphSpec,
  RaceSpec,
  SankeySpec,
  TableSpec,
  TileMapSpec,
} from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('three', async () => await import('../graph-3d/__tests__/three-fake'));
vi.mock('three-spritetext', async () => await import('../graph-3d/__tests__/spritetext-fake'));
vi.mock('3d-force-graph', async () => {
  const mod = await import('../graph-3d/__tests__/force-graph-fake');
  return { default: mod.FakeForceGraph3D };
});

import fixtures from '../../../../scripts/verification/inputs.json';
import { createBarList } from '../barlist-mount';
import '../graph-3d';
import { forceGraphInstances } from '../graph-3d/__tests__/force-graph-fake';
import { createGraph, type GraphInstance } from '../graph-mount';
import { createGeoMap } from '../map-mount';
import { createChart } from '../mount';
import { createRace } from '../race-mount';
import { createSankey } from '../sankey-mount';
import { createTable } from '../table-mount';
import { createTileMap } from '../tilemap-mount';

const ORIGINAL = 'Last valid headline';
const REJECTED = 'Headline from the rejected update';
const RETRIED = 'Headline from the valid retry';

type Spec =
  | ChartSpec
  | TableSpec
  | GraphSpec
  | SankeySpec
  | TileMapSpec
  | BarListSpec
  | GeoMapSpec
  | RaceSpec;

/** A frozen verification input by id, titled and with its entrance off. */
function corpusSpec<S extends Spec>(id: string, title: string): S {
  const row = (fixtures as unknown as Array<{ id: string; spec: S }>).find((r) => r.id === id);
  if (!row) throw new Error(`Verification input "${id}" is missing from inputs.json`);
  return retitled({ ...row.spec, animation: false }, title);
}

function retitled<S extends Spec>(spec: S, title: string): S {
  return { ...spec, chrome: { ...spec.chrome, title } };
}

/**
 * Invalid documents that differ from a valid one by a single authored mistake.
 * Each also retitles the chart, so a partial commit would show the new title.
 */
const rejections = [
  {
    mistake: 'a misspelled nested chrome key',
    pointer: '/chrome/subtitel',
    apply: <S extends Spec>(spec: S) =>
      ({
        ...spec,
        chrome: { ...spec.chrome, title: REJECTED, subtitel: 'Misspelled subtitle' },
      }) as S,
  },
  {
    mistake: 'a locale of the wrong type',
    pointer: '/locale',
    apply: <S extends Spec>(spec: S) =>
      ({ ...retitled(spec, REJECTED), locale: 5 }) as unknown as S,
  },
];

/** The leading JSON Pointer of each diagnostic line in an `Invalid spec:` error. */
function reportedPointers(error: Error): string[] {
  // Frameworks may append a component stack after a blank line.
  const [diagnostics] = error.message.split('\n\n');
  return diagnostics
    .split('\n')
    .slice(1)
    .map((line) => /^(\/\S*?)(?::|\s|$)/.exec(line)?.[1] ?? line);
}

function expectRejected(run: () => void, pointer: string): void {
  let caught: unknown;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught, `update accepted a spec with ${pointer}`).toBeInstanceOf(Error);
  expect(caught).not.toBeInstanceOf(TypeError);
  const error = caught as Error;
  expect(error.message.split('\n')[0]).toBe('Invalid spec:');
  expect(reportedPointers(error)).toEqual([pointer]);
}

/**
 * Inputs that are not a spec object at all, as a framework binding can hand a
 * mount before its data loads. Every family's compiler rejects these the same way.
 */
const invalidRoots: Array<{ root: string; value: (valid: Spec) => unknown }> = [
  { root: 'null', value: () => null },
  { root: 'a missing spec', value: () => undefined },
  { root: 'a number', value: () => 5 },
  { root: 'a string', value: () => 'bar' },
  { root: 'an array holding the spec', value: (valid) => [valid] },
];

/** The typed error each family's compiler throws for a root that is not an object. */
function expectRootRejected(run: () => void): void {
  let caught: unknown;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught, 'the mount accepted a spec root that is not an object').toBeInstanceOf(Error);
  expect(caught).not.toBeInstanceOf(TypeError);
  const error = caught as Error & { code?: unknown; errors?: unknown };
  expect(error.message).toBe('Invalid spec:\nSpec error: spec must be a non-null object');
  expect(error.code).toBe('INVALID_SPEC');
  expect(error.errors).toEqual([
    {
      path: '',
      code: 'INVALID_TYPE',
      message: 'Spec error: spec must be a non-null object',
      suggestion: expect.stringContaining('Pass a spec object'),
    },
  ]);
}

/** A host 680px wide, 480px tall unless `height` is 0 for a host that takes the map's height. */
function container(height = 480) {
  let width = 680;
  const element = document.createElement('div');
  element.getBoundingClientRect = () => ({
    width,
    height,
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: width,
    bottom: height,
    toJSON: () => ({}),
  });
  document.body.append(element);
  return {
    element,
    resizeTo(next: number) {
      width = next;
    },
  };
}

// happy-dom has no 2D canvas context. The graph's canvas renderer draws every
// frame, so give it a context that accepts and ignores drawing calls.
beforeEach(() => {
  const ignoredDrawing = new Proxy(
    {},
    { get: (_target, member) => (member === 'measureText' ? () => ({ width: 0 }) : () => {}) },
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => ignoredDrawing as CanvasRenderingContext2D,
  );
});

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

interface Handle<S extends Spec> {
  update(spec: S): void;
  resize(): void;
  destroy(): void;
}

interface MountCase<S extends Spec> {
  name: string;
  spec: (title: string) => S;
  mount(element: HTMLElement, spec: S): Handle<S>;
  /** Put the view into a reader state a re-render must keep; return its reader. */
  engage(handle: Handle<S>, element: HTMLElement): () => unknown;
  /** Detached export as text, for mounts that export one. */
  exportText?(handle: Handle<S>): string | Promise<string>;
  /** Selector for the rendered surface the mount removes on destroy. */
  surface: string;
}

function defineCase<S extends Spec>(c: MountCase<S>): MountCase<Spec> {
  return c as unknown as MountCase<Spec>;
}

/** Move keyboard focus one mark along from the first navigable mark. */
function focusSecondMark(element: HTMLElement): () => string | null {
  const first = element.querySelector<SVGElement>('[data-navigation-key]');
  if (!first) throw new Error('The mount rendered no keyboard-navigable mark');
  first.focus();
  first.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
  );
  const focusedKey = () =>
    element.contains(document.activeElement)
      ? (document.activeElement?.getAttribute('data-navigation-key') ?? null)
      : null;
  expect(focusedKey()).not.toBe(first.getAttribute('data-navigation-key'));
  return focusedKey;
}

function exportSVG(handle: Handle<Spec>): string {
  return (handle as unknown as { export(format: 'svg'): string }).export('svg');
}

/** Select a node and move the camera, as a reader would, and read both back. */
function graphState(handle: Handle<Spec>) {
  const graph = handle as unknown as GraphInstance;
  const [first] = corpusSpec<GraphSpec>('flow/graph-basic', ORIGINAL).nodes as Array<{
    id: string;
  }>;
  graph.selectNode(first.id, { fly: false });
  graph.centerAt(5, 5, { duration: 0 });
  return () => ({ selected: graph.getSelectedNodes(), camera: graph.getCamera() });
}

/**
 * Mount through `createGraph`, as the framework wrappers do, on either renderer.
 * The spec passes through untouched (`graphSpec` sets its dimensions), so an
 * invalid root reaches the mount as authored.
 */
function mountGraph(dimensions: 2 | 3) {
  return (element: HTMLElement, spec: GraphSpec) => {
    const graph = createGraph(element, spec, { autoResize: false });
    if (dimensions === 3) forceGraphInstances.at(-1)?.flush();
    return graph;
  };
}

/** Graph specs keep their dimension count across updates. */
function graphSpec(dimensions: 2 | 3) {
  return (title: string): GraphSpec => ({
    ...corpusSpec<GraphSpec>('flow/graph-basic', title),
    dimensions,
  });
}

const mounts: MountCase<Spec>[] = [
  defineCase<ChartSpec>({
    name: 'chart',
    spec: (title) => corpusSpec('comparison/bar-basic', title),
    mount: (element, spec) => createChart(element, spec, { autoResize: false }),
    engage: (_handle, element) => {
      element.focus();
      element.dispatchEvent(new FocusEvent('focus'));
      element.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      const focusedMark = () => ({
        hostFocused: document.activeElement === element,
        mark: element.querySelector('.oc-mark-focused')?.getAttribute('data-key') ?? null,
      });
      expect(focusedMark().mark).not.toBeNull();
      return focusedMark;
    },
    exportText: exportSVG,
    surface: 'svg',
  }),
  defineCase<TableSpec>({
    name: 'table',
    spec: (title) => corpusSpec('tables/basic', title),
    mount: (element, spec) => createTable(element, spec, { autoResize: false }),
    engage: (handle, element) => {
      const table = handle as ReturnType<typeof createTable>;
      table.setState({
        sort: { column: table.getState().sort?.column ?? 'country', direction: 'desc' },
      });
      const body = element.querySelector<HTMLElement>('tbody');
      if (!body) throw new Error('The table rendered no body');
      body.focus();
      body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      return () => ({
        state: table.getState(),
        focusedCell: element.querySelector('.oc-table-cell-focus')?.textContent ?? null,
        csv: table.export('csv'),
      });
    },
    exportText: (handle) => (handle as ReturnType<typeof createTable>).export('svg'),
    surface: 'table',
  }),
  defineCase<GraphSpec>({
    name: 'graph (2D canvas)',
    spec: graphSpec(2),
    mount: mountGraph(2),
    engage: (handle) => graphState(handle as Handle<Spec>),
    surface: 'canvas',
  }),
  defineCase<GraphSpec>({
    name: 'graph (3D WebGL)',
    spec: graphSpec(3),
    mount: mountGraph(3),
    engage: (handle) => graphState(handle as Handle<Spec>),
    surface: '.oc-graph-wrapper',
  }),
  defineCase<SankeySpec>({
    name: 'Sankey',
    spec: (title) => corpusSpec('flow/sankey-basic', title),
    mount: (element, spec) => createSankey(element, spec, { autoResize: false }),
    engage: (_handle, element) => focusSecondMark(element),
    exportText: exportSVG,
    surface: 'svg',
  }),
  defineCase<TileMapSpec>({
    name: 'tile map',
    spec: (title) => corpusSpec('maps/tile-basic', title),
    mount: (element, spec) => createTileMap(element, spec, { autoResize: false }),
    engage: (_handle, element) => focusSecondMark(element),
    exportText: exportSVG,
    surface: 'svg',
  }),
  defineCase<BarListSpec>({
    name: 'bar list',
    spec: (title) => corpusSpec('comparison/barlist-groups', title),
    mount: (element, spec) => createBarList(element, spec, { autoResize: false }),
    engage: (_handle, element) => focusSecondMark(element),
    exportText: exportSVG,
    surface: 'svg',
  }),
  defineCase<GeoMapSpec>({
    name: 'geo map',
    spec: (title) => corpusSpec('maps/choropleth-basic', title),
    mount: (element, spec) => createGeoMap(element, spec, { autoResize: false }),
    engage: (_handle, element) => focusSecondMark(element),
    exportText: exportSVG,
    surface: 'svg',
  }),
  defineCase<RaceSpec>({
    name: 'race',
    spec: (title) => {
      const spec = corpusSpec<RaceSpec>('change-over-time/race', title);
      return { ...spec, race: { ...spec.race, autoplay: false } };
    },
    mount: (element, spec) => createRace(element, spec, { autoResize: false }),
    engage: (handle) => {
      const race = handle as ReturnType<typeof createRace>;
      race.seek(2.5);
      return () => race.getState();
    },
    surface: 'svg',
  }),
];

/**
 * Mount a valid spec, engage it, have `reject` refuse an update with `invalid`,
 * and check the last valid view, reader state, resize, export and a valid retry.
 */
async function expectKeptThroughRejection(
  mountCase: MountCase<Spec>,
  invalid: unknown,
  reject: (run: () => void) => void,
): Promise<void> {
  const host = container();
  const handle = mountCase.mount(host.element, mountCase.spec(ORIGINAL));
  const readState = mountCase.engage(handle, host.element);
  const engaged = readState();
  const lastValidMarkup = host.element.innerHTML;
  expect(host.element.textContent).toContain(ORIGINAL);

  const authored = structuredClone(invalid);
  reject(() => handle.update(invalid as Spec));
  expect(invalid).toEqual(authored);
  expect(host.element.innerHTML).toBe(lastValidMarkup);
  expect(readState()).toEqual(engaged);

  host.resizeTo(390);
  handle.resize();
  expect(host.element.textContent).toContain(ORIGINAL);
  expect(host.element.textContent).not.toContain(REJECTED);
  expect(readState()).toEqual(engaged);

  if (mountCase.exportText) {
    const exported = await mountCase.exportText(handle);
    expect(exported).toContain(ORIGINAL);
    expect(exported).not.toContain(REJECTED);
  }

  handle.update(mountCase.spec(RETRIED));
  expect(host.element.textContent).toContain(RETRIED);
  expect(host.element.textContent).not.toContain(ORIGINAL);
  expect(readState()).toEqual(engaged);

  handle.destroy();
  expect(host.element.querySelector(mountCase.surface)).toBeNull();
}

describe.each(mounts)('$name strict update', (mountCase) => {
  it.each(
    rejections,
  )('rejects $mistake and keeps the last valid view, state, resize and export', async ({
    apply,
    pointer,
  }) => {
    await expectKeptThroughRejection(mountCase, apply(mountCase.spec(ORIGINAL)), (run) =>
      expectRejected(run, pointer),
    );
  });

  it.each(
    invalidRoots,
  )('rejects $root as the update with the typed root error and keeps the view', async ({
    value,
  }) => {
    await expectKeptThroughRejection(
      mountCase,
      value(mountCase.spec(REJECTED)),
      expectRootRejected,
    );
  });

  it.each(invalidRoots)('refuses to create from $root, draws nothing and mounts a retry', ({
    value,
  }) => {
    const host = container();
    expectRootRejected(() =>
      mountCase.mount(host.element, value(mountCase.spec(REJECTED)) as Spec),
    );
    expect(host.element.childElementCount).toBe(0);

    const handle = mountCase.mount(host.element, mountCase.spec(RETRIED));
    expect(host.element.textContent).toContain(RETRIED);
    handle.destroy();
    expect(host.element.querySelector(mountCase.surface)).toBeNull();
  });
});

// The tile and geo maps size an auto-height host from the spec's own width, a
// read the fixed-height host above never reaches.
describe.each(
  mounts.filter((m) => m.name === 'tile map' || m.name === 'geo map'),
)('$name on an auto-height host', (mountCase) => {
  it.each(
    invalidRoots.slice(0, 2),
  )('rejects $root at create and update with the typed root error', ({ value }) => {
    const host = container(0);
    expectRootRejected(() =>
      mountCase.mount(host.element, value(mountCase.spec(REJECTED)) as Spec),
    );
    expect(host.element.childElementCount).toBe(0);

    const handle = mountCase.mount(host.element, mountCase.spec(ORIGINAL));
    const lastValidMarkup = host.element.innerHTML;
    expectRootRejected(() => handle.update(value(mountCase.spec(REJECTED)) as Spec));
    expect(host.element.innerHTML).toBe(lastValidMarkup);

    handle.update(mountCase.spec(RETRIED));
    expect(host.element.textContent).toContain(RETRIED);
    handle.destroy();
  });
});

describe.each([
  { renderer: '2D canvas', dimensions: 2 as const },
  { renderer: '3D WebGL', dimensions: 3 as const },
])('graph on the $renderer renderer', ({ dimensions }) => {
  it.each([
    { form: 'an object with options', stagger: { delay: 40, order: 'value' } },
    { form: 'an empty object', stagger: {} },
  ])('rejects an entrance stagger given as $form and keeps the mounted graph', ({ stagger }) => {
    const host = container();
    const spec = graphSpec(dimensions)(ORIGINAL);
    const graph = mountGraph(dimensions)(host.element, spec);
    const readState = graphState(graph as unknown as Handle<Spec>);
    const engaged = readState();
    const lastValidMarkup = host.element.innerHTML;

    const invalid = {
      ...retitled(spec, REJECTED),
      animation: { enter: { stagger } },
    } as unknown as GraphSpec;
    expectRejected(() => graph.update(invalid), '/animation/enter/stagger');
    expect(host.element.innerHTML).toBe(lastValidMarkup);
    expect(readState()).toEqual(engaged);

    graph.update({ ...retitled(spec, RETRIED), animation: { enter: { stagger: true } } });
    expect(host.element.textContent).toContain(RETRIED);
    expect(readState()).toEqual(engaged);
    graph.destroy();
  });
});
