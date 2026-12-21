/**
 * Visualization family switches: a draft for another family is checked before the mounted
 * component is replaced, so a refused switch leaves the current view, theme and reader focus
 * in place, and a draft for the mounted family goes to that component.
 */
import type { BarListSpec, ChartSpec, ThemeConfig, VizSpec } from '@opendata-ai/openchart-core';
import { render } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import { describe, expect, it } from 'vitest';
import fixtures from '../../../../scripts/verification/inputs.json';
import { inheritedOverlay, overlayMarks } from '../../../vanilla/src/__test-fixtures__/specs';
import Visualization from '../Visualization.svelte';
import VisualizationStateHarness from './VisualizationStateHarness.svelte';

function corpus<S>(id: string, title: string): S {
  const row = (fixtures as unknown as Array<{ id: string; spec: { chrome?: object } }>).find(
    (r) => r.id === id,
  );
  if (!row) throw new Error(`Verification input "${id}" is missing from inputs.json`);
  return { ...row.spec, animation: false, chrome: { ...row.spec.chrome, title } } as S;
}

const bars = (title: string) => corpus<BarListSpec>('comparison/barlist-groups', title);
const column = (title: string) => corpus<VizSpec>('comparison/bar-basic', title);
const size = (title: number): ThemeConfig => ({ fonts: { sizes: { title } } });

function screen(root: Element) {
  const title = root.querySelector<SVGElement>('.oc-title');
  return {
    title: title?.textContent,
    size: title?.style.fontSize,
    rows: root.querySelectorAll('.oc-barlist-row').length,
    chart: root.querySelector('svg.oc-chart') !== null,
  };
}

/** Focus the first bar row and step to the next, as a keyboard reader would. */
function focusRow(root: Element) {
  const first = root.querySelector<SVGElement>('.oc-barlist-row')!;
  first.focus();
  first.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
  );
  return () => document.activeElement?.getAttribute('data-navigation-key') ?? null;
}

describe('Visualization family switch', () => {
  it('refuses a misspelled type and keeps the bars, their theme and the focused row', async () => {
    const view = render(Visualization, { props: { spec: bars('Bars'), theme: size(30) } });
    const before = screen(view.container);
    expect(before).toMatchObject({ title: 'Bars', size: '30px', chart: false });
    expect(before.rows).toBeGreaterThan(0);
    const focused = focusRow(view.container);
    const row = focused();
    expect(row).toBe('Java');

    const typo = { ...bars('Bars, retitled'), type: 'barlis' } as unknown as VizSpec;
    await expect(view.rerender({ spec: typo, theme: size(40) })).rejects.toThrow('/type');

    expect(screen(view.container)).toEqual(before);
    expect(focused()).toBe(row);

    // The same refused draft with only a new theme restyles the bars and reports nothing.
    await view.rerender({ spec: { ...typo }, theme: size(44) });
    expect(screen(view.container)).toEqual({ ...before, size: '44px' });

    await view.rerender({ spec: column('Columns'), theme: size(44) });
    expect(screen(view.container)).toMatchObject({
      title: 'Columns',
      size: '44px',
      rows: 0,
      chart: true,
    });
  });

  it('forwards a draft for the mounted family to that component', async () => {
    const view = render(Visualization, { props: { spec: bars('Bars') } });
    const focused = focusRow(view.container);
    const row = focused();

    await view.rerender({ spec: bars('Bars, retitled') });
    expect(screen(view.container).title).toBe('Bars, retitled');
    // A replacement bar list would start without the reader's focus.
    expect(focused()).toBe(row);

    // The bar list's own check rejects a nested typo and keeps its view.
    const typo = { ...bars('Rejected'), chrome: { title: 'Rejected', subtitel: 'x' } };
    await expect(view.rerender({ spec: typo })).rejects.toThrow('/chrome/subtitel');
    expect(screen(view.container).title).toBe('Bars, retitled');
  });

  it('refuses a null spec without replacing the mounted chart', async () => {
    const view = render(Visualization, { props: { spec: column('Columns') } });
    await expect(view.rerender({ spec: null as unknown as VizSpec })).rejects.toThrow();
    expect(screen(view.container)).toMatchObject({ title: 'Columns', chart: true });
    view.unmount();
    expect(view.container.querySelector('svg')).toBeNull();
  });
});

/**
 * A column chart draft carrying data a JSON round trip can't hold: a bigint column and,
 * when `cyclic`, a row that refers to itself. Its x type is misspelled. Svelte's deep
 * `$state` proxies a cycle without end, so only plain props carry one.
 */
