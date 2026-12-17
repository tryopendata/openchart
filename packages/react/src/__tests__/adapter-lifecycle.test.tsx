/**
 * React-specific behavior of the shared binding: family switches under Visualization,
 * structural recreation, entrance handoff, controlled cues, hook layout publication,
 * controlled tables and server rendering. Every case drives the real components.
 */
import type {
  BarListSpec,
  ChartLayout,
  ChartSpec,
  SortState,
  TableSpec,
  VizSpec,
} from '@opendata-ai/openchart-core';
import type { ChartInstance, TableMountOptions } from '@opendata-ai/openchart-vanilla';
import { act, fireEvent, render, waitFor } from '@testing-library/react';
import {
  Component,
  createRef,
  type ReactNode,
  type Ref,
  StrictMode,
  useImperativeHandle,
  useState,
} from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import fixtures from '../../../../scripts/verification/inputs.json';
import { createFakeObserver } from '../../../vanilla/src/__test-fixtures__/visibility';
import { setObserverFactory } from '../../../vanilla/src/visibility';
import { BarList } from '../BarList';
import { Chart, type ChartHandle } from '../Chart';
import { DataTable, type DataTableHandle } from '../DataTable';
import { GeoMap } from '../GeoMap';
import { Graph } from '../Graph';
import { type UseChartOptions, useChart } from '../hooks';
import { useTable } from '../hooks/useTable';
import { Race } from '../Race';
import { Sankey } from '../Sankey';
import { TileMap } from '../TileMap';
import { Visualization } from '../Visualization';

const INK = '#123456';
const NEXT_INK = '#654321';
const OTHER_INK = '#0a0b0c';
const ink = (color: string) => ({ colors: { text: color } });

function fixture<S = VizSpec>(kind: string, title: string): S {
  const row = fixtures.find(
    ({ spec }) => ('type' in spec ? spec.type : 'layer' in spec ? 'layer' : 'chart') === kind,
  );
  if (!row) throw new Error(`Missing verification input for ${kind}`);
  return { ...row.spec, chrome: { ...row.spec.chrome, title }, animation: false } as S;
}

const bars = (title: string, extra: Partial<ChartSpec> = {}): ChartSpec => ({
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
    color: { field: 's', type: 'nominal' },
  },
  ...extra,
});

const withBadLocale = <S,>(spec: S) => ({ ...spec, locale: 5 }) as unknown as S;

/** Fill per drawn series. A series outside a highlight is muted. */
function fills(container: HTMLElement): Record<string, string | null> {
  return Object.fromEntries(
    [...container.querySelectorAll<SVGGElement>('.oc-mark-rect')].map((group) => [
      group.getAttribute('data-series'),
      group.querySelector('path')?.getAttribute('fill') ?? null,
    ]),
  );
}

/** What a reader sees of a table: visible rows, pager, sorted headers and the focused cell. */
function readTable(container: HTMLElement) {
  const grid = () => container.querySelector<HTMLElement>('tbody[tabindex]')!;
  const button = (label: string) =>
    container.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!.disabled
      ? 'disabled'
      : 'enabled';
  return {
    grid,
    read: () => ({
      rows: [...container.querySelectorAll('tbody tr')].map(
        (row) => row.firstElementChild!.textContent,
      ),
      info: container.querySelector('.oc-table-pagination-info')?.textContent,
      previous: button('Previous page'),
      next: button('Next page'),
      sorted: [...container.querySelectorAll('th[aria-sort]')]
        .filter((th) => th.getAttribute('aria-sort') !== 'none')
        .map((th) => `${th.textContent}:${th.getAttribute('aria-sort')}`),
    }),
    /** The focused cell's row and column, or null when the grid lost focus. */
    focused() {
      if (document.activeElement !== grid()) return null;
      const id = grid().getAttribute('aria-activedescendant');
      const cell = id ? document.getElementById(id) : null;
      if (!cell) return null;
      const index = [...cell.parentElement!.children].indexOf(cell);
      return {
        row: cell.parentElement!.firstElementChild!.textContent,
        column: container.querySelectorAll('thead th')[index]?.textContent,
      };
    },
  };
}

