/**
 * Invalid drafts that would otherwise tear a view down: a family switch under
 * `<Visualization>` (including a misspelled `type` and a null spec), a graph dimension
 * edit, and a structural option changed together with an invalid spec. Each reaches Vue's
 * error handler once and leaves the last accepted view drawn; a valid retry applies.
 */
import type {
  BarListSpec,
  ChartSpec,
  GraphSpec,
  ThemeConfig,
  VizSpec,
} from '@opendata-ai/openchart-core';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import { defineComponent, h, reactive } from 'vue';
import fixtures from '../../../../scripts/verification/inputs.json';
import { inheritedOverlay, overlayMarks } from '../../../vanilla/src/__test-fixtures__/specs';
import { Chart } from '../Chart';
import { Graph } from '../Graph';
import { Visualization } from '../Visualization';

function corpusSpec<S>(id: string, title: string): S {
  const row = (fixtures as unknown as Array<{ id: string; spec: Record<string, unknown> }>).find(
    (r) => r.id === id,
  );
  if (!row) throw new Error(`Verification input "${id}" is missing from inputs.json`);
  const spec = structuredClone(row.spec) as { chrome?: Record<string, unknown> };
  return { ...spec, animation: false, chrome: { ...spec.chrome, title } } as S;
}

const barList = (title: string) => corpusSpec<BarListSpec>('comparison/barlist-groups', title);
const sankey = (title: string) => corpusSpec<VizSpec>('flow/sankey-basic', title);

function mountWithErrors<P extends Record<string, unknown>>(component: unknown, props: P) {
  const errors: unknown[] = [];
  const view = mount(component as typeof Visualization, {
    props: props as never,
    attachTo: document.body,
    global: { config: { errorHandler: (error) => errors.push(error) } },
  });
  return { view, errors };
}

