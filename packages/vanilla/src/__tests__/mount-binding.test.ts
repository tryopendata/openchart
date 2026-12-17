/**
 * The shared adapter reconciliation, driven through real mounts.
 *
 * Each case syncs the binding the way a framework render would (fresh objects every
 * time) and checks what the reader sees: the chart's title and fills, dark mode, table
 * focus, the graph entrance, and the errors a rejected draft raises.
 */
import type {
  ChartSpec,
  EditTransaction,
  GraphSpec,
  MarkEvent,
  TableSpec,
} from '@opendata-ai/openchart-core';
import { validateSpec } from '@opendata-ai/openchart-engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { type FrameClock, installFrameClock } from '../__test-fixtures__/graph-frame-clock';
import { createFakeObserver, stubPageLayout } from '../__test-fixtures__/visibility';
import { captureMountDraft } from '../binding/appearance';
import { GraphCanvasRenderer } from '../graph/canvas-renderer';
import { createGraph, type GraphInstance } from '../graph-mount';
import { type ChartInstance, createChart } from '../mount';
import {
  type BindableInstance,
  createMountBinding,
  type MountFamily,
  samePlainData,
} from '../mount-binding';
import type { UpdateOptions } from '../mount-types';
import { createTable, type TableInstance } from '../table-mount';
import type { AppearanceOptions } from '../theme/appearance';
import { setObserverFactory } from '../visibility';

type ChartCues = Pick<UpdateOptions, 'highlight'>;
type ChartStructure = { rowHover?: boolean; interaction?: 'read' | 'edit' };
type ChartCallbacks = {
  onMarkClick?: (event: MarkEvent) => void;
  onEdit?: (tx: EditTransaction) => void;
};

const MUTED = '#d4d4d8';
const DARK = { theme: { colors: { background: { light: '#ffffff', dark: '#112233' } } } };

/** A fresh two-series bar chart, authored to highlight series q. */
function bars(title: string): ChartSpec {
  return {
    mark: 'bar',
    animation: false,
    chrome: { title },
    data: [
      { x: 'A', y: 1, s: 'p' },
      { x: 'B', y: 2, s: 'q' },
    ],
    encoding: {
      x: { field: 'x', type: 'nominal' },
      y: { field: 'y', type: 'quantitative' },
      color: { field: 's', type: 'nominal', highlight: ['q'] },
    },
  };
}

/** The same chart with a misspelled chrome key, which strict validation rejects. */
function misspelled(title: string): ChartSpec {
  const spec = bars(title);
  return { ...spec, chrome: { ...spec.chrome, subtitel: 'typo' } } as unknown as ChartSpec;
}

/** The family's own validator: the engine check, thrown as the mounts throw it. */
function assertValid(spec: unknown): void {
  const result = validateSpec(spec);
  if (result.valid) return;
  throw Object.assign(new Error(`Invalid spec: ${result.errors[0]?.message}`), {
    code: 'INVALID_SPEC',
    errors: result.errors,
  });
}

function chartFamily(
  container: HTMLElement,
  options: { validate?: boolean } = {},
): MountFamily<ChartInstance, ChartSpec, ChartCues, ChartStructure, ChartCallbacks> {
  return {
    ...(options.validate === false ? {} : { validate: assertValid }),
    create(m) {
      const chart = createChart(container, m.spec, {
        ...m.appearance,
        ...m.structure,
        autoResize: false,
        revision: m.revision,
        onMarkClick: m.callback('onMarkClick'),
        onEdit: m.callback('onEdit'),
      });
      if (m.cues.highlight !== undefined) chart.setHighlight(m.cues.highlight);
      return chart;
    },
  };
}

function chartBinding(container: HTMLElement, options?: { validate?: boolean }) {
  return createMountBinding(chartFamily(container, options));
}

function title(container: HTMLElement): string | undefined {
  return container.querySelector('.oc-title')?.textContent?.trim();
}

/** Fill per series, as drawn. A series outside the highlight is muted. */
function fills(container: HTMLElement): Record<string, string | null> {
  return Object.fromEntries(
    [...container.querySelectorAll<SVGGElement>('.oc-mark-rect')].map((group) => [
      group.getAttribute('data-series'),
      group.querySelector('path')?.getAttribute('fill') ?? null,
    ]),
  );
}