class Boundary extends Component<{ children: ReactNode; onError: (e: unknown) => void }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    this.props.onError(error);
  }
  render() {
    return this.state.failed ? <p>boundary</p> : this.props.children;
  }
}

afterEach(() => {
  vi.restoreAllMocks();
  setObserverFactory(null);
});

describe('Visualization family switches', () => {
  it('reports a misspelled BarList type and keeps the bars', () => {
    const reports: string[] = [];
    const onInvalidSpec = (error: Error) => reports.push(error.message);
    const list = fixture<BarListSpec>('barlist', 'Bar list title');
    const view = render(
      <Visualization spec={list} theme={ink(INK)} onInvalidSpec={onInvalidSpec} />,
    );
    const rows = view.container.querySelector('.oc-barlist-root')!.innerHTML;

    const typo = { ...list, type: 'barlis' } as unknown as VizSpec;
    view.rerender(
      <Visualization spec={typo} theme={ink(NEXT_INK)} onInvalidSpec={onInvalidSpec} />,
    );
    expect(reports).toHaveLength(1);
    expect(reports[0]).toContain('/type');
    expect(view.container.querySelector('.oc-chart-root')).toBeNull();
    // The refused draft's appearance never reaches the mounted bars.
    expect(view.container.querySelector('.oc-barlist-root')!.innerHTML).toBe(rows);

    // An independent restyle of the held draft applies without a second report.
    view.rerender(
      <Visualization spec={{ ...typo }} theme={ink(OTHER_INK)} onInvalidSpec={onInvalidSpec} />,
    );
    expect(reports).toHaveLength(1);
    expect(view.container.innerHTML.toLowerCase()).toContain(OTHER_INK);
    expect(view.container.textContent).toContain('Bar list title');

    view.rerender(
      <Visualization spec={fixture('table', 'Table title')} onInvalidSpec={onInvalidSpec} />,
    );
    expect(view.container.querySelector('.oc-barlist-root')).toBeNull();
    expect(view.container.textContent).toContain('Table title');
  });

  const cyclic = (spec: VizSpec) => {
    const draft = { ...spec, meta: {} as Record<string, unknown> };
    draft.meta.self = draft;
    return draft as unknown as VizSpec;
  };
  it.each([
    ['a bigint', (spec: VizSpec) => ({ ...spec, meta: { total: 10n } }) as unknown as VizSpec],
    ['a cycle', cyclic],
  ])('reports a refused switch holding %s once while its handler re-renders the parent', (_name, withExtra) => {
    const reports: string[] = [];
    const list = fixture<BarListSpec>('barlist', 'Bar list title');
    const typo = withExtra({ ...list, type: 'barlis' } as unknown as VizSpec);
    // A parent that shows the latest rejection re-renders with an equal, fresh draft each
    // time. The cap ends the loop the content identity exists to prevent.
    function Parent({ spec, color }: { spec: () => VizSpec; color: string }) {
      const [, setError] = useState<Error | null>(null);
      return (
        <Visualization
          spec={spec()}
          theme={ink(color)}
          onInvalidSpec={(error) => {
            reports.push(error.message);
            if (reports.length < 5) setError(error);
          }}
        />
      );
    }
    const view = render(<Parent spec={() => list} color={INK} />);
    const rows = view.container.querySelector('.oc-barlist-root')!.innerHTML;

    view.rerender(<Parent spec={() => withExtra(typo)} color={NEXT_INK} />);
    expect(reports).toEqual([expect.stringContaining('/type')]);
    // The refused draft's appearance never reaches the mounted bars.
    expect(view.container.querySelector('.oc-barlist-root')!.innerHTML).toBe(rows);

    // An independent restyle of the held draft applies without a second report.
    view.rerender(<Parent spec={() => withExtra(typo)} color={OTHER_INK} />);
    expect(reports).toHaveLength(1);
    expect(view.container.innerHTML.toLowerCase()).toContain(OTHER_INK);
    expect(view.container.textContent).toContain('Bar list title');

    view.rerender(<Parent spec={() => fixture('table', 'Table title')} color={OTHER_INK} />);
    expect(view.container.querySelector('.oc-barlist-root')).toBeNull();
    expect(view.container.textContent).toContain('Table title');
    expect(reports).toHaveLength(1);
  });

  it('keeps the figure for a null root and forwards same-family drafts to the child', () => {
    const reports: string[] = [];
    const onInvalidSpec = (error: Error) => reports.push(error.message);
    const list = fixture<BarListSpec>('barlist', 'Bar list title');
    const view = render(<Visualization spec={list} onInvalidSpec={onInvalidSpec} />);

    view.rerender(
      <Visualization spec={null as unknown as VizSpec} onInvalidSpec={onInvalidSpec} />,
    );
    expect(reports).toEqual([expect.stringContaining('non-null object')]);
    view.rerender(<Visualization spec={withBadLocale(list)} onInvalidSpec={onInvalidSpec} />);
    expect(reports[1]).toContain('/locale');
    expect(view.container.textContent).toContain('Bar list title');

    view.rerender(
      <Visualization spec={fixture('barlist', 'Retried title')} onInvalidSpec={onInvalidSpec} />,
    );
    expect(view.container.textContent).toContain('Retried title');
  });

  it('sends a refused switch to the error boundary when there is no handler', () => {
    const errors: unknown[] = [];
    const list = fixture<BarListSpec>('barlist', 'Bar list title');
    const tree = (spec: VizSpec) => (
      <Boundary onError={(error) => errors.push(error)}>
        <Visualization spec={spec} />
      </Boundary>
    );
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const view = render(tree(list));
    view.rerender(tree({ ...list, type: 'barlis' } as unknown as VizSpec));
    expect(errors).toEqual([expect.objectContaining({ code: 'INVALID_SPEC' })]);
  });
});

