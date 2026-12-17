import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ladleServer } from '../ladle-server.mjs';

for (const { name, env, port, reuse } of [
  { name: 'local default', env: {}, port: 61000, reuse: true },
  { name: 'CI default', env: { CI: '1' }, port: 61000, reuse: false },
  { name: 'isolated checkout', env: { OPENCHART_TEST_PORT: '61124' }, port: 61124, reuse: false },
  { name: 'lowest permitted port', env: { OPENCHART_TEST_PORT: '1024' }, port: 1024, reuse: false },
  { name: 'highest permitted port', env: { OPENCHART_TEST_PORT: '65535' }, port: 65535, reuse: false },
]) {
  test(`Ladle starts and serves on the same port for ${name}`, () => {
    assert.deepEqual(ladleServer(env), {
      command: `cd examples && BROWSER=none bunx ladle serve --port ${port}`,
      url: `http://localhost:${port}`,
      reuseExistingServer: reuse,
    });
  });
}

for (const value of ['', 'abc', '80', '1023', '65536', '70000', '61124.5', '61124x']) {
  test(`Ladle rejects OPENCHART_TEST_PORT=${JSON.stringify(value)}`, () => {
    assert.throws(() => ladleServer({ OPENCHART_TEST_PORT: value }), {
      name: 'Error',
      message: `OPENCHART_TEST_PORT must be an integer from 1024 to 65535, got ${JSON.stringify(value)}`,
    });
  });
}
