import { chartSequence } from '@opendata-ai/openchart-vanilla/sequence';
import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { expect, it } from 'vitest';
import { rates, sequence } from '../../../../examples/src/data/chart-sequences';
import Harness from './SequenceBindingHarness.svelte';

it('keeps the zoom when deep state is reassigned with the same binding and a new theme', async () => {
  const view = render(Harness, {
    props: { spec: rates(), initial: chartSequence({ ...sequence(), start: 'manual' }) },
  });
  try {
    await waitFor(() => expect(view.container.querySelector('svg')).not.toBeNull());
    await fireEvent.click(view.getByText('Zoom'));
    expect(view.container.textContent).toContain('April low');
    await fireEvent.click(view.getByText('Restyle'));
    expect(
      Array.from(view.container.querySelectorAll('.oc-mark-line'), (el) =>
        el.getAttribute('data-key'),
      ),
    ).toEqual(['North']);
    expect(view.container.textContent).toContain('April low');
  } finally {
    view.unmount();
  }
});

it('retains a stable controlled highlight through recreation and binding removal', async () => {
  const view = render(Harness, {
    props: { spec: rates(), initial: chartSequence({ ...sequence(), start: 'manual' }) },
  });
  try {
    const order = () =>
      Array.from(view.container.querySelectorAll('.oc-mark-line'), (el) =>
        el.getAttribute('data-key'),
      );
    await waitFor(() => expect(order()).toEqual(['South', 'West', 'North']));
    await fireEvent.click(view.getByText('Recreate'));
    expect(order()).toEqual(['South', 'West', 'North']);
    await fireEvent.click(view.getByText('Remove'));
    expect(order()).toEqual(['South', 'West', 'North']);
  } finally {
    view.unmount();
  }
});