describe('Chart callbacks and recreation', () => {
  const drawing: ChartSpec = {
    mark: 'line',
    animation: false,
    data: [2000, 2005, 2010, 2015, 2020].map((year, i) => ({ year: `${year}`, value: 100 + i })),
    encoding: {
      x: { field: 'year', type: 'temporal' },
      y: { field: 'value', type: 'quantitative' },
    },
    youDrawIt: { from: '2010' },
  } as ChartSpec;

  it('delivers a reveal handler supplied after mount', () => {
    type Guess = Array<{ x: string | number; y: number }>;
    const ref = createRef<ChartHandle>();
    const view = render(<Chart ref={ref} spec={drawing} />);
    const first: Guess[] = [];
    const latest: Guess[] = [];
    view.rerender(<Chart ref={ref} spec={drawing} onReveal={(guess) => first.push(guess)} />);
    view.rerender(<Chart ref={ref} spec={drawing} onReveal={(guess) => latest.push(guess)} />);

    // The reader draws a flat line from the last known value (2010: 102) to the end.
    const chart = ref.current!.instance!;
    const { fromX, anchor, samples } = chart.layout.youDrawIt!;
    const overlay = view.container.querySelector('[data-ydi-overlay]')!;
    const pointer = (type: string, clientX: number) =>
      new PointerEvent(type, {
        bubbles: true,
        pointerId: 1,
        buttons: type === 'pointerup' ? 0 : 1,
        clientX,
        clientY: anchor!.y,
      });
    overlay.dispatchEvent(pointer('pointerdown', fromX));
    overlay.dispatchEvent(pointer('pointermove', samples.at(-1)!.px));
    overlay.dispatchEvent(pointer('pointerup', samples.at(-1)!.px));
    act(() => chart.revealDrawing());

    expect(latest).toEqual([
      [
        { x: '2015', y: 102 },
        { x: '2020', y: 102 },
      ],
    ]);
    expect(first).toEqual([]);
    expect(ref.current!.instance).toBe(chart);
  });

  it('recreates on the last good spec for a rejected structural update, then retries', () => {
    const reports: string[] = [];
    const onInvalidSpec = (error: Error) => reports.push(error.message);
    const ref = createRef<ChartHandle>();
    const view = render(
      <StrictMode>
        <Chart ref={ref} spec={bars('Good title')} onInvalidSpec={onInvalidSpec} />
      </StrictMode>,
    );
    const first = ref.current!.instance!;

    view.rerender(
      <StrictMode>
        <Chart
          ref={ref}
          spec={withBadLocale(bars('Bad title'))}
          selectionColor="#336699"
          onInvalidSpec={onInvalidSpec}
        />
      </StrictMode>,
    );
    expect(reports).toEqual([expect.stringContaining('/locale')]);
    const replaced = ref.current!.instance!;
    expect(replaced).not.toBe(first);
    expect(view.container.querySelectorAll('.oc-chart-root > svg')).toHaveLength(1);
    expect(replaced.export('svg')).toContain('Good title');
    expect(view.container.textContent).not.toContain('Bad title');

    view.rerender(
      <StrictMode>
        <Chart ref={ref} spec={bars('Retried title')} selectionColor="#336699" />
      </StrictMode>,
    );
    expect(ref.current!.instance).toBe(replaced);
    expect(view.container.textContent).toContain('Retried title');
  });

  it('keeps the handle on the live instance through StrictMode and recreation', () => {
    const ref = createRef<ChartHandle>();
    const view = render(
      <StrictMode>
        <Chart ref={ref} spec={bars('Handle')} interaction="select" />
      </StrictMode>,
    );
    view.rerender(
      <StrictMode>
        <Chart ref={ref} spec={bars('Handle')} interaction="select" renderer="svg" />
      </StrictMode>,
    );
    expect(view.container.querySelectorAll('.oc-chart-root > svg')).toHaveLength(1);
    const instance = ref.current!.instance as ChartInstance;
    expect(instance.export('svg')).toContain('Handle');

    // The handle drives the chart the reader sees, not one StrictMode or the swap retired.
    ref.current!.select({ type: 'chrome', key: 'title' }, { focus: false });
    expect(view.container.querySelector('.oc-title')?.getAttribute('data-selected')).toBe('true');
    expect(ref.current!.getSelectedElement()).toEqual({
      type: 'chrome',
      key: 'title',
      path: '/chrome/title',
    });
    expect(ref.current!.instance).toBe(instance);
  });

  it('releases a controlled highlight on undefined and clears once on null', () => {
    const view = render(<Chart spec={bars('Cues')} highlight={['q']} />);
    const highlighted = fills(view.container);
    expect(highlighted.p).not.toBe(highlighted.q);

    // Releasing control issues nothing: the mount keeps what it shows.
    view.rerender(<Chart spec={bars('Cues')} />);
    expect(fills(view.container)).toEqual(highlighted);
    // The next spec update brings the authored (absent) highlight back.
    view.rerender(<Chart spec={bars('Cues again')} />);
    const plain = fills(view.container);
    expect(plain.p).not.toBe(highlighted.p);

    const authored = bars('Authored', {
      encoding: { ...bars('').encoding, color: { field: 's', type: 'nominal', highlight: ['q'] } },
    });
    view.rerender(<Chart spec={authored} highlight={null} />);
    expect(fills(view.container)).toEqual(plain);
    // A committed clear is sent once; the next update shows the authored highlight.
    view.rerender(
      <Chart spec={{ ...authored, chrome: { title: 'Authored again' } }} highlight={null} />,
    );
    expect(fills(view.container)).toEqual(highlighted);
  });
});

