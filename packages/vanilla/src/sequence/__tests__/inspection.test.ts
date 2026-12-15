/** A moving sequence cannot present a destination value as a current observation. */
import { expect, it } from 'vitest';
import { rates } from '../../../../../examples/src/data/chart-sequences';
import { createContainer } from '../../__test-fixtures__/dom';
import { registerReaderHost } from '../../interactions/reader-arbitration';
import { createChart } from '../../mount';
import { createObservationReader } from '../../observation-reader';

it('refuses a programmatic pin on a moving frame, then accepts the same visible datum at rest', () => {
  const base = rates(true);
  const container = createContainer();
  const chart = createChart(container, { ...base, animation: false });
  let moving = true;
  const release = registerReaderHost(chart, {
    isEditing: () => false,
    sequenceMode: () => (moving ? 'moving' : 'settled'),
    getSpec: () => base,
    suspendNavigation: () => () => {},
    subscribe: () => () => {},
  });
  const reader = createObservationReader(container, chart, base, () => {});
  const datum = base.data[1];
  reader.pin(datum);
  expect(reader.selection.pinned).toEqual([]);
  moving = false;
  reader.pin(datum);
  expect(reader.selection.pinned).toMatchObject([{ datum, state: 'visible' }]);
  reader.destroy();
  release();
  chart.destroy();
  container.remove();
});
