import type { ChartSpec } from '@opendata-ai/openchart-engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer, createMouseEvent } from '../__test-fixtures__/dom';
import { barSpec, lineSpec } from '../__test-fixtures__/specs';
import { type ChartInstance, createChart } from '../mount';

// ---------------------------------------------------------------------------
// Test data
// ---------------------------------------------------------------------------

const annotatedSpec: ChartSpec = {
  ...barSpec,
  // barSpec's x is the quantitative axis (y is the category band), so the
  // refline has to sit on x to resolve inside the plot.
  annotations: [{ type: 'refline', x: 20, label: 'Twenty' }],
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('chart event handlers', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = createContainer();
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  describe('onMarkClick', () => {
    it('fires with correct data when a mark element is clicked', () => {
      const onMarkClick = vi.fn();
      const chart = createChart(container, barSpec, { onMarkClick });

      // Find a rect mark element (bar chart renders rect marks)
      const mark = container.querySelector('[data-mark-id]');
      expect(mark).not.toBeNull();

      mark!.dispatchEvent(createMouseEvent('click', 150, 200));

      expect(onMarkClick).toHaveBeenCalledTimes(1);
      const event = onMarkClick.mock.calls[0][0];
      expect(barSpec.data).toContainEqual(event.datum);
      // Position is the click point relative to the chart SVG.
      const svgRect = container.querySelector('svg')!.getBoundingClientRect();
      expect(event.position).toEqual({ x: 150 - svgRect.left, y: 200 - svgRect.top });
      expect(event.event).toBeInstanceOf(MouseEvent);

      chart.destroy();
    });

    it('names no series on a chart without one', () => {
      const onMarkClick = vi.fn();
      const chart = createChart(container, barSpec, { onMarkClick });
      container.querySelector('[data-mark-id]')!.dispatchEvent(createMouseEvent('click'));
      expect(onMarkClick.mock.calls[0][0]).toHaveProperty('series', undefined);
      chart.destroy();
    });

    it('includes series info for multi-series charts', () => {
      const onMarkClick = vi.fn();
      const chart = createChart(container, lineSpec, { onMarkClick });

      // Line charts have marks with data-series attribute
      const marks = container.querySelectorAll('[data-mark-id]');
      expect(marks.length).toBeGreaterThan(0);

      marks[0].dispatchEvent(createMouseEvent('click'));

      expect(onMarkClick).toHaveBeenCalledTimes(1);
      const event = onMarkClick.mock.calls[0][0];
      // Line marks should have series info, naming the clicked datum's series
      expect(['US', 'UK']).toContain(event.series);
      expect(event.datum.country).toBe(event.series);

      chart.destroy();
    });
  });

  describe('onMarkHover', () => {
    it('fires on mouseenter of a mark element', () => {
      const onMarkHover = vi.fn();
      const chart = createChart(container, barSpec, { onMarkHover });

      const mark = container.querySelector('[data-mark-id]');
      expect(mark).not.toBeNull();

      mark!.dispatchEvent(createMouseEvent('mouseenter', 120, 180));

      expect(onMarkHover).toHaveBeenCalledTimes(1);
      const event = onMarkHover.mock.calls[0][0];
      expect(barSpec.data).toContainEqual(event.datum);
      const svgRect = container.querySelector('svg')!.getBoundingClientRect();
      expect(event.position).toEqual({ x: 120 - svgRect.left, y: 180 - svgRect.top });

      chart.destroy();
    });
  });

  describe('onMarkLeave', () => {
    it('fires on mouseleave of a mark element', () => {
      const onMarkLeave = vi.fn();
      const chart = createChart(container, barSpec, { onMarkLeave });

      const mark = container.querySelector('[data-mark-id]');
      expect(mark).not.toBeNull();

      mark!.dispatchEvent(new MouseEvent('mouseenter'));
      mark!.dispatchEvent(new MouseEvent('mouseleave'));

      expect(onMarkLeave).toHaveBeenCalledTimes(1);
      // onMarkLeave receives no arguments
      expect(onMarkLeave.mock.calls[0]).toHaveLength(0);

      chart.destroy();
    });
  });

  describe('hover across updates', () => {
    const firstBar = (value: number): ChartSpec => ({
      ...barSpec,
      data: [{ ...barSpec.data[0], value }],
    });
    /** Browsers also send this when a new element appears under a resting pointer. */
    const enterFirstBar = () =>
      container.querySelector('[data-mark-id]')!.dispatchEvent(new MouseEvent('mouseenter'));

    /** Mount a chart, put the pointer on its first bar, and log what the chart reports. */
    function hoverFirstBar() {
      const log: string[] = [];
      const chart = createChart(container, barSpec, {
        autoResize: false,
        onMarkHover: () => log.push('enter'),
        onMarkLeave: () => log.push('leave'),
      });
      enterFirstBar();
      return { chart, log };
    }

    it('says nothing while the bar under the pointer stays', () => {
      const { chart, log } = hoverFirstBar();
      chart.update(firstBar(4));
      enterFirstBar();
      expect(log).toEqual(['enter']);
      chart.destroy();
      expect(log).toEqual(['enter', 'leave']);
    });

    it('leaves once when an update removes the bar', () => {
      const { chart, log } = hoverFirstBar();
      chart.update({ ...barSpec, data: barSpec.data.slice(1) });
      expect(log).toEqual(['enter', 'leave']);
      chart.destroy();
      expect(log).toEqual(['enter', 'leave']);
    });

    it('tells apart facet panels that repeat a bar', () => {
      const log: unknown[] = [];
      const data = ['a', 'b'].map((panel, i) => ({ ...barSpec.data[0], panel, value: i + 1 }));
      const encoding = { ...barSpec.encoding, facet: { field: 'panel', type: 'nominal' } };
      const chart = createChart(container, { ...barSpec, data, encoding } as ChartSpec, {
        autoResize: false,
        onMarkHover: ({ datum }) => log.push(datum),
        onMarkLeave: () => log.push('leave'),
      });
      for (const bar of container.querySelectorAll('[data-mark-id]'))
        bar.dispatchEvent(new MouseEvent('mouseenter'));
      expect(log).toEqual([data[0], 'leave', data[1]]);
      chart.destroy();
    });

    it('does not enter a bar the host removes when the pointer leaves the last one', () => {
      const log: string[] = [];
      const chart: ChartInstance = createChart(container, barSpec, {
        autoResize: false,
        onMarkHover: ({ datum }) => log.push(`enter ${datum.name}`),
        onMarkLeave: () => {
          log.push('leave');
          chart.update({ ...barSpec, data: barSpec.data.slice(0, 1) });
        },
      });
      const bars = [...container.querySelectorAll('[data-mark-id]')];
      bars[0].dispatchEvent(new MouseEvent('mouseenter'));
      bars[1].dispatchEvent(new MouseEvent('mouseenter'));
      expect(log).toEqual(['enter A', 'leave']);
      chart.destroy();
    });

    it('settles when the host updates from both callbacks', () => {
      const log: string[] = [];
      const chart: ChartInstance = createChart(container, barSpec, {
        autoResize: false,
        onMarkHover: () => {
          log.push('enter');
          chart.update(firstBar(9));
          enterFirstBar();
        },
        onMarkLeave: () => {
          log.push('leave');
          chart.update(barSpec);
        },
      });
      enterFirstBar();
      expect(log).toEqual(['enter']);
      container.dispatchEvent(new MouseEvent('mouseleave'));
      expect(log).toEqual(['enter', 'leave']);
      expect(container.querySelectorAll('.oc-mark-rect')).toHaveLength(barSpec.data.length);
      enterFirstBar();
      expect(log).toEqual(['enter', 'leave', 'enter']);
      chart.destroy();
    });
  });

  describe('onLegendToggle', () => {
    it('fires when a legend entry is clicked, and toggling back restores the same series', () => {
      const onLegendToggle = vi.fn();
      const chart = createChart(
        container,
        { ...lineSpec, legend: { show: true } },
        {
          onLegendToggle,
        },
      );

      const firstEntry = container.querySelector('[data-legend-index]') as HTMLElement | null;
      expect(firstEntry).not.toBeNull();
      const targetLabel = firstEntry!.getAttribute('data-legend-label')!;
      expect(targetLabel).toBeTypeOf('string');

      firstEntry!.dispatchEvent(new MouseEvent('click', { bubbles: true }));

      expect(onLegendToggle).toHaveBeenCalledTimes(1);
      const [hiddenSeries, visibleAfterFirst] = onLegendToggle.mock.calls[0];
      expect(hiddenSeries).toBe(targetLabel);
      expect(visibleAfterFirst).toBe(false);

      // Toggling triggers a recompile (so the y-scale rebalances and any
      // endpoint labels for the hidden series clear), which replaces the
      // legend DOM. Find the same entry by label and click it again.
      const sameEntry = container.querySelector(
        `[data-legend-label="${targetLabel}"]`,
      ) as HTMLElement | null;
      expect(sameEntry).not.toBeNull();
      sameEntry!.dispatchEvent(new MouseEvent('click', { bubbles: true }));

      expect(onLegendToggle).toHaveBeenCalledTimes(2);
      const [shownSeries, visibleAfterSecond] = onLegendToggle.mock.calls[1];
      expect(shownSeries).toBe(targetLabel); // same series, not the other one
      expect(visibleAfterSecond).toBe(true);

      chart.destroy();
    });

    it.each([
      { source: 'wrapped rows', input: { data: { values: lineSpec.data } } },
      {
        source: 'filtered-out series',
        input: {
          data: [...lineSpec.data, { date: '2020-01-01', value: 0, country: 'CA' }],
          transform: [{ filter: { field: 'value', gt: 0 } }],
        },
      },
    ])('keeps the last series visible when toggling a chart with $source', ({ input }) => {
      const toggles: [string, boolean][] = [];
      const chart = createChart(
        container,
        { ...lineSpec, ...input, legend: { show: true }, animation: false },
        { onLegendToggle: (series, visible) => toggles.push([series, visible]) },
      );
      try {
        for (const label of ['US', 'UK']) {
          container
            .querySelector(`[data-legend-label="${label}"]`)!
            .dispatchEvent(new MouseEvent('click', { bubbles: true }));
        }
        expect(toggles).toEqual([
          ['US', false],
          ['UK', true],
        ]);
        expect(
          Array.from(container.querySelectorAll('.oc-mark-line'), (el) =>
            el.getAttribute('data-series'),
          ),
        ).toEqual(['UK']);
      } finally {
        chart.destroy();
      }
    });

    it.each([
      'waffle',
      'bar',
    ] as const)('can hide a %s series when blank rows remain drawn', (mark) => {
      const onLegendToggle = vi.fn();
      const measure = { field: 'v', type: 'quantitative' };
      const chart = createChart(
        container,
        {
          mark,
          data: [
            { k: 'A', v: 3 },
            { k: null, v: 2 },
          ],
          encoding: {
            ...(mark === 'waffle'
              ? { theta: measure }
              : { x: measure, y: { field: 'v', type: 'nominal' } }),
            color: { field: 'k', type: 'nominal' },
          },
          legend: { show: true },
          animation: false,
        } as ChartSpec,
        { onLegendToggle },
      );
      container
        .querySelector('[data-legend-label="A"]')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(onLegendToggle.mock.calls).toEqual([['A', false]]);
      expect(container.querySelectorAll('.oc-mark-rect').length).toBeGreaterThan(0);
      chart.destroy();
    });

    it('can hide the only listed waffle series when another category remains drawn', () => {
      const toggles: [string, boolean][] = [];
      const chart = createChart(
        container,
        {
          mark: 'waffle',
          data: [
            { k: 'A', v: 5 },
            { k: 'B', v: 5 },
          ],
          encoding: {
            theta: { field: 'v', type: 'quantitative' },
            color: { field: 'k', type: 'nominal' },
          },
          legend: { show: true, exclude: ['B'] },
          animation: false,
        },
        { onLegendToggle: (label, visible) => toggles.push([label, visible]) },
      );
      try {
        container
          .querySelector('[data-legend-label="A"]')!
          .dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect(toggles).toEqual([['A', false]]);
        expect(
          new Set(
            Array.from(container.querySelectorAll('.oc-mark-rect'), (el) =>
              el.getAttribute('data-series'),
            ),
          ),
        ).toEqual(new Set(['B']));
      } finally {
        chart.destroy();
      }
    });

    it('refuses to hide the last visible series of a strokeDash-only legend', () => {
      const { color: _color, ...encoding } = lineSpec.encoding;
      const onLegendToggle = vi.fn();
      const chart = createChart(
        container,
        {
          ...lineSpec,
          encoding: { ...encoding, strokeDash: { field: 'country', type: 'nominal' } },
          legend: { show: true },
        },
        { onLegendToggle },
      );

      const labels = Array.from(container.querySelectorAll('[data-legend-label]')).map(
        (el) => (el as HTMLElement).getAttribute('data-legend-label')!,
      );
      expect(labels).toEqual(['US', 'UK']);
      for (const label of labels) {
        const entry = container.querySelector(`[data-legend-label="${label}"]`) as HTMLElement;
        entry.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      }

      expect(onLegendToggle.mock.calls.map(([, visible]) => visible)).toEqual([false, true]);
      expect(container.querySelectorAll('.oc-mark-line')).toHaveLength(1);

      chart.destroy();
    });
  });

  describe('onAnnotationClick', () => {
    it('fires when an annotation element is clicked', () => {
      const onAnnotationClick = vi.fn();
      const chart = createChart(container, annotatedSpec, { onAnnotationClick });

      const annotation = container.querySelector('.oc-annotation');
      if (!annotation) throw new Error('refline annotation was not rendered');

      annotation.dispatchEvent(createMouseEvent('click'));

      expect(onAnnotationClick).toHaveBeenCalledTimes(1);
      const [annotationArg, mouseEvent] = onAnnotationClick.mock.calls[0];
      expect(annotationArg).toEqual({ type: 'refline', x: 20, label: 'Twenty' });
      expect(mouseEvent).toBeInstanceOf(MouseEvent);

      chart.destroy();
    });
  });

  describe('cleanup', () => {
    it('removes event listeners on destroy', () => {
      const onMarkClick = vi.fn();
      const chart = createChart(container, barSpec, { onMarkClick });

      const mark = container.querySelector('[data-mark-id]');
      expect(mark).not.toBeNull();

      chart.destroy();

      // After destroy, clicking the detached mark should not fire the handler.
      mark!.dispatchEvent(createMouseEvent('click'));
      expect(onMarkClick).not.toHaveBeenCalled();
    });

    it('removes event listeners on update', () => {
      const onMarkClick = vi.fn();
      const chart = createChart(container, barSpec, { onMarkClick });

      // Update triggers a re-render which should clean up old listeners
      chart.update(lineSpec);

      // Find mark in the new render
      const mark = container.querySelector('[data-mark-id]');
      expect(mark).not.toBeNull();

      // Click the new mark - should still fire since new listeners were wired
      mark!.dispatchEvent(createMouseEvent('click'));
      expect(onMarkClick).toHaveBeenCalledTimes(1);

      chart.destroy();
    });
  });
});