describe('Chart entrance handoff on recreation', () => {
  const animated = { ...bars('Entrance'), animation: { enter: { trigger: 'mount' as const } } };
  const visible = { ...bars('Entrance'), animation: undefined } as ChartSpec;
  const rootSvg = (container: HTMLElement) => container.querySelector('.oc-chart-root > svg');

  it('skips a completed entrance on the new instance', async () => {
    vi.useFakeTimers();
    try {
      const view = render(<Chart spec={animated} />);
      expect(rootSvg(view.container)?.classList.contains('oc-animate')).toBe(true);
      await act(async () => {
        await vi.runAllTimersAsync();
      });
      expect(rootSvg(view.container)?.classList.contains('oc-animate')).toBe(false);
      view.rerender(<Chart spec={animated} rowHover />);
      expect(rootSvg(view.container)?.classList.contains('oc-animate')).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('plays a waiting entrance on the new instance once seen', async () => {
    const observer = createFakeObserver();
    setObserverFactory(observer.factory);
    const view = render(<Chart spec={visible} />);
    view.rerender(<Chart spec={visible} rowHover />);
    const root = view.container.querySelector('.oc-chart-root')!;
    act(() => {
      for (const target of observer.observed) observer.fire(target, 1, 400);
    });
    await waitFor(() =>
      expect(rootSvg(root as HTMLElement)?.classList.contains('oc-animate')).toBe(true),
    );
  });
});

describe('useChart layout publication', () => {
  type HostProps = {
    spec: ChartSpec;
    options?: UseChartOptions;
    handle: Ref<ChartInstance | null>;
  };
  const seen: ChartLayout[] = [];
  function Host({ spec, options, handle }: HostProps) {
    const { ref, chart, layout } = useChart(spec, options);
    useImperativeHandle(handle, () => chart, [chart]);
    if (layout && seen.at(-1) !== layout) seen.push(layout);
    return (
      <>
        <div ref={ref} />
        <output>
          {layout
            ? `${layout.theme.chrome.title.fontSize}|${layout.theme.isDark}|${layout.dimensions.width}`
            : ''}
        </output>
      </>
    );
  }

  it('follows restyles, CSS refresh and resize, and ignores a rejected change', () => {
    seen.length = 0;
    const handle = createRef<ChartInstance | null>();
    const reports: string[] = [];
    const onInvalidSpec = (error: Error) => reports.push(error.message);
    const options = { autoResize: false, onInvalidSpec };
    const view = render(<Host spec={bars('Layout')} options={options} handle={handle} />);
    const output = () => view.getByRole('status').textContent;
    const [, , width] = output()!.split('|');

    view.rerender(
      <Host spec={bars('Layout')} options={{ ...options, darkMode: 'force' }} handle={handle} />,
    );
    expect(output()).toContain('|true|');

    const host = handle.current!;
    const container = view.container.firstElementChild as HTMLElement;
    container.style.setProperty('--oc-title-size', '31px');
    act(() => host.refreshTheme());
    expect(output()!.startsWith('31|')).toBe(true);

    vi.spyOn(container, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 480, 400));
    act(() => host.resize());
    expect(output()).toBe(`31|true|${host.layout.dimensions.width}`);
    expect(output()).not.toContain(`|${width}`);

    const published = seen.length;
    view.rerender(
      <Host
        spec={withBadLocale(bars('Refused'))}
        options={{ ...options, darkMode: 'force' }}
        handle={handle}
      />,
    );
    expect(reports).toEqual([expect.stringContaining('/locale')]);
    expect(seen).toHaveLength(published);
    expect(handle.current).toBe(host);
  });

  it('publishes the layout after webfonts load', async () => {
    seen.length = 0;
    let resolve = () => {};
    const ready = new Promise<void>((done) => {
      resolve = done;
    });
    const original = Object.getOwnPropertyDescriptor(document, 'fonts');
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { check: (font: string) => !font.includes('PendingFace'), ready },
    });
    try {
      const handle = createRef<ChartInstance | null>();
      const spec = bars('Fonts', { theme: { fonts: { family: 'PendingFace' } } });
      render(<Host spec={spec} options={{ autoResize: false }} handle={handle} />);
      const before = seen.length;
      await act(async () => {
        resolve();
        await ready;
        await Promise.resolve();
      });
      expect(seen.length).toBeGreaterThan(before);
      expect(seen.at(-1)).toBe(handle.current!.layout);
    } finally {
      if (original) Object.defineProperty(document, 'fonts', original);
      else Object.defineProperty(document, 'fonts', { configurable: true, value: undefined });
    }
  });
});

