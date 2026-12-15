/** Exercise the optional binding through its actual install contract. */
import { expect, it, vi } from 'vitest';
import { rates, sequence } from '../../../../../examples/src/data/chart-sequences';
import { value } from '../../../test/sequence-scenes';
import { createContainer } from '../../__test-fixtures__/dom';
import { renderChartSVG } from '../../svg-renderer';
import { chartSequence } from '../binding';
import { sequenceKey } from '../bridge';
import { movingLayout } from '../render';

it('cancels an in-progress interval on tab hide and waits for explicit Play', () => {
  const container = createContainer(640, 420);
  const binding = chartSequence({ ...sequence(), start: 'manual' })[sequenceKey];
  const plan = value(binding.stage(rates(), { width: 640, height: 420 }));
  const session = binding.attach(
    {
      container,
      canPlay: () => true,
      report: (problem) => {
        throw new Error(problem.message);
      },
      install(target, mode) {
        container.replaceChildren();
        return renderChartSVG(mode === 'moving' ? movingLayout(target) : target.layout, container, {
          plotClip: target.plotClip,
        });
      },
    },
    plan,
  );
  const player = session.controller;
  let playing = false;
  const stop = player.subscribe((state) => {
    playing = state.playing;
  });
  try {
    player.seek(7150);
    player.play();
    expect(playing).toBe(true);
    const before = container.innerHTML;
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(playing).toBe(false);
    vi.restoreAllMocks();
    document.dispatchEvent(new Event('visibilitychange'));
    expect([playing, container.innerHTML]).toEqual([false, before]);
  } finally {
    vi.restoreAllMocks();
    stop();
    session.destroy();
    container.remove();
  }
});
