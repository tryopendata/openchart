/**
 * Diagnostic handlers, provider themes and imperative specs through the React hooks and
 * the Graph handle.
 *
 * Adding, replacing or removing `onDiagnostic` must keep the mounted figure: the reader's
 * focus, sort and playback survive, and each report reaches whichever channel the current
 * render supplies. The hooks compose the nearest VizThemeProvider like the components.
 */
import type {
  ChartSpec,
  DesignDiagnostic,
  GraphSpec,
  TableSpec,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Graph } from '../Graph';
import { useChart } from '../hooks';
import type { GraphHandle } from '../hooks/useGraph';
import { useTable } from '../hooks/useTable';
import { VizThemeProvider } from '../ThemeContext';
import { Visualization } from '../Visualization';

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
});

const INK = '#123456';
const NEXT_INK = '#654321';

const chartSpec: ChartSpec = {
  mark: 'bar',
  data: [
    { name: 'A', value: 3 },
    { name: 'B', value: 5 },
    { name: 'C', value: 2 },
  ],
  encoding: {
    x: { field: 'name', type: 'nominal' },
    y: { field: 'value', type: 'quantitative' },
  },
  chrome: { title: 'Hook chart' },
  animation: false,
};

const tableSpec: TableSpec = {
  type: 'table',
  data: [
    { name: 'Alice', age: 30 },
    { name: 'Bob', age: 25 },
    { name: 'Cleo', age: 35 },
  ],
  columns: [
    { key: 'name', label: 'Name' },
    { key: 'age', label: 'Age' },
  ],
  chrome: { title: 'Hook table' },
  animation: false,
};

type Report = (d: DesignDiagnostic) => void;
type Draw = (theme: ThemeConfig | undefined, onDiagnostic?: Report) => void;

const TEXT = '/component/theme/colors/text';
const TITLE = '/component/theme/fonts/sizes/title';
const SUBTITLE = '/component/theme/fonts/sizes/subtitle';
const SOURCE = '/component/theme/fonts/sizes/source';

/**
 * Adds a structured handler, replaces it, then removes it, breaking one more theme leaf
 * at each step so every step has a new report to route. After each step `stillReading`
 * checks the reader state the figure held.
 */
function cycleHandlers(draw: Draw, warnings: string[], stillReading: () => void) {
  const first: DesignDiagnostic[] = [];
  const second: DesignDiagnostic[] = [];
  const reached = (list: DesignDiagnostic[], path: string) =>
    list.filter((d) => d.path === path).length;
  const warned = (path: string) => warnings.filter((w) => w.includes(path)).length;
  const theme = (sizes: Record<string, unknown>) =>
    ({ colors: { text: 42 }, fonts: { sizes } }) as unknown as ThemeConfig;

  expect(warned(TEXT)).toBe(1);

  draw(theme({ title: 'big' }), (d) => first.push(d));
  expect(reached(first, TITLE)).toBe(1);
  expect(warned(TITLE)).toBe(0);
  stillReading();

  draw(theme({ title: 'big', subtitle: -4 }), (d) => second.push(d));
  expect(reached(second, SUBTITLE)).toBe(1);
  expect(reached(first, SUBTITLE)).toBe(0);
  stillReading();

  draw(theme({ title: 'big', subtitle: -4, source: 'x' }));
  expect(warned(SOURCE)).toBe(1);
  expect(reached(first, SOURCE) + reached(second, SOURCE)).toBe(0);
  stillReading();
}

const malformedText = { colors: { text: 42 } } as unknown as ThemeConfig;

/** Focus the chart and arrow to a mark; returns a check that the same mark is focused. */
function focusChartMark(root: HTMLElement) {
  const host = root.querySelector<HTMLElement>('.oc-root');
  if (!host) throw new Error('No chart root');
  act(() => {
    host.focus();
    host.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  });
  const read = () => root.querySelector('.oc-mark-focused')?.getAttribute('data-key') ?? null;
  const before = read();
  expect(before).not.toBeNull();
  return () => expect(read()).toBe(before);
}

/** Sort by age and move the focused cell down; returns a check that both remain. */
function sortAndFocusTable(root: HTMLElement) {
  act(() => {
    root.querySelector<HTMLElement>('[data-sort-column="age"]')?.click();
    const body = root.querySelector<HTMLElement>('tbody');
    body?.focus();
    body?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  });
  const read = () => ({
    sort: root.querySelector('th[data-column="age"]')?.getAttribute('aria-sort'),
    cell: root.querySelector('.oc-table-cell-focus')?.textContent ?? null,
  });
  const before = read();
  expect(before.sort).toBe('ascending');
  expect(before.cell).not.toBeNull();
  return () => expect(read()).toEqual(before);
}

