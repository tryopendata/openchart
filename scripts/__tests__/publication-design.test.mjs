/** Enforce the palette and typography review on built packages in test:scripts. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkMode, screen } from '../verification/live/check-publication.mjs';

for (const mode of ['light', 'dark']) {
  test(`the ${mode} publication roles reach compiled marks, keys and text`, () => {
    checkMode(mode);
  });
}
test('the publication screen rejects indistinguishable slots and weak contrast', () => {
  assert.throws(
    () => screen('collision', ['#0066a7', '#0066a7'], '#ffffff'),
    /collision normal slots 1\/2 separated by 0/,
  );
  assert.throws(
    () => screen('contrast', ['#ffffff', '#000000'], '#ffffff'),
    /contrast minimum contrast 1 on #ffffff/,
  );
});
