/**
 * Places consumer fixtures inside a consumer directory. A fixture's bare imports
 * resolve from its own location, so it has to sit in the consumer, not here.
 */
import { copyFileSync } from 'node:fs';
import { join } from 'node:path';

const FIXTURES_DIR = join(import.meta.dirname, 'fixtures');

/** Copies the named fixture into consumerRoot and returns the copy's path. */
export function placeFixture(consumerRoot, fixtureName) {
  const target = join(consumerRoot, fixtureName);
  copyFileSync(join(FIXTURES_DIR, fixtureName), target);
  return target;
}
