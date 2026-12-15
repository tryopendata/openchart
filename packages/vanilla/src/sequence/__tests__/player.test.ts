import { expect, it } from 'vitest';
import { example } from '../../../test/sequence-scenes';
import { createSequencePlayer } from '../player';
import type { SequenceSnapshot } from '../types';

it('distinguishes idle, intro, a paused seek, a settled destination and the last hold', () => {
  let view = '';
  const player = createSequencePlayer(example(), {
    still(target) {
      view = target.id ?? 'base';
    },
    sample(frame) {
      view = `${frame.phase}/${frame.stepId}`;
    },
    dispose() {},
  });
  let state: SequenceSnapshot | undefined;
  const stop = player.subscribe((s) => {
    state = s;
  });
  const check = (picture: string, timeMs: number, stepId: string | null, ended = false) => {
    expect([view, state]).toEqual([
      picture,
      { stepId, timeMs, durationMs: 10900, playing: false, ended },
    ]);
  };
  player.pause();
  check('base', 0, null);
  player.seek(0);
  check('intro/intro', 0, 'intro');
  player.goTo('intro');
  check('intro', 1200, 'intro');
  player.seek(99999);
  check('return', 10900, 'return', true);
  player.seek(7500);
  check('transition/zoom', 7500, 'zoom');
  expect(player.seek(Number.NaN).ok).toBe(false);
  expect(player.goTo('unknown').ok).toBe(false);
  check('transition/zoom', 7500, 'zoom');
  player.showBase();
  check('base', 0, null);
  stop();
  player.destroy();
});
