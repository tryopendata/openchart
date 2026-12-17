/** Renderer overrides may omit the geometry required by the seekable SVG player. */
import { expect, it, vi } from 'vitest';
import { rates, sequence } from '../../../../../examples/src/data/chart-sequences';

it('refuses an unsupported custom line renderer before installing any views', async () => {
  vi.resetModules();
  const { registerMarkRenderer } = await import('../../svg-renderer');
  const { prepareSequenceScene } = await import('../preflight');
  registerMarkRenderer('line', () => document.createElementNS('http://www.w3.org/2000/svg', 'g'));
  expect(prepareSequenceScene(rates(), sequence(), { width: 640, height: 420 })).toMatchObject({
    ok: false,
    diagnostics: [{ code: 'unsupported-renderer', path: 'base.mark' }],
  });
  vi.resetModules();
});
