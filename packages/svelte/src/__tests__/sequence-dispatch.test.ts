/** The generic dispatcher forwards a chart companion and its diagnostics. */
import type { SequenceDiagnostic } from '@opendata-ai/openchart-core';
import { chartSequence } from '@opendata-ai/openchart-vanilla/sequence';
import { render, waitFor } from '@testing-library/svelte';
import { expect, it } from 'vitest';
import { rates, sequence } from '../../../../examples/src/data/chart-sequences';
import Visualization from '../Visualization.svelte';

it('reports the original path of a rejected sequence and mounts the base chart', async () => {
  const broken = sequence();
  broken.steps[2].atMs = 5500;
  const errors: SequenceDiagnostic[] = [];
  const props = {
    spec: rates(),
    sequence: chartSequence(broken),
    onSequenceDiagnostic: (d: SequenceDiagnostic) => errors.push(d),
  };
  const view = render(Visualization, { props });
  const host = view.container;
  try {
    await waitFor(() => expect(host.querySelector('svg')).not.toBeNull());
    expect(errors).toContainEqual(
      expect.objectContaining({ stepId: 'zoom', path: 'steps[2].atMs' }),
    );
    expect(
      Array.from(host.querySelectorAll('.oc-mark-line'), (el) => el.getAttribute('data-key')),
    ).toEqual(['South', 'North', 'West']);
  } finally {
    view.unmount();
  }
});
