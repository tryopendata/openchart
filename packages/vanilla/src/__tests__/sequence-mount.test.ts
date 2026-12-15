/** Mount a companion, change views without recreating the instance, and refuse an invalid proposal. */
import type { SequenceDiagnostic } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { rates, sequence } from '../../../../examples/src/data/chart-sequences';
import { createContainer } from '../__test-fixtures__/dom';
import { createChart } from '../mount';
import { chartSequence } from '../sequence';

it('keeps the settled zoom, clock and base export usable after a refused replacement', () => {
  const container = createContainer(640, 420);
  const base = rates();
  const binding = chartSequence({ ...sequence(), start: 'manual' });
  const problems: SequenceDiagnostic[] = [];
  const chart = createChart(container, base, {
    sequence: binding,
    onSequenceDiagnostic: (d) => problems.push(d),
  });
  const series = () =>
    Array.from(container.querySelectorAll('.oc-mark-line'), (el) => el.getAttribute('data-key'));
  const control = chart.sequence!;
  expect(series()).toEqual(['South', 'North', 'West']);
  control.goTo('zoom');
  expect(series()).toEqual(['North']);
  expect(container.querySelector('[data-oc-plot-clip]')).not.toBeNull();
  const bad = sequence();
  bad.steps[2].atMs = 5500;
  chart.update({ ...base, chrome: { title: 'Rejected' } }, { sequence: chartSequence(bad) });
  expect(problems).toContainEqual(
    expect.objectContaining({ path: 'steps[2].atMs', stepId: 'zoom' }),
  );
  expect(container.textContent).not.toContain('Rejected');
  expect(series()).toEqual(['North']);
  expect(chart.export('svg')).not.toContain('April low');
  control.seek(7500);
  expect(chart.beginManualUpdate(base)).toBeNull();
  chart.replayEntrance();
  chart.setTheme({ darkMode: 'force' });
  expect(container.querySelector('[data-annotation-id="low"]')).not.toBeNull();
  control.goTo('return');
  expect(series()).toEqual(['South', 'North', 'West']);
  chart.update(base, { sequence: null });
  expect(chart.sequence).toBeNull();
  expect(control.play().ok).toBe(false);
  chart.destroy();
  container.remove();
});
