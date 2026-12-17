/**
 * Chart cues and recreation through the Svelte component: the controlled highlight, the
 * sequence companion and the entrance a structural change hands to the new chart. Each
 * case reads the drawn fills, the visible annotation or the SVG's animation state.
 */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { chartSequence } from '@opendata-ai/openchart-vanilla/sequence';
import { render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rates, sequence } from '../../../../examples/src/data/chart-sequences';
import {
  createFakeObserver,
  stubPageLayout,
} from '../../../vanilla/src/__test-fixtures__/visibility';
import { setObserverFactory } from '../../../vanilla/src/visibility';
import Chart from '../Chart.svelte';

const MUTED = '#d4d4d8';

/** A two-series bar chart whose author highlights series q. */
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

/** Which series are drawn in color rather than muted. */
function emphasized(root: Element): string[] {
  return [...root.querySelectorAll<SVGGElement>('.oc-mark-rect')]
    .filter((group) => group.querySelector('path')?.getAttribute('fill') !== MUTED)
    .map((group) => group.getAttribute('data-series') ?? '')
    .sort();
}

describe('Chart highlight cue', () => {
  it('controls, releases and clears the highlight as the props say', async () => {
    const view = render(Chart, { props: { spec: bars('One'), highlight: ['p'] } });
    expect(emphasized(view.container)).toEqual(['p']);

    // Releasing control issues nothing: the chart keeps what it shows.
    await view.rerender({ spec: bars('One'), highlight: undefined });
    expect(emphasized(view.container)).toEqual(['p']);

    // The next spec update brings the author's highlight back.
    await view.rerender({ spec: bars('Two'), highlight: undefined });
    expect(emphasized(view.container)).toEqual(['q']);

    await view.rerender({ spec: bars('Two'), highlight: null });
    expect(emphasized(view.container)).toEqual(['p', 'q']);

    // A clear applies once; a later spec update uses the author's highlight again.
    await view.rerender({ spec: bars('Three'), highlight: null });
    expect(emphasized(view.container)).toEqual(['q']);
  });

  it('keeps a controlled highlight through a rejected update and a restyle', async () => {
    const view = render(Chart, { props: { spec: bars('One'), highlight: ['p'] } });
    const typo = { ...bars('Typo'), chrome: { title: 'Typo', subtitel: 'x' } } as ChartSpec;
    await expect(view.rerender({ spec: typo, highlight: ['q'] })).rejects.toThrow(
      '/chrome/subtitel',
    );
    expect(emphasized(view.container)).toEqual(['p']);
    expect(view.container.textContent).toContain('One');

    await view.rerender({
      spec: bars('One'),
      highlight: ['p'],
      theme: { fonts: { sizes: { title: 30 } } },
    });
    expect(view.container.querySelector<SVGElement>('.oc-title')?.style.fontSize).toBe('30px');
    expect(emphasized(view.container)).toEqual(['p']);
  });
});

describe('Chart sequence cue', () => {
  it('keeps the step for an equivalent companion and replaces a changed one', async () => {
    const companion = () => chartSequence({ ...sequence(), start: 'manual' });
    const view = render(Chart, {
      props: { spec: rates(), sequence: companion(), autoResize: false },
    });
    const chart = () => view.component.getInstance()!;
    const player = chart().sequence!;
    player.goTo('zoom');
    expect(view.container.textContent).toContain('April low');

    await view.rerender({ spec: rates(), sequence: companion(), autoResize: false });
    expect(chart().sequence).toBe(player);
    expect(view.container.textContent).toContain('April low');

    const changed = chartSequence({
      ...sequence(),
      start: 'manual',
      intro: { style: 'draw', durationMs: 600 },
    });
    await view.rerender({ spec: rates(), sequence: changed, autoResize: false });
    expect(chart().sequence).not.toBe(player);
    expect(player.play()).toMatchObject({ ok: false, diagnostics: [{ code: 'disposed' }] });
  });
});

describe('Chart entrance handoff', () => {
  let fake: ReturnType<typeof createFakeObserver>;
  let layout: ReturnType<typeof stubPageLayout>;

  beforeEach(() => {
    fake = createFakeObserver();
    setObserverFactory(fake.factory);
    layout = stubPageLayout();
  });

  afterEach(() => {
    setObserverFactory(null);
    layout.mockRestore();
    vi.restoreAllMocks();
  });

  const animated = (title: string): ChartSpec => ({ ...bars(title), animation: undefined });
  const svg = (root: Element) => root.querySelector<SVGSVGElement>('svg.oc-chart')!;
  const waiting = (root: Element) =>
    svg(root).classList.contains('oc-animate') &&
    svg(root).style.getPropertyValue('--oc-play-state') === 'paused';

  it('keeps a waiting entrance armed across a recreation and skips a played one', async () => {
    const view = render(Chart, { props: { spec: animated('One'), selectionColor: '#111111' } });
    const first = svg(view.container);
    expect(waiting(view.container)).toBe(true);

    await view.rerender({ spec: animated('One'), selectionColor: '#222222' });
    expect(svg(view.container)).not.toBe(first);
    expect(waiting(view.container)).toBe(true);

    fake.fire(view.container.querySelector('.oc-chart-root')!, 1, 400);
    expect(svg(view.container).style.getPropertyValue('--oc-play-state')).not.toBe('paused');

    await view.rerender({ spec: animated('One'), selectionColor: '#333333' });
    expect(svg(view.container).classList.contains('oc-animate')).toBe(false);
  });

  it('applies a structural change and a spec edit together, then keeps the played entrance', async () => {
    const view = render(Chart, { props: { spec: animated('One'), renderer: 'svg' } });
    fake.fire(view.container.querySelector('.oc-chart-root')!, 1, 400);

    await view.rerender({ spec: animated('Two'), renderer: 'canvas' });
    expect(view.container.textContent).toContain('Two');
    expect(svg(view.container).classList.contains('oc-animate')).toBe(false);

    // The renderer change still applies, on the accepted spec, without replaying the entrance.
    const typo = { ...animated('Typo'), chrome: { title: 'Typo', subtitel: 'x' } } as ChartSpec;
    await expect(view.rerender({ spec: typo, renderer: 'svg' })).rejects.toThrow(
      '/chrome/subtitel',
    );
    expect(view.container.textContent).toContain('Two');
    expect(svg(view.container).classList.contains('oc-animate')).toBe(false);
  });
});
