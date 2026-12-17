const DEFAULT_PORT = 61000;

/**
 * A custom port belongs to this checkout. Never attach to a server already using it.
 * @throws {Error} If OPENCHART_TEST_PORT is empty or is not an integer from 1024 to 65535.
 */
export function ladleServer({ OPENCHART_TEST_PORT: raw = String(DEFAULT_PORT), CI = '' }) {
  const port = Number(raw);
  if (!/^\d+$/.test(raw) || port < 1024 || port > 65535) {
    throw new Error(
      `OPENCHART_TEST_PORT must be an integer from 1024 to 65535, got ${JSON.stringify(raw)}`,
    );
  }

  return {
    command: `cd examples && BROWSER=none bunx ladle serve --port ${port}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !CI && port === DEFAULT_PORT,
  };
}
