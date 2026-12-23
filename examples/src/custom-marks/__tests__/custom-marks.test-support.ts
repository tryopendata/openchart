/** A small authored box plot with hand-checked quartiles, one outlier and one missing value. */
import type { ChartInput, LayerInput } from '@opendata-ai/openchart-core';
import { compileChart } from '@opendata-ai/openchart-engine';
import { expandBoxplot } from '../boxplot';
import type { AuthoredDocument, CustomMarks } from '../expand';
import { expandCustomMark } from '../expand';

export const marks: CustomMarks = { 'newsroom/boxplot': { 1: expandBoxplot } };

/** North: 10, 20, 30, 40, 50. South: 20, 22, 24, 26, 90, so 90 is past 26 + 1.5 * 4. */
export const waits: AuthoredDocument = {
  mark: { type: 'newsroom/boxplot', version: 1 },
  data: [
    { clinic: 'North', minutes: 30, area: 'City' },
    { clinic: 'North', minutes: 10, area: 'City' },
    { clinic: 'North', minutes: 50, area: 'City' },
    { clinic: 'North', minutes: '20', area: 'City' },
    { clinic: 'North', minutes: 40, area: 'City' },
    { clinic: 'North', minutes: null, area: 'City' },
    { clinic: 'South', minutes: 24, area: 'Coast' },
    { clinic: 'South', minutes: 90, area: 'Coast' },
    { clinic: 'South', minutes: 20, area: 'Coast' },
    { clinic: 'South', minutes: 26, area: 'Coast' },
    { clinic: 'South', minutes: 22, area: 'Coast' },
  ],
  encoding: {
    x: { field: 'minutes', type: 'quantitative', title: 'Minutes waited', axis: { format: '.0f' } },
    y: { field: 'clinic', type: 'nominal', title: 'Clinic' },
  },
  chrome: { title: 'Waits are longer in the North' },
  animation: false,
};

/** Change encoding channels without touching the shared document. */
export function withEncoding(channels: Record<string, unknown>): AuthoredDocument {
  return { ...waits, encoding: { ...(waits.encoding as object), ...channels } };
}

/** Expand a document this host must accept. */
export function expandValid(document: unknown): ChartInput | LayerInput {
  const { spec, errors } = expandCustomMark(document, marks);
  if (!spec) throw new Error(JSON.stringify(errors));
  return spec as ChartInput | LayerInput;
}

/** Lay out an accepted document. */
export function layoutOf(document: unknown, size = { width: 640, height: 360 }) {
  return compileChart(expandValid(document), { ...size, onWarn: () => {} });
}