function isDark(container: HTMLElement, chart: ChartInstance | undefined): boolean {
  return (
    container.classList.contains('oc-dark') && chart?.layout.theme.colors.background === '#112233'
  );
}

function expectInvalidSpec(run: () => unknown): void {
  expect(run).toThrowError(expect.objectContaining({ code: 'INVALID_SPEC' }));
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('createMountBinding with a chart', () => {
  it('keeps the instance and its drawing for an equivalent inline spec, theme and options', () => {
    const container = createContainer();
    const binding = chartBinding(container);
    const input = () => ({
      spec: bars('Title one'),
      appearance: { theme: { colors: { text: '#222222' } } },
      structure: { rowHover: false },
      cues: { highlight: undefined },
    });
    expect(binding.sync(input())).toBe('create');
    const svg = container.querySelector('svg');
    const chart = binding.instance;
    expect(binding.sync(input())).toBe('keep');
    expect(binding.instance).toBe(chart);
    expect(container.querySelector('svg')).toBe(svg);
  });

  it('restyles in place when only the appearance changes', () => {
    const container = createContainer();
    const binding = chartBinding(container);
    binding.sync({ spec: bars('Title one') });
    const svg = container.querySelector('svg');
    expect(
      binding.sync({ spec: bars('Title one'), appearance: { ...DARK, darkMode: 'force' } }),
    ).toBe('restyle');
    expect(isDark(container, binding.instance)).toBe(true);
    expect(container.querySelector('svg')).toBe(svg);
    expect(binding.sync({ spec: bars('Title one'), appearance: {} })).toBe('restyle');
    expect(isDark(container, binding.instance)).toBe(false);
  });

  it('treats malformed or extra appearance input as no explicit appearance', () => {
    const container = createContainer();
    const binding = chartBinding(container);
    binding.sync({ spec: bars('Title one') });
    const malformed = ['force'] as unknown as AppearanceOptions;
    expect(binding.sync({ spec: bars('Title one'), appearance: malformed })).toBe('keep');
    const extra = { darkMode: undefined, palette: 'x' } as AppearanceOptions;
    expect(binding.sync({ spec: bars('Title one'), appearance: extra })).toBe('keep');
    expect(isDark(container, binding.instance)).toBe(false);
  });

  it('sends a spec and appearance change as one update', () => {
    const container = createContainer();
    const binding = chartBinding(container);
    binding.sync({ spec: bars('Title one') });
    const chart = binding.instance;
    const action = binding.sync({
      spec: bars('Title two'),
      appearance: { ...DARK, darkMode: 'force' },
    });
    expect(action).toBe('update');
    expect(binding.instance).toBe(chart);
    expect(title(container)).toBe('Title two');
    expect(isDark(container, binding.instance)).toBe(true);
    expect(binding.accepted?.spec.chrome?.title).toBe('Title two');
  });

  it('retains arbitrary column names as own data on a structural retry', () => {
    const container = createContainer();
    const binding = chartBinding(container);
    const spec = bars('Title one');
    spec.data[0] = JSON.parse('{"x":"A","y":1,"s":"p","__proto__":{"value":7}}');
    binding.sync({ spec });
    expectInvalidSpec(() =>
      binding.sync({ spec: misspelled('Title two'), structure: { rowHover: true } }),
    );
    const row = binding.accepted!.spec.data[0];
    expect(Object.hasOwn(row, '__proto__')).toBe(true);
    expect(row).toEqual(spec.data[0]);
    expect(row.value).toBeUndefined();
  });

  it('detects in-place edits to the spec object it was given', () => {
    const container = createContainer();
    const binding = chartBinding(container);
    const spec = bars('Title one');
    binding.sync({ spec });
    spec.chrome = { title: 'Title edited' };
    expect(binding.sync({ spec })).toBe('update');
    expect(title(container)).toBe('Title edited');
    spec.chrome = { title: 'Title edited twice' };
    expect(binding.sync({ spec })).toBe('update');
    expect(title(container)).toBe('Title edited twice');
  });

  describe('rejected drafts', () => {
    it('keeps the accepted view after a rejected combined update and retries a correction', () => {
      const container = createContainer();
      const binding = chartBinding(container);
      binding.sync({ spec: bars('Title one') });
      const dark = { ...DARK, darkMode: 'force' as const };
      expectInvalidSpec(() => binding.sync({ spec: misspelled('Title two'), appearance: dark }));
      expect(title(container)).toBe('Title one');
      expect(isDark(container, binding.instance)).toBe(false);
      expect(binding.accepted?.spec.chrome?.title).toBe('Title one');
      // The same draft on the next render is not replayed.
      expect(binding.sync({ spec: misspelled('Title two'), appearance: dark })).toBe('keep');
      expect(binding.sync({ spec: bars('Title three'), appearance: dark })).toBe('update');
      expect(title(container)).toBe('Title three');
      expect(isDark(container, binding.instance)).toBe(true);
    });

    it('restyles the accepted view while an unchanged rejected draft is held', () => {
      const container = createContainer();
      const binding = chartBinding(container);
      binding.sync({ spec: bars('Title one') });
      expectInvalidSpec(() => binding.sync({ spec: misspelled('Title two') }));
      const dark = { ...DARK, darkMode: 'force' as const };
      expect(binding.sync({ spec: misspelled('Title two'), appearance: dark })).toBe('restyle');
      expect(isDark(container, binding.instance)).toBe(true);
      expect(title(container)).toBe('Title one');
      expect(binding.sync({ spec: misspelled('Title two'), appearance: dark })).toBe('keep');
    });

    it('reports a rejected draft again after the input returned to the accepted spec', () => {
      const container = createContainer();
      const binding = chartBinding(container);
      binding.sync({ spec: bars('Title one') });
      expectInvalidSpec(() => binding.sync({ spec: misspelled('Title two') }));
      expect(binding.sync({ spec: bars('Title one') })).toBe('keep');
      expectInvalidSpec(() => binding.sync({ spec: misspelled('Title two') }));
    });

    it('does not apply rejected appearance on a concurrent or subsequent structural change', () => {
      const container = createContainer();
      const binding = chartBinding(container);
      binding.sync({ spec: bars('Title one') });
      const bad = {
        spec: misspelled('Title two'),
        appearance: { ...DARK, darkMode: 'force' as const },
      };
      expectInvalidSpec(() => binding.sync({ ...bad, structure: { rowHover: true } }));
      expect([title(container), isDark(container, binding.instance)]).toEqual(['Title one', false]);
      binding.sync({ ...bad, structure: { rowHover: false } });
      expect([title(container), isDark(container, binding.instance)]).toEqual(['Title one', false]);
      binding.sync({ ...bad, structure: { rowHover: false }, spec: bars('Title corrected') });
      expect([title(container), isDark(container, binding.instance)]).toEqual([
        'Title corrected',
        true,
      ]);
    });

    it('retries creation after a rejected first spec', () => {
      const container = createContainer();
      const binding = chartBinding(container);
      expectInvalidSpec(() => binding.sync({ spec: misspelled('Title one') }));
      expect(binding.instance).toBeUndefined();
      expect(container.querySelector('svg')).toBeNull();
      expectInvalidSpec(() => binding.sync({ spec: misspelled('Title one') }));
      expect(binding.sync({ spec: bars('Title one') })).toBe('create');
      expect(title(container)).toBe('Title one');
    });

    it('rejects a missing spec without mounting', () => {
      const container = createContainer();
      const binding = chartBinding(container);
      expectInvalidSpec(() => binding.sync({ spec: null as unknown as ChartSpec }));
      expect(binding.instance).toBeUndefined();
      expect(container.childElementCount).toBe(0);
    });
  });

  describe('structural changes', () => {
    it('recreates with the accepted spec while a rejected draft is held', () => {
      const container = createContainer();
      const binding = chartBinding(container);
      binding.sync({ spec: bars('Title one') });
      expectInvalidSpec(() => binding.sync({ spec: misspelled('Title two') }));
      const svg = container.querySelector('svg');
      const action = binding.sync({ spec: misspelled('Title two'), structure: { rowHover: true } });
      expect(action).toBe('recreate');
      expect(container.querySelector('svg')).not.toBe(svg);
      expect(title(container)).toBe('Title one');
      expect(binding.accepted?.structure).toEqual({ rowHover: true });
    });

    it('validates a new draft before teardown and recreates on the accepted spec', () => {
      const container = createContainer();
      const binding = chartBinding(container);
      binding.sync({ spec: bars('Title one') });
      expectInvalidSpec(() =>
        binding.sync({ spec: misspelled('Title two'), structure: { rowHover: true } }),
      );
      expect(title(container)).toBe('Title one');
      expect(binding.accepted?.structure).toEqual({ rowHover: true });
      expect(binding.sync({ spec: misspelled('Title two'), structure: { rowHover: true } })).toBe(
        'keep',
      );
    });

    it('surfaces a simultaneous preflight and structural failure after restoring the view', () => {
      const container = createContainer();
      const family = chartFamily(container);
      const binding = createMountBinding({
        ...family,
        create(m) {
          if (m.structure?.rowHover) throw new Error('Unsupported structure');
          return family.create(m);
        },
      });
      binding.sync({ spec: bars('Accepted') });
      const draft = { spec: misspelled('Invalid'), structure: { rowHover: true } };
      expect(() => binding.sync(draft)).toThrow(
        expect.objectContaining({
          errors: [
            expect.objectContaining({
              code: 'INVALID_SPEC',
              errors: [
                expect.objectContaining({ path: '/chrome/subtitel', code: 'INVALID_VALUE' }),
              ],
            }),
            new Error('Unsupported structure'),
          ],
        }),
      );
      expect(title(container)).toBe('Accepted');
      expect(binding.sync(draft)).toBe('keep');
      binding.dispose();
    });

    it.each([true, false])('remembers a rejected prop across a handle edit (valid %s)', (valid) => {
      const container = createContainer();
      const binding = chartBinding(container);
      binding.sync({ spec: bars('Original') });
      expectInvalidSpec(() => binding.sync({ spec: misspelled('Refused prop') }));
      if (valid) binding.replaceSpec(bars('Handle'));
      else expectInvalidSpec(() => binding.replaceSpec(misspelled('Invalid handle')));
      expect(binding.sync({ spec: misspelled('Refused prop') })).toBe('keep');
      expect(title(container)).toBe(valid ? 'Handle' : 'Original');
      binding.sync({ spec: bars('Retry') });
      expect(title(container)).toBe('Retry');
      binding.dispose();
    });

    it('reports both creation errors and recovers when the structural option is removed', () => {
      const container = createContainer();
      const family = chartFamily(container);
      const binding = createMountBinding({
        ...family,
        create(m) {
          if (m.structure?.rowHover) throw new Error(String(m.spec.chrome?.title));
          return family.create(m);
        },
      });
      binding.sync({ spec: bars('Original') });
      const dark = { ...DARK, darkMode: 'force' as const };
      expectInvalidSpec(() =>
        binding.sync({ spec: misspelled('Prior refusal'), appearance: dark }),
      );
      expect(() => binding.sync({ spec: bars('Changed'), structure: { rowHover: true } })).toThrow(
        expect.objectContaining({ errors: [new Error('Changed'), new Error('Original')] }),
      );
      expect(title(container)).toBe('Original');
      expect(binding.sync({ spec: bars('Changed'), structure: { rowHover: true } })).toBe('keep');
      expect(title(container)).toBe('Original');
      const next = { spec: bars('Changed'), structure: { rowHover: true }, appearance: dark };
      expect(binding.sync(next)).toBe('restyle');
      expect(isDark(container, binding.instance)).toBe(true);
      expect(title(container)).toBe('Original');
      binding.sync({ spec: bars('Title recovered') });
      expect(title(container)).toBe('Title recovered');
    });

    it('keeps a working structure after a rejected option change on a held draft', () => {
      const container = createContainer();
      const family = chartFamily(container);
      const binding = createMountBinding({
        ...family,
        create(m) {
          if (m.structure?.rowHover) throw new Error('Unsupported structure');
          return family.create(m);
        },
      });
      binding.sync({ spec: bars('Accepted') });
      const draft = misspelled('Invalid');
      expectInvalidSpec(() => binding.sync({ spec: draft }));
      const changed = { spec: draft, structure: { rowHover: true } };
      expect(() => binding.sync(changed)).toThrow('Unsupported structure');
      expect(title(container)).toBe('Accepted');
      expect(binding.sync(changed)).toBe('keep');
      const restyled = { ...changed, appearance: { ...DARK, darkMode: 'force' as const } };
      expect(binding.sync(restyled)).toBe('restyle');
      expect(isDark(container, binding.instance)).toBe(true);
      expect(title(container)).toBe('Accepted');
      expect(binding.sync(restyled)).toBe('keep');
      binding.sync({ spec: bars('Corrected') });
      expect(title(container)).toBe('Corrected');
      binding.dispose();
    });

    it('restores the view after a mount rejects recreation and retries only a corrected edit', () => {
      const container = createContainer();
      const binding = chartBinding(container, { validate: false });
      binding.sync({ spec: bars('Title one') });
      expectInvalidSpec(() =>
        binding.sync({ spec: misspelled('Title two'), structure: { rowHover: true } }),
      );
      expect(title(container)).toBe('Title one');
      expect(binding.sync({ spec: misspelled('Title two'), structure: { rowHover: true } })).toBe(
        'keep',
      );
      expect(binding.sync({ spec: bars('Title three'), structure: { rowHover: true } })).toBe(
        'update',
      );
      expect(title(container)).toBe('Title three');
    });
  });

  describe('controlled highlight', () => {
    it('applies a controlled highlight, clears it once and then follows the spec', () => {
      const container = createContainer();
      const binding = chartBinding(container);
      binding.sync({ spec: bars('Title one'), cues: { highlight: ['p'] } });
      expect(fills(container).q).toBe(MUTED);
      expect(fills(container).p).not.toBe(MUTED);
      expect(binding.sync({ spec: bars('Title one'), cues: { highlight: null } })).toBe('update');
      expect(Object.values(fills(container))).not.toContain(MUTED);
      expect(binding.sync({ spec: bars('Title one'), cues: { highlight: null } })).toBe('keep');
      // The clear was spent, so the authored highlight on q applies again.
      binding.sync({ spec: bars('Title two'), cues: { highlight: null } });
      expect(fills(container).p).toBe(MUTED);
      expect(fills(container).q).not.toBe(MUTED);
    });

    it('stops overriding when the highlight is released, without redrawing', () => {
      const container = createContainer();
      const binding = chartBinding(container);
      binding.sync({ spec: bars('Title one'), cues: { highlight: ['p'] } });
      expect(binding.sync({ spec: bars('Title one'), cues: {} })).toBe('keep');
      expect(fills(container).q).toBe(MUTED);
      binding.sync({ spec: bars('Title two') });
      expect(fills(container).p).toBe(MUTED);
      // Controlling it again issues it again.
      expect(binding.sync({ spec: bars('Title two'), cues: { highlight: ['p'] } })).toBe('update');
      expect(fills(container).q).toBe(MUTED);
    });

    it('does not hand a released highlight to a recreated instance', () => {
      const container = createContainer();
      const binding = chartBinding(container);
      binding.sync({ spec: bars('Title one'), cues: { highlight: ['p'] } });
      binding.sync({ spec: bars('Title one') });
      expect(binding.sync({ spec: bars('Title one'), structure: { rowHover: true } })).toBe(
        'recreate',
      );
      expect(fills(container).p).toBe(MUTED);
      expect(fills(container).q).not.toBe(MUTED);
    });

    it('sends a controlled highlight with every spec update', () => {
      const container = createContainer();
      const binding = chartBinding(container);
      binding.sync({ spec: bars('Title one'), cues: { highlight: ['p'] } });
      binding.sync({ spec: bars('Title two'), cues: { highlight: ['p'] } });
      expect(fills(container).q).toBe(MUTED);
      expect(fills(container).p).not.toBe(MUTED);
    });
  });

  it('updates for a revision change alone, and edits carry the new revision', () => {
    const container = createContainer();
    const binding = chartBinding(container);
    const onEdit = vi.fn();
    const input = (revision: number) => ({
      spec: bars('Title one'),
      structure: { interaction: 'edit' as const },
      revision,
      callbacks: { onEdit },
    });
    binding.sync(input(1));
    expect(binding.sync(input(2))).toBe('update');
    binding.instance!.select({ type: 'chrome', key: 'title' });
    container
      .querySelector('svg')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    expect(onEdit).toHaveBeenCalledExactlyOnceWith({
      revision: 2,
      ops: [{ op: 'remove', path: '/chrome/title' }],
    });
  });

  it('calls a handler supplied after creation, then its replacement', () => {
    const container = createContainer();
    const binding = chartBinding(container);
    binding.sync({ spec: bars('Title one') });
    const click = () =>
      container
        .querySelector('.oc-mark-rect')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const first = vi.fn();
    const second = vi.fn();
    expect(binding.sync({ spec: bars('Title one'), callbacks: { onMarkClick: first } })).toBe(
      'keep',
    );
    click();
    expect(first).toHaveBeenCalledOnce();
    binding.sync({ spec: bars('Title one'), callbacks: { onMarkClick: second } });
    click();
    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledOnce();
    expect(second.mock.calls[0]?.[0]).toMatchObject({ datum: { x: 'A', s: 'p' } });
  });

  it('disposes the instance and its callbacks, and mounts afresh on the next sync', () => {
    const container = createContainer();
    const binding = chartBinding(container);
    const onMarkClick = vi.fn();
    binding.sync({ spec: bars('Title one'), callbacks: { onMarkClick } });
    const stale = binding.callback('onMarkClick');
    binding.dispose();
    expect(container.querySelector('svg')).toBeNull();
    expect(binding.instance).toBeUndefined();
    expect(binding.accepted).toBeUndefined();
    stale({} as MarkEvent);
    expect(onMarkClick).not.toHaveBeenCalled();
    binding.dispose();
    expect(binding.sync({ spec: bars('Title one') })).toBe('create');
    expect(title(container)).toBe('Title one');
  });
});

describe('createMountBinding with a family switch', () => {
  type Spec = ChartSpec | TableSpec;
  type Instance = BindableInstance<Spec, object>;
  const isTable = (spec: Spec): spec is TableSpec => 'type' in spec && spec.type === 'table';
  const table = (): TableSpec => ({
    type: 'table',
    data: [{ name: 'Ada' }],
    columns: [{ key: 'name', label: 'Name' }],
  });

  function switchingBinding(container: HTMLElement) {
    return createMountBinding<Instance, Spec>({
      validate: assertValid,
      structureOf: (spec) => ('type' in spec ? spec.type : 'chart'),
      create: (m) =>
        (isTable(m.spec)
          ? createTable(container, m.spec, { autoResize: false })
          : createChart(container, m.spec, { autoResize: false })) as Instance,
    });
  }

  it('rejects an unknown family before tearing down the accepted chart', () => {
    const container = createContainer();
    const binding = switchingBinding(container);
    binding.sync({ spec: bars('Title one') });
    const svg = container.querySelector('svg');
    expectInvalidSpec(() =>
      binding.sync({ spec: { ...table(), type: 'tabel' } as unknown as Spec }),
    );
    expect(container.querySelector('svg')).toBe(svg);
    expect(title(container)).toBe('Title one');
    expect(binding.sync({ spec: table() })).toBe('recreate');
    expect(container.querySelector('.oc-mark-rect')).toBeNull();
    expect(title(container)).toBeUndefined();
    expect(container.querySelector('tbody')?.textContent).toBe('Ada');
  });
});

describe('createMountBinding with a table', () => {
  const people = (title: string): TableSpec => ({
    type: 'table',
    chrome: { title },
    data: [{ name: 'Ada' }, { name: 'Grace' }, { name: 'Edsger' }],
    columns: [{ key: 'name', label: 'Name' }],
  });

  it('keeps the focused cell through an equivalent sync, a restyle and an update', () => {
    const container = createContainer();
    const binding = createMountBinding<TableInstance, TableSpec>({
      create: (m) => createTable(container, m.spec, { ...m.appearance, autoResize: false }),
    });
    binding.sync({ spec: people('People') });
    const body = container.querySelector<HTMLElement>('tbody')!;
    body.focus();
    body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    const focused = () => container.querySelector('.oc-table-cell-focus')?.textContent;
    const before = focused();
    expect(before).toBe('Grace');
    expect(binding.sync({ spec: people('People') })).toBe('keep');
    expect(focused()).toBe(before);
    expect(binding.sync({ spec: people('People'), appearance: { darkMode: 'force' } })).toBe(
      'restyle',
    );
    expect(container.classList.contains('oc-dark')).toBe(true);
    expect(focused()).toBe(before);
    expect(binding.sync({ spec: people('Pioneers'), appearance: { darkMode: 'force' } })).toBe(
      'update',
    );
    expect(container.querySelector('.oc-table-title')?.textContent).toBe('Pioneers');
    expect(focused()).toBe(before);
  });
});

describe('createMountBinding entrance handoff', () => {
  let clock: FrameClock;
  let fake: ReturnType<typeof createFakeObserver>;

  const graphSpec = (): GraphSpec =>
    ({
      type: 'graph',
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      edges: [
        { source: 'a', target: 'b' },
        { source: 'b', target: 'c' },
      ],
      layout: { type: 'force', warmup: 30 },
    }) as GraphSpec;

  beforeEach(() => {
    clock = installFrameClock();
    fake = createFakeObserver();
    setObserverFactory(fake.factory);
    stubPageLayout();
    vi.spyOn(GraphCanvasRenderer.prototype, 'render').mockImplementation(() => {});
  });

  afterEach(() => {
    setObserverFactory(null);
    clock.restore();
  });

  /** Graphs report their entrance as `entrancePlayed`; the binding reads it directly. */
  function graphBinding(container: HTMLElement) {
    return createMountBinding<GraphInstance, GraphSpec, object, { legend: boolean }>({
      create: (m) => {
        const graph = createGraph(container, m.spec, {
          legend: m.structure?.legend ?? false,
          suppressEntrance: m.suppressEntrance,
        });
        return graph;
      },
    });
  }

  it('keeps a waiting entrance armed and suppresses a played one', async () => {
    const container = createContainer(800, 600);
    const binding = graphBinding(container);
    binding.sync({ spec: graphSpec(), structure: { legend: false } });
    await Promise.resolve();
    clock.pump(0);
    expect(binding.instance!.entrancePlayed).toBe(false);

    expect(binding.sync({ spec: graphSpec(), structure: { legend: true } })).toBe('recreate');
    await Promise.resolve();
    clock.pump(50);
    expect(binding.instance!.entrancePlayed).toBe(false);
    fake.fire(container, 1, 600);
    clock.pump(100);
    expect(binding.instance!.entrancePlayed).toBe(true);

    expect(binding.sync({ spec: graphSpec(), structure: { legend: false } })).toBe('recreate');
    await Promise.resolve();
    clock.pump(150);
    expect(binding.instance!.entrancePlayed).toBe(true);
    expect(fake.observed.size).toBe(0);
    binding.dispose();
  });
});

describe('samePlainData', () => {
  it.each([
    ['equal nested records', { a: [1, { b: 'x' }] }, { a: [1, { b: 'x' }] }, true],
    ['undefined keys as absent', { a: 1, b: undefined }, { a: 1 }, true],
    ['NaN', { v: Number.NaN }, { v: Number.NaN }, true],
    ['dates by time', new Date(5), new Date(5), true],
    ['different dates', new Date(5), new Date(6), false],
    ['sparse draft against populated data', Array(1), [{ v: 1 }], false],
    ['array order', [1, 2], [2, 1], false],
    ['array length', [1], [1, undefined], false],
    ['null against undefined', { a: null }, {}, false],
    ['a record against an array', {}, [], false],
    ['distinct functions', { f: () => 1 }, { f: () => 1 }, false],
    ['distinct class instances', new Map(), new Map(), false],
  ])('compares %s', (_name, a, b, expected) => {
    expect(samePlainData(a, b)).toBe(expected);
  });

  it('rejects unequal cycles in either direction without treating shared rows as cycles', () => {
    const row: Record<string, unknown> = {};
    row.link = row;
    const other: Record<string, unknown> = {};
    other.link = { link: other };
    expect(samePlainData(row, other)).toBe(false);
    expect(samePlainData(other, row)).toBe(false);
    expect(samePlainData([row, row], [row, { link: row }])).toBe(false);
    const repeated = { v: 1 };
    expect(samePlainData([repeated, repeated], [{ v: 1 }, { v: 1 }])).toBe(true);
  });

  it('compares cyclic data without overflowing', () => {
    const a: Record<string, unknown> = { v: 1 };
    a.self = a;
    const b: Record<string, unknown> = { v: 1 };
    b.self = b;
    expect(samePlainData(a, b)).toBe(true);
    expect(samePlainData(a, { v: 2, self: a })).toBe(false);
  });
});

it('compares refused switches with bigints, cycles and edited theme leaves by content', () => {
  const spec = { data: [{ value: 1n }], self: undefined as unknown };
  spec.self = spec;
  const look = { theme: { colors: { text: '#123456' } } };
  const matches = captureMountDraft(spec, look);
  expect(matches.matchesSpec(structuredClone(spec))).toBe(true);
  expect(matches.matchesAppearance(structuredClone(look))).toBe(true);
  spec.data[0]!.value = 2n;
  look.theme.colors.text = '#654321';
  expect(matches.matchesSpec(spec)).toBe(false);
  expect(matches.matchesAppearance(look)).toBe(false);
});