describe('controlled tables update in place', () => {
  const table = fixture<TableSpec>('table', 'Controlled table');
  const query = String((table.data as Array<Record<string, unknown>>)[0]!.country);

  it('applies DataTable sort, search and page without moving focus', () => {
    const ref = createRef<DataTableHandle>();
    const tree = (state: {
      sort?: { column: string; direction: 'asc' | 'desc' } | null;
      search?: string;
      page?: number;
    }) => <DataTable ref={ref} spec={table} {...state} />;
    const view = render(tree({ sort: null, search: '', page: 0 }));
    const instance = ref.current!.instance;
    const column = table.columns![0]!.key;
    const grid = () => view.container.querySelector<HTMLElement>('tbody[tabindex]')!;
    act(() => grid().focus());
    const rows = () => [...view.container.querySelectorAll('tbody tr')].map((r) => r.textContent);
    const unsorted = rows();

    view.rerender(tree({ sort: { column, direction: 'desc' }, search: '', page: 0 }));
    expect(rows()).not.toEqual(unsorted);
    view.rerender(tree({ sort: { column, direction: 'desc' }, search: query, page: 0 }));
    expect(ref.current!.instance).toBe(instance);
    expect(instance!.getState()).toMatchObject({
      sort: { column, direction: 'desc' },
      search: query,
    });
    expect(rows().length).toBeLessThan(unsorted.length);
    expect(document.activeElement).toBe(grid());
  });

  type Reader = { sort: SortState | null; page: number };
  function ControlledHook({ sort, page }: Reader) {
    const { ref } = useTable(table, { externalState: { sort, search: '', page } });
    return <div ref={ref} />;
  }
  it.each([
    ['DataTable', (state: Reader) => <DataTable spec={table} search="" {...state} />],
    ['useTable', (state: Reader) => <ControlledHook {...state} />],
  ])('%s turns controlled pages and sorts in place under the focused cell', (_name, tree) => {
    const view = render(tree({ sort: null, page: 0 }));
    const reader = readTable(view.container);
    act(() => reader.grid().focus());
    fireEvent.keyDown(reader.grid(), { key: 'ArrowDown' });
    fireEvent.keyDown(reader.grid(), { key: 'ArrowRight' });
    expect(reader.focused()).toEqual({ row: 'China', column: 'Population' });

    view.rerender(tree({ sort: null, page: 1 }));
    expect(reader.read()).toEqual({
      rows: ['United Kingdom', 'France', 'South Korea', 'Canada'],
      info: 'Showing 9-12 of 12',
      previous: 'enabled',
      next: 'disabled',
      sorted: [],
    });
    // Focus follows its row while the row is visible, else the first visible row, same column.
    expect(reader.focused()).toEqual({ row: 'United Kingdom', column: 'Population' });

    view.rerender(tree({ sort: { column: 'country', direction: 'asc' }, page: 1 }));
    expect(reader.read()).toEqual({
      rows: ['Mexico', 'South Korea', 'United Kingdom', 'United States'],
      info: 'Showing 9-12 of 12',
      previous: 'enabled',
      next: 'disabled',
      sorted: ['Country:ascending'],
    });
    expect(reader.focused()).toEqual({ row: 'United Kingdom', column: 'Population' });

    view.rerender(tree({ sort: { column: 'country', direction: 'desc' }, page: 1 }));
    expect(reader.read()).toEqual({
      rows: ['France', 'China', 'Canada', 'Brazil'],
      info: 'Showing 9-12 of 12',
      previous: 'enabled',
      next: 'disabled',
      sorted: ['Country:descending'],
    });
    expect(reader.focused()).toEqual({ row: 'France', column: 'Population' });

    view.rerender(tree({ sort: { column: 'country', direction: 'desc' }, page: 0 }));
    expect(reader.read()).toEqual({
      rows: [
        'United States',
        'United Kingdom',
        'South Korea',
        'Mexico',
        'Japan',
        'Indonesia',
        'India',
        'Germany',
      ],
      info: 'Showing 1-8 of 12',
      previous: 'disabled',
      next: 'enabled',
      sorted: ['Country:descending'],
    });
    expect(reader.focused()).toEqual({ row: 'United States', column: 'Population' });
  });

  type RowClick = (row: Record<string, unknown>) => void;
  function ClickHook({ onRowClick }: { onRowClick?: RowClick }) {
    const { ref } = useTable(table, { onRowClick });
    return <div ref={ref} />;
  }
  it.each([
    ['DataTable', (onRowClick?: RowClick) => <DataTable spec={table} onRowClick={onRowClick} />],
    ['useTable', (onRowClick?: RowClick) => <ClickHook onRowClick={onRowClick} />],
  ])('%s takes a row handler added, replaced or removed late without a rebuild', (_name, tree) => {
    const view = render(tree());
    const reader = readTable(view.container);
    // The reader sorts, pages and focuses a cell in an uncontrolled table.
    fireEvent.click(view.getByRole('button', { name: 'Sort by Country' }));
    fireEvent.click(view.getByRole('button', { name: 'Next page' }));
    act(() => reader.grid().focus());
    fireEvent.keyDown(reader.grid(), { key: 'ArrowDown' });
    fireEvent.keyDown(reader.grid(), { key: 'ArrowRight' });
    const seen = reader.read();
    expect(seen.rows).toEqual(['Mexico', 'South Korea', 'United Kingdom', 'United States']);
    expect(seen.sorted).toEqual(['Country:ascending']);
    expect(reader.focused()).toEqual({ row: 'South Korea', column: 'Population' });
    const clickRow = (index: number) =>
      fireEvent.click(view.container.querySelectorAll('tbody tr')[index]!);

    const clicked: string[] = [];
    view.rerender(tree((row) => clicked.push(`first:${row.country}`)));
    clickRow(0);
    view.rerender(tree((row) => clicked.push(`latest:${row.country}`)));
    clickRow(3);
    view.rerender(tree());
    clickRow(1);
    expect(clicked).toEqual(['first:Mexico', 'latest:United States']);
    expect(reader.read()).toEqual(seen);
    expect(reader.focused()).toEqual({ row: 'South Korea', column: 'Population' });
  });

  it('applies useTable external state and selection without recreating', () => {
    let current: ReturnType<typeof useTable> | undefined;
    function Host(options: TableMountOptions) {
      current = useTable(table, options);
      return <div ref={current.ref} />;
    }
    const column = table.columns![1]!.key;
    const view = render(<Host interaction="select" externalState={{ search: '' }} />);
    const instance = current!.table;
    const grid = () => view.container.querySelector<HTMLElement>('tbody[tabindex]')!;
    act(() => grid().focus());

    view.rerender(
      <Host
        interaction="select"
        externalState={{ search: query }}
        selectedElement={{ type: 'column', key: column, index: 1, path: '/columns/1' } as never}
      />,
    );
    expect(current!.table).toBe(instance);
    expect(current!.state.search).toBe(query);
    expect(view.container.querySelector('th[data-selected]')?.textContent).toBe(
      view.container.querySelectorAll('th')[1]!.textContent,
    );
    expect(document.activeElement).toBe(grid());
  });
});

