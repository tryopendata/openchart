import { expect, it } from 'vitest';
import { scene } from '../../../test/sequence-scenes';
import { prepareAnnotations } from '../annotations';

it('keeps the incoming ring on April while the x scale is still moving', () => {
  const pair = scene('focus', 'zoom');
  const april = (view: typeof pair.to) => {
    const line = view.drawMarks.find((m) => m.type === 'line')!;
    return line.points[3];
  };
  const frames = prepareAnnotations(pair);
  const dot = pair.svg.querySelector('[data-annotation-id="low"] .oc-annotation-dot')!;
  const before = april(pair.from),
    after = april(pair.to);
  for (const p of [0.15, 0.8, 0.3]) {
    frames.paint(p);
    expect(Number(dot.getAttribute('cx'))).toBeCloseTo(before.x + (after.x - before.x) * p, 1);
    expect(Number(dot.getAttribute('cy'))).toBeCloseTo(before.y + (after.y - before.y) * p, 1);
  }
  frames.dispose();
});
