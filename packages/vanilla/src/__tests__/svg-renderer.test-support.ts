/**
 * Compile-and-render helper shared by the SVG renderer suites.
 */

import type { ChartSpec, CompileOptions } from '@opendata-ai/openchart-engine';
import { compileChart } from '@opendata-ai/openchart-engine';
import { createContainer } from '../__test-fixtures__/dom';
import { renderChartSVG } from '../svg-renderer';

export const COMPILE_OPTS: CompileOptions = { width: 600, height: 400 };

/**
 * Compile a spec and render into a fresh container.
 * Returns both the SVG element and the container for querying.
 */
export function renderSpec(spec: ChartSpec, opts: CompileOptions = COMPILE_OPTS) {
  const container = createContainer(opts.width, opts.height);
  const layout = compileChart(spec, opts);
  const svg = renderChartSVG(layout, container);
  return { svg, container, layout };
}
