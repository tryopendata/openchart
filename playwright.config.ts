import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright config for e2e tests: visual regression + layout invariants.
 *
 * Run:
 *   bun run test:visual         # visual regression only
 *   bun run test:visual:update  # regenerate visual baselines
 *   bun run test:invariants     # layout invariant checks only
 *
 * Set OPENCHART_TEST_PORT to serve Ladle on another port, so two checkouts
 * can run the suite at once. Only the default port reuses a running server.
 */

const DEFAULT_LADLE_PORT = 61000;

/**
 * Reads the Ladle port from OPENCHART_TEST_PORT, defaulting to 61000 when the
 * variable is unset.
 *
 * @throws {Error} When the variable is set to anything but an integer from
 * 1024 to 65535, including an empty value.
 */
function ladlePort(raw: string | undefined): number {
  if (raw === undefined) return DEFAULT_LADLE_PORT;
  const port = /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
  if (!(port >= 1024 && port <= 65535)) {
    throw new Error(
      `OPENCHART_TEST_PORT must be an integer from 1024 to 65535, got ${JSON.stringify(raw)}`,
    );
  }
  return port;
}

const port = ladlePort(process.env.OPENCHART_TEST_PORT);
const ladleUrl = `http://localhost:${port}`;

export default defineConfig({
  // Run serially so the Ladle dev server and chart rendering are deterministic.
  fullyParallel: false,
  workers: 1,
  // No retries - we want flakes to be loud, not hidden.
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: ladleUrl,
    viewport: { width: 1280, height: 900 },
    // Force a consistent device scale so baselines compare cleanly across machines.
    deviceScaleFactor: 1,
    colorScheme: 'light',
  },
  projects: [
    {
      name: 'a11y',
      testDir: './e2e/a11y',
      use: { ...devices['Desktop Chrome'], deviceScaleFactor: 1 },
    },
    // Entrance choreography: seeks paused CSS animations to fixed times, so
    // it never depends on the wall clock.
    {
      name: 'motion',
      testDir: './e2e/motion',
      use: { ...devices['Desktop Chrome'], deviceScaleFactor: 1 },
    },
    {
      name: 'motion-webkit',
      testDir: './e2e/motion',
      use: { ...devices['Desktop Safari'], deviceScaleFactor: 1 },
    },
    {
      name: 'chart-map-design',
      testDir: './e2e/chart-map-design',
      use: { ...devices['Desktop Chrome'], deviceScaleFactor: 1 },
    },
    {
      name: 'chart-map-design-webkit',
      testDir: './e2e/chart-map-design',
      use: { ...devices['Desktop Safari'], deviceScaleFactor: 1 },
    },
    {
      name: 'annotation-invariants',
      testDir: './e2e/annotation-invariants',
      use: { ...devices['Desktop Chrome'], deviceScaleFactor: 1 },
    },
    {
      name: 'annotation-invariants-webkit',
      testDir: './e2e/annotation-invariants',
      use: { ...devices['Desktop Safari'], deviceScaleFactor: 1 },
    },
    {
      name: 'visual',
      testDir: './e2e/visual',
      testMatch: /stories\.spec\.ts$/,
      snapshotDir: './e2e/visual/__screenshots__',
      use: {
        ...devices['Desktop Chrome'],
        deviceScaleFactor: 1,
      },
      // Keep strict. Any pixel drift surfaces as a failure.
      expect: {
        toHaveScreenshot: {
          maxDiffPixelRatio: 0.001,
          threshold: 0.1,
          animations: 'disabled',
          caret: 'hide',
        },
      },
    },
    // Mobile visual regression: 390px viewport puts the story container in
    // the compact (<400px) breakpoint band. deviceScaleFactor stays 1 so
    // baselines compare across machines (same rationale as `visual`).
    {
      name: 'visual-mobile',
      testDir: './e2e/visual',
      testMatch: /stories-mobile\.spec\.ts$/,
      snapshotDir: './e2e/visual/__screenshots__',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 1,
      },
      expect: {
        toHaveScreenshot: {
          maxDiffPixelRatio: 0.001,
          threshold: 0.1,
          animations: 'disabled',
          caret: 'hide',
        },
      },
    },
    {
      name: 'invariants',
      testDir: './e2e/invariants',
      use: {
        ...devices['Desktop Chrome'],
        deviceScaleFactor: 1,
      },
    },
    // GIF export correctness: real-browser check that exportGIF produces a
    // multi-frame animated GIF (happy-dom can't rasterize, so this can't be a
    // unit test).
    {
      name: 'gif',
      testDir: './e2e/gif',
      use: {
        ...devices['Desktop Chrome'],
        deviceScaleFactor: 1,
      },
    },
    // Canvas scatter frame pacing: the canvas mark layer's reason to exist is
    // that a high-cardinality update stays smooth, and only a real compositor
    // can say whether it does.
    {
      name: 'perf',
      testDir: './e2e/perf',
      use: {
        ...devices['Desktop Chrome'],
        deviceScaleFactor: 1,
      },
    },
    // Mobile Chromium: catches narrow-viewport layout bugs (label collisions,
    // degenerate ticks) that the desktop project never sees.
    {
      name: 'invariants-chromium-mobile',
      testDir: './e2e/invariants',
      use: {
        ...devices['Pixel 7'],
      },
    },
    // Narrow mobile Chromium: a viewport inside the compact (<400px)
    // breakpoint band. Pixel 7 is 412px — the compact band CI would
    // otherwise never see is where the 7.9.x label drops lived.
    {
      name: 'invariants-chromium-mobile-narrow',
      testDir: './e2e/invariants',
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 360, height: 740 },
      },
    },
    // Mobile WebKit: Playwright's WebKit shares the engine bugs that break
    // real iOS Safari (dominant-baseline divergence, tspan getBBox). Run on
    // a macOS host for font-metric fidelity; Linux WebKit uses FreeType and
    // measures text differently.
    {
      name: 'invariants-webkit-mobile',
      testDir: './e2e/invariants',
      use: {
        ...devices['iPhone 13'],
      },
    },
  ],
  webServer: {
    // Ladle dev server, on the same port as baseURL above.
    command: `cd examples && BROWSER=none bunx ladle serve --port ${port}`,
    url: ladleUrl,
    // A server already on a custom port may belong to another checkout, so
    // only the default port is reused, and never on CI.
    reuseExistingServer: !process.env.CI && port === DEFAULT_LADLE_PORT,
    timeout: 120_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
