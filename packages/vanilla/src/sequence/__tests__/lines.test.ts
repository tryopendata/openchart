import { expect, it } from 'vitest';
import { scene } from '../../../test/sequence-scenes';
import { prepareLines } from '../lines';

it.each([
  320, 640,
])('projects North from full geometry in either seek direction at %i px', (width) => {
  const pair = scene('focus', 'zoom', width);
  const tween = prepareLines(pair);
  const line = pair.svg.querySelector('.oc-mark-line path')!;
  const first = (view: typeof pair.from) =>
    view.drawMarks.find((m) => m.type === 'line')!.points[0];
  const before = first(pair.from),
    after = first(pair.to);
  for (const p of [0.18, 0.9, 0.18]) {
    tween.paint(p);
    const [x, y] = line
      .getAttribute('d')!
      .slice(1)
      .split(/[, A-Z]/)
      .map(Number);
    expect(x).toBeCloseTo(before.x + (after.x - before.x) * p, 1);
    expect(y).toBeCloseTo(before.y + (after.y - before.y) * p, 1);
  }
  tween.dispose();
});