type HookProps = {
  theme?: ThemeConfig;
  darkMode?: 'off' | 'force';
  onWarn?: (message: string) => void;
  onDiagnostic?: Report;
};

function ChartHook(props: HookProps) {
  const { ref } = useChart(chartSpec, { ...props, autoResize: false });
  return <div ref={ref} />;
}

function TableHook(props: HookProps) {
  const { ref } = useTable(tableSpec, props);
  return <div ref={ref} />;
}

function TableView(props: HookProps) {
  return <Visualization spec={tableSpec} {...props} />;
}

describe.each([
  { name: 'Visualization', Hook: TableView, engage: sortAndFocusTable },
  { name: 'useChart', Hook: ChartHook, engage: focusChartMark },
  { name: 'useTable', Hook: TableHook, engage: sortAndFocusTable },
])('$name', ({ Hook, engage }) => {
  it('composes the nearest provider theme and dark mode, then restyles in place', () => {
    const tree = (ink: string, darkMode: 'off' | 'force', local?: HookProps) => (
      <VizThemeProvider theme={{ colors: { text: ink } }} darkMode={darkMode}>
        <Hook {...local} />
      </VizThemeProvider>
    );
    const view = render(tree(INK, 'off'));
    const html = () => view.container.innerHTML.toLowerCase();
    expect(html()).toContain(INK);
    const stillReading = engage(view.container);

    view.rerender(tree(NEXT_INK, 'force'));
    expect(html()).toContain(NEXT_INK);
    expect(view.container.querySelector('.oc-dark')).not.toBeNull();
    stillReading();

    // The hook's own values win per leaf and for the mode.
    view.rerender(tree(NEXT_INK, 'force', { theme: { colors: { text: INK } }, darkMode: 'off' }));
    expect(html()).toContain(INK);
    expect(view.container.querySelector('.oc-dark')).toBeNull();
    stillReading();
  });

  it('keeps reader state while diagnostic handlers come and go', () => {
    const warnings: string[] = [];
    const onWarn = (message: string) => warnings.push(message);
    const view = render(<Hook theme={malformedText} onWarn={onWarn} />);
    const stillReading = engage(view.container);
    cycleHandlers(
      (theme, onDiagnostic) =>
        view.rerender(<Hook theme={theme} onWarn={onWarn} onDiagnostic={onDiagnostic} />),
      warnings,
      stillReading,
    );
  });
});

describe('Graph handle update', () => {
  const graph = (ids: string[]): GraphSpec => ({
    type: 'graph',
    nodes: ids.map((id) => ({ id, label: `Node ${id}` })),
    edges: [{ source: ids[0], target: ids[1] }],
    encoding: { nodeLabel: { field: 'label' } },
    layout: { type: 'force', warmup: 10 },
  });
  const props = (legend: boolean) => ({ spec: graph(['a', 'b']), legend, theme: { colors: {} } });

  function mount() {
    let handle: GraphHandle | null = null;
    const ref = (value: GraphHandle | null) => {
      handle = value;
    };
    const view = render(<Graph ref={ref} {...props(true)} />);
    const api = () => {
      if (!handle) throw new Error('Graph handle missing');
      return handle as GraphHandle;
    };
    const finds = (query: string) => {
      api().search(query);
      const matches = api().getSearchMatches();
      api().clearSearch();
      return matches;
    };
    return { view, ref, api, finds };
  }

  it('keeps an imperative spec through an equivalent render and a recreation', () => {
    const { view, ref, api, finds } = mount();
    act(() => api().update(graph(['a', 'b', 'c'])));
    expect(finds('Node c')).toEqual(['c']);

    // A fresh but equal spec prop leaves the imperative spec in place.
    view.rerender(<Graph ref={ref} {...props(true)} />);
    expect(finds('Node c')).toEqual(['c']);

    // A creation option recreates the graph from what the reader sees.
    view.rerender(<Graph ref={ref} {...props(false)} />);
    expect(finds('Node c')).toEqual(['c']);
    expect(view.container.querySelector('.oc-graph-legend')).toBeNull();
  });

  it('applies a changed spec prop over an imperative spec', () => {
    const { view, ref, api, finds } = mount();
    act(() => api().update(graph(['a', 'b', 'c'])));
    view.rerender(<Graph ref={ref} {...props(true)} spec={graph(['a', 'd'])} />);
    expect(finds('Node d')).toEqual(['d']);
    expect(finds('Node c')).toEqual([]);
  });

  it('throws a rejected imperative spec and keeps the accepted graph', () => {
    const { api, finds } = mount();
    expect(() => api().update({ ...graph(['a', 'b']), locale: 5 } as unknown as GraphSpec)).toThrow(
      /locale/,
    );
    expect(finds('Node a')).toEqual(['a']);
  });
});
