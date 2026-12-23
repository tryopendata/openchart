import { compileTable } from '@opendata-ai/openchart-engine';
import { createTable } from '@opendata-ai/openchart-vanilla';

/** Draws the table and labels its host with the row count the compiler reports. */
export function mount(host, spec) {
  const { rows } = compileTable(spec, { width: 640, height: 400 });
  host.setAttribute('aria-label', `${rows.length} rows`);
  return createTable(host, spec, { autoResize: false });
}
