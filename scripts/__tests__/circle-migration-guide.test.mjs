/** Run the migration and rollback examples in docs/reference/marks.md. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { migrateCircleMarks } from '@opendata-ai/openchart-engine';

const guide = readFileSync(new URL('../../docs/reference/marks.md', import.meta.url), 'utf8');
const section = guide.split('### Migrate circle to lollipop')[1].split('\n---\n')[0];
const [, example] = section.match(/```ts\n([\s\S]*?)\n```/);
const [, rollBackSource] = section.match(/```js\n([\s\S]*?)\n```/);
const saved = new Function(`${example.match(/const saved = [\s\S]*?\n};/)[0]} return saved;`)();
const rollBack = new Function(`${rollBackSource} return rollBack;`)();

test('the circle migration example makes the changes its comment describes', () => {
  const { spec, valid } = migrateCircleMarks(saved);
  assert.equal(valid, true);
  assert.equal(spec.mark, 'lollipop');
  assert.deepEqual(spec.encoding.x.axis, { domain: false });
});

test('the rollback example restores every document the migration changed', () => {
  const color = { field: 'team', type: 'nominal' };
  const { data, encoding } = saved;
  const compact = { encoding: { x: { axis: { title: 'Won' } } } };
  const hidden = { ...encoding, x: { ...encoding.x, axis: false } };
  for (const document of [
    saved,
    { ...saved, mark: { type: 'circle', opacity: 0.5 }, encoding: { ...encoding, color } },
    { ...saved, encoding: hidden, overrides: { compact } },
    { data, encoding, layer: [{ mark: 'circle' }, { layer: [{ mark: 'circle', encoding: { color } }] }] },
  ]) {
    const { spec, repairs } = migrateCircleMarks(document);
    assert.notDeepEqual(spec, document);
    assert.deepEqual(rollBack(spec, JSON.parse(JSON.stringify(repairs))), document);
  }
});