describe('server rendering', () => {
  it.each([
    ['Chart', () => <Chart spec={bars('Server')} />],
    ['DataTable', () => <DataTable spec={fixture('table', 'Server')} />],
    ['Graph', () => <Graph spec={fixture('graph', 'Server')} />],
    ['Sankey', () => <Sankey spec={fixture('sankey', 'Server')} />],
    ['TileMap', () => <TileMap spec={fixture('tilemap', 'Server')} />],
    ['BarList', () => <BarList spec={fixture('barlist', 'Server')} />],
    ['GeoMap', () => <GeoMap spec={fixture('map', 'Server')} />],
    ['Race', () => <Race spec={fixture('race', 'Server')} />],
    ['Visualization', () => <Visualization spec={fixture('sankey', 'Server')} theme={ink(INK)} />],
  ])('%s renders its host element without touching the DOM', (_name, element) => {
    expect(renderToString(element())).toMatch(/^<div class="oc-[a-z-]*root"/);
  });
});

describe('hooks share the component protocol', () => {
  let live: unknown;
  function ChartHook({ spec, options }: { spec: ChartSpec; options: UseChartOptions }) {
    const { ref, chart } = useChart(spec, options);
    live = chart;
    return <div ref={ref} />;
  }
  function TableHook({
    spec,
    options,
  }: {
    spec: TableSpec;
    options: TableMountOptions & { onInvalidSpec?: (e: Error) => void };
  }) {
    const { ref, table } = useTable(spec, options);
    live = table;
    return <div ref={ref} />;
  }
  const hooks = [
    {
      name: 'useChart',
      spec: (title: string) => bars(title),
      view: (spec: VizSpec, options: UseChartOptions) => (
        <ChartHook spec={spec as ChartSpec} options={{ autoResize: false, ...options }} />
      ),
    },
    {
      name: 'useTable',
      spec: (title: string) => fixture<TableSpec>('table', title),
      view: (spec: VizSpec, options: UseChartOptions) => (
        <TableHook
          spec={spec as TableSpec}
          options={{ ...(options as TableMountOptions), externalState: { search: '' } }}
        />
      ),
    },
  ];

  it.each(hooks)('$name rejects a combined edit, restyles the held draft and retries', (hook) => {
    const reports: string[] = [];
    const onInvalidSpec = (error: Error) => reports.push(error.message);
    const html = () => view.container.innerHTML.toLowerCase();
    const view = render(hook.view(hook.spec('Accepted'), { theme: ink(INK), onInvalidSpec }));
    const instance = live;
    expect(instance).toBeTruthy();

    view.rerender(
      hook.view(withBadLocale(hook.spec('Refused')), { theme: ink(NEXT_INK), onInvalidSpec }),
    );
    expect(reports).toEqual([expect.stringContaining('/locale')]);
    expect(html()).toContain(INK);
    expect(html()).not.toContain(NEXT_INK);

    view.rerender(
      hook.view(withBadLocale(hook.spec('Refused')), { theme: ink(OTHER_INK), onInvalidSpec }),
    );
    expect(reports).toHaveLength(1);
    expect(html()).toContain(OTHER_INK);
    expect(view.container.textContent).toContain('Accepted');

    view.rerender(hook.view(hook.spec('Retried'), { theme: ink(NEXT_INK), onInvalidSpec }));
    expect(view.container.textContent).toContain('Retried');
    expect(html()).toContain(NEXT_INK);
    expect(live).toBe(instance);
  });
});

describe('callbacks and warnings', () => {
  it('calls the latest row handler without recreating the bar list', () => {
    type Row = { label: string; value: number; data: Record<string, unknown> };
    const list = fixture<BarListSpec>('barlist', 'Clicks');
    const first: Row[] = [];
    const latest: Row[] = [];
    const view = render(<BarList spec={list} onRowClick={(r) => first.push(r)} />);
    const row = () => view.container.querySelector('.oc-barlist-row')!;
    const drawn = row();
    view.rerender(<BarList spec={list} onRowClick={(r) => latest.push(r)} />);
    row().dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(row()).toBe(drawn);
    expect(first).toEqual([]);
    expect(latest).toEqual([
      {
        label: 'Python',
        value: 23.4,
        data: { language: 'Python', pct: 23.4, category: 'general' },
      },
    ]);
  });

  it('warns on the console when neither listener is supplied', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(
      <Sankey spec={fixture('sankey', 'Console')} theme={{ colors: { text: 42 } } as never} />,
    );
    expect(warn.mock.calls).toEqual([
      [
        '/component/theme/colors/text: colors.text must be a color string or a { light, dark } pair.',
      ],
    ]);
  });
});
