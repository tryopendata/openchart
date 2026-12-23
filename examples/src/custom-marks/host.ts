/** One chart that accepts custom marks and keeps its last good view. */

import { isChartSpec, isLayerSpec } from '@opendata-ai/openchart-core';
import type { ValidationError } from '@opendata-ai/openchart-engine';
import { type ChartInstance, createChart, type MountOptions } from '@opendata-ai/openchart-vanilla';
import { type CustomMarks, expandCustomMark } from './expand';

/** Mount options plus the marks this host draws and where it reports errors. */
export interface CustomMarkHostOptions extends MountOptions {
  marks: CustomMarks;
  onErrors: (errors: ValidationError[]) => void;
}

/** Draw authored chart documents in a container. A rejected document changes nothing. */
export function createCustomMarkHost(
  container: HTMLElement,
  { marks, onErrors, ...options }: CustomMarkHostOptions,
) {
  let chart: ChartInstance | undefined;
  return {
    /** The mounted chart, for exports and events. */
    get chart() {
      return chart;
    },
    /** Mount or update the chart. Returns false after reporting errors. */
    render(document: unknown): boolean {
      const { spec, errors } = expandCustomMark(document, marks);
      if (!spec) {
        onErrors(errors);
        return false;
      }
      if (!isChartSpec(spec) && !isLayerSpec(spec)) throw new TypeError('Expected a chart.');
      if (chart) chart.update(spec);
      else chart = createChart(container, spec, options);
      return true;
    },
    destroy(): void {
      chart?.destroy();
      chart = undefined;
    },
  };
}
