/**
 * Visualization family switches: a draft for another family is checked before the mounted
 * component is replaced, so a refused switch leaves the current view, theme and reader focus
 * in place, and a draft for the mounted family goes to that component.
 */
import type { BarListSpec, ThemeConfig, VizSpec } from '@opendata-ai/openchart-core';
import { render } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import fixtures from '../../../../scripts/verification/inputs.json';
import Visualization from '../Visualization.svelte';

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
    expect(row).toBeTruthy();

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
