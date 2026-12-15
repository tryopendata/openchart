import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { expect, it } from 'vitest';
import Harness from './SequenceBindingHarness.svelte';

it('keeps the zoom when deep state is reassigned with the same binding and a new theme', async () => {
  const view = render(Harness);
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