function exoticColumns(title: string, cyclic: boolean, xType = 'nominl'): VizSpec {
  const spec = column(title) as ChartSpec & { encoding: { x: { type: string } } };
  const rows = (spec.data as Array<Record<string, unknown>>).map((row, i) => ({
    ...row,
    id: BigInt(i),
  }));
  if (cyclic) {
    const meta: Record<string, unknown> = { note: 'self' };
    meta.self = meta;
    rows[0]!.meta = meta;
  }
  spec.data = rows;
  spec.encoding = { ...spec.encoding, x: { ...spec.encoding.x, type: xType } };
  return spec as VizSpec;
}

type Inputs = { spec: VizSpec; theme?: ThemeConfig };
type Draft = { chrome: { title: string }; encoding: { x: { type: string } } };

function mountState(initial: Inputs) {
  const controller: { inputs?: Inputs } = {};
  const view = render(VisualizationStateHarness, { props: { initial, controller } });
  return { view, inputs: controller.inputs! };
}

describe('Visualization refused switches with reactive state', () => {
  it('compares a refused draft with cyclic and bigint data by content', async () => {
    const view = render(Visualization, { props: { spec: bars('Bars'), theme: size(30) } });
    const before = screen(view.container);

    await expect(
      view.rerender({ spec: exoticColumns('Columns', true), theme: size(40) }),
    ).rejects.toThrow('/encoding/x/type');
    expect(screen(view.container)).toEqual(before);

    // An equal rebuilt draft with a new theme restyles the bars and reports nothing.
    await view.rerender({ spec: exoticColumns('Columns', true), theme: size(44) });
    expect(screen(view.container)).toEqual({ ...before, size: '44px' });

    await view.rerender({
      spec: exoticColumns('Columns', true, 'quantitative'),
      theme: size(44),
    });
    expect(screen(view.container)).toMatchObject({ title: 'Columns', size: '44px', chart: true });
  });

  it('keeps the accepted theme through a combined refusal, restyles alone, then retries an in-place repair', () => {
    const { view, inputs } = mountState({ spec: bars('Bars'), theme: size(30) });
    const before = screen(view.container);
    expect(before).toMatchObject({ title: 'Bars', size: '30px', chart: false });

    // A refused switch and a new theme in one flush: neither reaches the bar list.
    expect(() =>
      flushSync(() => {
        inputs.spec = exoticColumns('Columns', false);
        inputs.theme = size(40);
      }),
    ).toThrow('/encoding/x/type');
    expect(screen(view.container)).toEqual(before);

    // A restyle made after the refusal applies, and the unchanged draft is not reported again.
    flushSync(() => {
      inputs.theme = size(44);
    });
    expect(screen(view.container)).toEqual({ ...before, size: '44px' });

    // An in-place edit that leaves the draft invalid is checked and reported again.
    expect(() =>
      flushSync(() => {
        (inputs.spec as unknown as Draft).chrome.title = 'Columns, again';
      }),
    ).toThrow('/encoding/x/type');
    expect(screen(view.container)).toEqual({ ...before, size: '44px' });

    // Repairing the nested field in place retries the switch, which now succeeds.
    flushSync(() => {
      (inputs.spec as unknown as Draft).encoding.x.type = 'quantitative';
    });
    expect(screen(view.container)).toMatchObject({
      title: 'Columns, again',
      size: '44px',
      rows: 0,
      chart: true,
    });
  });

  it('forwards in-place edits and restyles to a child of the same family', () => {
    const { view, inputs } = mountState({ spec: bars('Bars'), theme: size(30) });
    const focused = focusRow(view.container);
    const row = focused();

    flushSync(() => {
      (inputs.spec as unknown as Draft).chrome.title = 'Bars, retitled';
    });
    expect(screen(view.container)).toMatchObject({ title: 'Bars, retitled', size: '30px' });

    flushSync(() => {
      inputs.theme!.fonts!.sizes!.title = 36;
    });
    expect(screen(view.container).size).toBe('36px');
    expect(focused()).toBe(row);
  });
});

it('checks the second nested leaf before replacing the current family', async () => {
  const view = render(Visualization, { props: { spec: bars('Bars'), onWarn() {} } });
  const before = view.container.innerHTML;
  await expect(view.rerender({ spec: inheritedOverlay('missing') })).rejects.toThrow(
    '/layer/1/layer/0/encoding/y/field',
  );
  expect(view.container.innerHTML).toBe(before);
  await view.rerender({ spec: inheritedOverlay() });
  expect(overlayMarks(view.container)).toEqual([
    ['line-0', 'A'],
    ['point-1', 'A'],
    ['point-2', 'A'],
  ]);
  view.unmount();
});
