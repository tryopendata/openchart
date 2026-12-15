import { expect, it } from 'vitest';
import { sequenceAt, sequenceSchedule } from '../sequence';

it('starts on the opening reveal, holds and cuts at the exact boundary', () => {
  const result = sequenceSchedule({
    version: 1,
    intro: { style: 'draw', durationMs: 1200 },
    steps: [{ id: 'cut', atMs: 3000, durationMs: 0, spec: {} }],
  });
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  expect(result.value).toEqual({
    start: 'manual',
    durationMs: 3000,
    intervals: [
      { id: 'intro', atMs: 0, durationMs: 1200, endMs: 1200, ease: 'smooth' },
      { id: 'cut', atMs: 3000, durationMs: 0, endMs: 3000, ease: 'smooth' },
    ],
  });
  expect(
    [-10, 600, 1200, 2999, 3000, 4000].map((ms) => {
      const s = sequenceAt(result.value, ms);
      return [s.timeMs, s.stepId, s.phase, s.progress];
    }),
  ).toEqual([
    [0, 'intro', 'intro', 0],
    [600, 'intro', 'intro', 0.8778],
    [1200, 'intro', 'hold', 1],
    [2999, 'intro', 'hold', 1],
    [3000, 'cut', 'hold', 1],
    [3000, 'cut', 'hold', 1],
  ]);
});
