/** Exercise package boundaries from the perspective of both renderer and publisher. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as core from '@opendata-ai/openchart-core';
import * as engine from '@opendata-ai/openchart-engine';
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import fixtures from '../verification/inputs.json' with { type: 'json' };

const spec = fixtures.find(({ id }) => id === 'comparison/bar-basic').spec;
const size = { width: 680, height: 400 };

test('publisher imports keep the supported sizing and editing APIs', () => {
  assert.equal(core.NARROW_VIEWPORT_MAX, 500);
  assert.equal(engine.facetMinHeight(3, 2), 300);
  assert.equal(engine.legendGap(680), 8);
  assert.equal(typeof engine.previewConnectorOffset, 'function');
  assert.equal(typeof engine.computeArrowheadPoints, 'function');
});

test('shared placement and camera geometry stay on internal entries', async () => {
  const metrics = await import('@opendata-ai/openchart-core/internal');
  const geometry = await import('@opendata-ai/openchart-engine/internal');
  assert.deepEqual(geometry.automaticControlPoint({ x: 10, y: 0 }, { x: 20, y: 5 }), { x: 16, y: 1 });
  assert.equal(metrics.TICK_LABEL_OFFSET, 6);
  for (const key of Object.keys(metrics)) assert.ok(!(key in core), key);
  for (const key of Object.keys(geometry)) assert.ok(!(key in engine), key);
});

test('a registered mark renderer also paints detached exports', t => {
  const builtin = engine.getChartRenderer('bar');
  t.after(() => engine.registerChartRenderer('bar', builtin));
  assert.doesNotMatch(renderStaticSVG(spec, size), /#ee3300/);
  engine.registerChartRenderer('bar', (...args) =>
    builtin(...args).map(mark => ({ ...mark, fill: '#ee3300' })),
  );
  assert.match(renderStaticSVG(spec, size), /fill="#ee3300"/);
});
