import type { ChartSpec } from '@opendata-ai/openchart-core';
import { cleanup, render, waitFor } from '@testing-library/svelte';
import { afterEach, describe, expect, it, onTestFinished } from 'vitest';
import Chart from '../Chart.svelte';

const spec: ChartSpec = {
  mark: 'bar',
  data: [{ name: 'A', value: 10 }],
  encoding: {
    x: { field: 'value', type: 'quantitative' },
    y: { field: 'name', type: 'nominal' },
  },
};

/** Every chart render rebuilds its screen-reader data table, so each addition is one render. */
function renderCount(records: MutationRecord[]): number {
  let renders = 0;
  for (const record of records) {
    for (const node of record.addedNodes) {
      if (node instanceof HTMLElement && node.classList.contains('oc-sr-only')) renders++;
    }
  }
  return renders;
}

afterEach(() => cleanup());

describe('mount with revision', () => {
  it('renders once at mount and once more when spec and revision change together', async () => {
    const target = document.body.appendChild(document.createElement('div'));
    const records: MutationRecord[] = [];
    const observer = new MutationObserver((batch) => records.push(...batch));
    observer.observe(target, { childList: true, subtree: true });
    onTestFinished(() => observer.disconnect());

    const { container, rerender } = render(Chart, {
      target,
      props: { spec, revision: 1, autoResize: false },
    });
    await waitFor(() => expect(container.querySelector('svg')).not.toBeNull());
    expect(container.querySelector('.oc-mark-label')?.textContent).toBe('10');

    // The update queues behind any redundant post-mount update, so once its label shows, the
    // count includes everything the mount itself caused.
    await rerender({ spec: { ...spec, data: [{ name: 'B', value: 5 }] }, revision: 2 });
    await waitFor(() => expect(container.querySelector('.oc-mark-label')?.textContent).toBe('5'));

    expect(renderCount([...records, ...observer.takeRecords()])).toBe(2);
  });
});
