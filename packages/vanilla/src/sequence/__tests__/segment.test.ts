import { expect, it } from 'vitest';
import { example, scene } from '../../../test/sequence-scenes';
import { createSegment } from '../segment';

it('samples endpoint labels and every custom track at the same progress without a tail', () => {
  const pair = scene('band', 'focus');
  const marker = pair.svg.querySelector('[data-endpoint-key="North"] .oc-endpoint-marker');
  const source = pair.source.querySelector('[data-endpoint-key="North"] .oc-endpoint-marker');
  const y1 = Number(source?.getAttribute('cy'));
  const y2 = Number(marker?.getAttribute('cy'));
  const sample = createSegment(pair, example().schedule.intervals[2], [
    ({ svg }) => ({
      paint(p) {
        svg.setAttribute('data-progress', String(p));
      },
      dispose() {
        svg.removeAttribute('data-progress');
      },
    }),
  ]);
  sample.paint(0.3);
  expect(pair.svg.getAttribute('data-progress')).toBe('0.3');
  expect(y1).not.toBe(y2);
  expect(Number(marker?.getAttribute('cy'))).toBeCloseTo(y1 + (y2 - y1) * 0.3, 2);
  sample.dispose();
  expect(pair.svg.hasAttribute('data-progress')).toBe(false);
});
