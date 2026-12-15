/** Connect a prepared companion to one live chart. */

import { type SequenceBinding, sequenceKey } from './bridge';
import { exportTargetSVG } from './export';
import { createSequencePlayer } from './player';
import { prepareSequenceScene } from './preflight';
import { sequenceFrames } from './render';

/** Bind portable JSON to a chart. The base and final viewport are supplied by the mount. */
export function chartSequence(input: unknown): SequenceBinding {
  return {
    [sequenceKey]: {
      stage: (base, options) => prepareSequenceScene(base, input, options),
      attach(host, plan) {
        const player = createSequencePlayer(plan, sequenceFrames(plan, host.install), {
          canPlay: host.canPlay,
        });
        const controller = {
          play: () => player.play(),
          pause: () => player.pause(),
          replay: () => player.replay(),
          seek: (ms: number) => player.seek(ms),
          goTo: (id: string) => player.goTo(id),
          showBase: () => player.showBase(),
          subscribe: player.subscribe,
          exportSVG(id: string) {
            const target = plan.resolveStep(id);
            return target.ok ? exportTargetSVG(host.container, plan, target.value) : target;
          },
        };
        return {
          controller,
          destroy: () => player.destroy(),
          rebind(next) {
            plan = next;
            player.rebind(next, sequenceFrames(next, host.install));
          },
        };
      },
    },
  };
}