/** The drawn bar list, read as a reader would: its title and row labels. */
function barListView(root: Element) {
  return {
    family: root.querySelector('.oc-barlist') !== null,
    title: root.querySelector('.oc-title')?.textContent ?? null,
  };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('Visualization family switches', () => {
  it('refuses a misspelled type before replacing the bar list, then accepts a valid retry', async () => {
    const { view, errors } = mountWithErrors(Visualization, { spec: barList('Bars') });
    await flushPromises();
    const drawn = view.element.innerHTML;
    expect(barListView(view.element)).toEqual({ family: true, title: 'Bars' });

    await view.setProps({ spec: { ...barList('Typo'), type: 'barlis' } as unknown as VizSpec });
    await flushPromises();

    expect(errors).toHaveLength(1);
    expect((errors[0] as Error).message).toMatch(/barlis/);
    expect(view.element.innerHTML).toBe(drawn);

    await view.setProps({ spec: barList('Bars, revised') });
    await flushPromises();
    expect(errors).toHaveLength(1);
    expect(barListView(view.element)).toEqual({ family: true, title: 'Bars, revised' });
    view.unmount();
  });

  it('refuses an invalid draft of another family and switches on a valid one', async () => {
    const { view, errors } = mountWithErrors(Visualization, { spec: barList('Bars') });
    await flushPromises();
    const drawn = view.element.innerHTML;

    const invalidSankey = sankey('Flows') as VizSpec & { chrome: Record<string, unknown> };
    await view.setProps({
      spec: { ...invalidSankey, chrome: { ...invalidSankey.chrome, subtitel: 'typo' } },
    });
    await flushPromises();
    expect(errors).toHaveLength(1);
    expect((errors[0] as Error).message).toContain('/chrome/subtitel');
    expect(view.element.innerHTML).toBe(drawn);

    await view.setProps({ spec: sankey('Flows') });
    await flushPromises();
    expect(errors).toHaveLength(1);
    expect(view.element.querySelector('.oc-barlist')).toBeNull();
    expect(view.element.querySelector('.oc-sankey .oc-title')?.textContent).toBe('Flows');
    view.unmount();
  });

  it('refuses a null spec and keeps the drawn figure', async () => {
    const { view, errors } = mountWithErrors(Visualization, { spec: barList('Bars') });
    await flushPromises();
    const drawn = view.element.innerHTML;

    await view.setProps({ spec: null as unknown as VizSpec });
    await flushPromises();

    expect(errors).toHaveLength(1);
    expect(errors[0]).not.toBeInstanceOf(TypeError);
    expect(view.element.innerHTML).toBe(drawn);
    view.unmount();
  });

  it('forwards an invalid draft of the same family to the mounted child', async () => {
    const { view, errors } = mountWithErrors(Visualization, { spec: barList('Bars') });
    await flushPromises();
    const drawn = view.element.innerHTML;
    const invalid = barList('Typo') as BarListSpec & { chrome: Record<string, unknown> };

    await view.setProps({ spec: { ...invalid, chrome: { ...invalid.chrome, subtitel: 'x' } } });
    await flushPromises();

    expect(errors).toHaveLength(1);
    expect((errors[0] as Error).message).toContain('/chrome/subtitel');
    expect(view.element.innerHTML).toBe(drawn);
    view.unmount();
  });
});

const column = (title: string) => corpusSpec<ChartSpec>('comparison/bar-basic', title);

/**
 * A column chart draft carrying data a JSON round trip can't hold: a bigint column and a
 * row that refers to itself. Its x type is misspelled until the test repairs it in place.
 */
function exoticColumns(title: string) {
  const spec = column(title) as ChartSpec & { encoding: { x: { type: string } } };
  const rows = (spec.data as Array<Record<string, unknown>>).map((row, i) => ({
    ...row,
    id: BigInt(i),
  }));
  const meta: Record<string, unknown> = { note: 'self' };
  meta.self = meta;
  rows[0]!.meta = meta;
  spec.data = rows;
  spec.encoding.x.type = 'nominl';
  return spec;
}

/** The drawn figure: which family, its title and the title's drawn size. */
function figure(root: Element) {
  const title = root.querySelector<SVGElement>('.oc-title');
  return {
    bars: root.querySelector('.oc-barlist') !== null,
    chart: root.querySelector('svg.oc-chart') !== null,
    title: title?.textContent ?? null,
    size: title?.style.fontSize ?? null,
  };
}

const titleSize = (title: number): ThemeConfig => ({ fonts: { sizes: { title } } });

describe('Visualization refused switches with reactive inputs', () => {
  function mountReactive() {
    const errors: unknown[] = [];
    const state = reactive<{ spec: VizSpec; theme: ThemeConfig }>({
      spec: barList('Bars'),
      theme: titleSize(30),
    });
    const Host = defineComponent({
      setup: () => () => h(Visualization, { spec: state.spec, theme: state.theme }),
    });
    const view = mount(Host, {
      attachTo: document.body,
      global: { config: { errorHandler: (error) => errors.push(error) } },
    });
    return { state, view, errors };
  }

  it('keeps the accepted theme through a combined refusal, restyles alone, then retries an in-place repair', async () => {
    const { state, view, errors } = mountReactive();
    await flushPromises();
    const bars = { bars: true, chart: false, title: 'Bars', size: '30px' };
    expect(figure(view.element)).toEqual(bars);

    // A refused switch and a new theme in one flush: neither reaches the bar list.
    state.spec = exoticColumns('Columns') as unknown as VizSpec;
    state.theme = titleSize(40);
    await flushPromises();
    expect(errors).toHaveLength(1);
    expect((errors[0] as Error).message).toContain('/encoding/x/type');
    expect(figure(view.element)).toEqual(bars);

    // A restyle made after the refusal applies, and the unchanged draft is not reported again.
    state.theme = titleSize(44);
    await flushPromises();
    expect(errors).toHaveLength(1);
    expect(figure(view.element)).toEqual({ ...bars, size: '44px' });

    // An in-place edit that leaves the draft invalid is checked and reported again.
    (state.spec as unknown as { chrome: { title: string } }).chrome.title = 'Columns, again';
    await flushPromises();
    expect(errors).toHaveLength(2);
    expect(figure(view.element)).toEqual({ ...bars, size: '44px' });

    // Repairing the nested field in place retries the switch, which now succeeds.
    (state.spec as unknown as { encoding: { x: { type: string } } }).encoding.x.type =
      'quantitative';
    await flushPromises();
    expect(errors).toHaveLength(2);
    expect(figure(view.element)).toEqual({
      bars: false,
      chart: true,
      title: 'Columns, again',
      size: '44px',
    });
    view.unmount();
  });

  it('forwards in-place edits and restyles to a child of the same family', async () => {
    const { state, view, errors } = mountReactive();
    await flushPromises();

    (state.spec as unknown as { chrome: { title: string } }).chrome.title = 'Bars, retitled';
    await flushPromises();
    expect(figure(view.element)).toEqual({
      bars: true,
      chart: false,
      title: 'Bars, retitled',
      size: '30px',
    });

    state.theme.fonts!.sizes!.title = 36;
    await flushPromises();
    expect(figure(view.element).size).toBe('36px');
    expect(errors).toEqual([]);
    view.unmount();
  });
});

describe('Graph dimension edits', () => {
  const graph = (title: string) => corpusSpec<GraphSpec>('flow/graph-basic', title);

  it('keeps the 2D graph when a dimension change comes with an invalid spec', async () => {
    const { view, errors } = mountWithErrors(Graph, { spec: graph('Network') });
    await flushPromises();
    const handle = view.vm as unknown as { instance: unknown };
    const instance = handle.instance;
    const canvas = view.element.querySelector('canvas.oc-graph-canvas');

    const invalid = graph('Typo') as GraphSpec & { chrome: Record<string, unknown> };
    await view.setProps({
      spec: { ...invalid, dimensions: 3, chrome: { ...invalid.chrome, subtitel: 'x' } },
    });
    await flushPromises();

    expect(errors).toHaveLength(1);
    expect((errors[0] as Error).message).toContain('/chrome/subtitel');
    expect(handle.instance).toBe(instance);
    expect(view.element.querySelector('canvas.oc-graph-canvas')).toBe(canvas);
    expect(view.element.querySelector('.oc-title')?.textContent).toBe('Network');

    await view.setProps({ spec: graph('Network, revised') });
    await flushPromises();
    expect(errors).toHaveLength(1);
    expect(handle.instance).toBe(instance);
    expect(view.element.querySelector('.oc-title')?.textContent).toBe('Network, revised');
    view.unmount();
  });

  it('refuses a malformed root without reading its dimensions', async () => {
    const { view, errors } = mountWithErrors(Graph, { spec: graph('Network') });
    await flushPromises();

    await view.setProps({ spec: null as unknown as GraphSpec });
    await flushPromises();

    expect(errors).toHaveLength(1);
    expect(errors[0]).not.toBeInstanceOf(TypeError);
    expect(view.element.querySelector('.oc-title')?.textContent).toBe('Network');
    view.unmount();
  });
});

describe('Chart structural change with an invalid spec', () => {
  it('keeps the reader on the accepted data', async () => {
    const line: ChartSpec = {
      mark: 'line',
      animation: false,
      data: [
        { date: '2020-01-01', value: 10, country: 'US' },
        { date: '2021-01-01', value: 40, country: 'US' },
      ],
      encoding: {
        x: { field: 'date', type: 'temporal' },
        y: { field: 'value', type: 'quantitative' },
        color: { field: 'country', type: 'nominal' },
      },
      chrome: { title: 'Accepted' },
    };
    const panel = document.createElement('aside');
    document.body.append(panel);
    const { view, errors } = mountWithErrors(Chart, {
      spec: line,
      autoResize: false,
      reader: { mode: 'slices', panel: { container: panel } },
    });
    await flushPromises();
    view.element.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    view.element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    view.element.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    view.element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(panel.textContent).toContain('10');
    const pinned = view.emitted('reader-change')!.at(-1)![0];

    await view.setProps({
      readerSelection: pinned,
      spec: {
        ...line,
        data: [
          { date: '2020-01-01', value: 777, country: 'US' },
          { date: '2021-01-01', value: 888, country: 'US' },
        ],
        chrome: { title: 'Rejected', subtitel: 'x' },
      } as unknown as ChartSpec,
      selectionColor: '#336699',
    });
    await flushPromises();

    expect(errors).toHaveLength(1);
    expect(panel.textContent).toContain('US10');
    expect(panel.textContent).toContain('US40');
    expect(panel.textContent).not.toMatch(/777|888/);
    view.unmount();
  });

  const bars = (title: string) => corpusSpec<ChartSpec>('comparison/bar-basic', title);

  it('applies the new option to the accepted spec and reports the draft once', async () => {
    const { view, errors } = mountWithErrors(Chart, { spec: bars('Accepted'), autoResize: false });
    await flushPromises();
    const handle = view.vm as unknown as { instance: unknown };
    const first = handle.instance;

    const invalid = bars('Rejected') as ChartSpec & { chrome: Record<string, unknown> };
    await view.setProps({
      spec: { ...invalid, chrome: { ...invalid.chrome, subtitel: 'x' } },
      selectionColor: '#336699',
    });
    await flushPromises();

    expect(errors).toHaveLength(1);
    expect((errors[0] as Error).message).toContain('/chrome/subtitel');
    expect(handle.instance).not.toBe(first);
    expect(view.element.querySelector('.oc-title')?.textContent).toBe('Accepted');

    await view.setProps({ spec: bars('Retried') });
    await flushPromises();
    expect(errors).toHaveLength(1);
    expect(view.element.querySelector('.oc-title')?.textContent).toBe('Retried');
    view.unmount();
  });
});

it('checks the second nested leaf before replacing the current family', async () => {
  const { view, errors } = mountWithErrors(Visualization, { spec: barList('Bars'), onWarn() {} });
  const before = view.element.innerHTML;
  await view.setProps({ spec: inheritedOverlay('missing') });
  expect(errors).toEqual([
    expect.objectContaining({
      message: expect.stringContaining('/layer/1/layer/0/encoding/y/field'),
    }),
  ]);
  expect(view.element.innerHTML).toBe(before);
  await view.setProps({ spec: inheritedOverlay() });
  expect(overlayMarks(view.element)).toEqual([
    ['line-0', 'A'],
    ['point-1', 'A'],
    ['point-2', 'A'],
  ]);
  view.unmount();
});
