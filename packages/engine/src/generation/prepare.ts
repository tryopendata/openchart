/** Joins the compact schema with its decoder, its encoder and the engine's own validation. */
import type { ValidationError } from '../compiler/types';
import { validateSpec } from '../compiler/validate';
import { type CompactChart, decodeChart } from './decode';
import { encodeChart } from './encode';
import { readOutput } from './read';
import { checkRequest } from './request';
import { buildSchema } from './schema';
import { checkStoredValues } from './stored-values';
import type { ChartGeneration, GenerationRequest, GenerationResult } from './types';

/**
 * Build a compact chart schema from the fields and marks a host allows.
 *
 * The rows stay in the host: `decode` attaches them after the model has answered and then runs
 * `validateSpec`, which has the final say. A request, a response or a spec that the compact
 * format cannot represent comes back as errors and is never trimmed to fit.
 *
 * @example
 * const generation = prepareChartGeneration({
 *   fields: [
 *     { name: 'region', type: 'nominal' },
 *     { name: 'revenue', type: 'quantitative' },
 *   ],
 *   marks: ['bar', 'line'],
 * });
 * if (!generation.ok) throw new Error(generation.errors[0].message);
 * const result = generation.value.decode(JSON.parse(responseText), rows);
 */
export function prepareChartGeneration(
  request: GenerationRequest,
): GenerationResult<ChartGeneration> {
  const requestErrors = checkRequest(request);
  if (requestErrors.length > 0) return { ok: false, errors: requestErrors };
  // A copy, so a host that edits its request later cannot separate the decoder from the schema.
  const allowed = structuredClone(request);
  const schema = buildSchema(allowed);
  const defs = schema.$defs ?? {};
  return {
    ok: true,
    value: {
      // Also a copy, so editing it, or a provider format that shares it, leaves decode alone.
      schema: structuredClone(schema),
      decode(output, rows) {
        const errors: ValidationError[] = [];
        const read = readOutput(schema, output, defs, '', errors);
        if (errors.length > 0) return { ok: false, errors };
        const { chart } = read as { chart: CompactChart | { mark: 'unsupported'; reason: string } };
        if ('reason' in chart) {
          return { ok: true, value: { kind: 'unsupported', reason: chart.reason } };
        }
        const spec = decodeChart(chart, allowed, rows, errors);
        if (errors.length > 0) return { ok: false, errors };
        const validation = validateSpec(spec);
        if (!validation.valid) return { ok: false, errors: validation.errors };
        checkStoredValues(chart.filter, allowed, rows, '/chart/filter', errors);
        if (errors.length > 0) return { ok: false, errors };
        return { ok: true, value: { kind: 'chart', spec } };
      },
      encode: (spec) => encodeChart(spec, allowed),
    },
  };
}
