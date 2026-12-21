/** Warning identities must survive composition, source reuse and repeated requests. */
import { describe, expect, it } from 'vitest';
import { compileChart, compileLayer } from '../../compile';
import { compile } from '../../compiler';

const options = { width: 640, height: 400 };
const encoding = {
  x: { field: 'deprecatedGdp', type: 'nominal' },
  y: { field: 'v', type: 'quantitative' },
  color: { field: 'deprecatedGdp', type: 'nominal' },
} as const;
const data = [
  { deprecatedGdp: 1, v: 4 },
  { deprecatedGdp: 2, v: 8 },
];
const chart = { mark: 'point' as const, encoding, data };
const mismatch = 'Field "deprecatedGdp" looks quantitative but was declared as nominal';

describe('authored warning occurrences', () => {
  it('preserves equal messages from distinct channels on each call to a shared logger', () => {
    const sent: string[] = [];
    const onWarn = (message: string) => sent.push(message);
    compileChart(chart, { ...options, onWarn });
    compileChart(chart, { ...options, onWarn });
    expect(sent).toEqual([mismatch, mismatch, mismatch, mismatch]);
    expect(compile(chart).warnings).toEqual([mismatch, mismatch]);
  });

  it('keeps nested inherited occurrences separate through independent axis measurement', () => {
    const sent: string[] = [];
    const onWarn = (message: string) => sent.push(message);
    const layer = {
      resolve: { scale: { y: 'independent' as const } },
      data,
      encoding,
      layer: [{ layer: [{ mark: 'point' as const }, { mark: 'point' as const }] }],
    };
    const original = structuredClone(layer);
    compileLayer(layer, { ...options, onWarn });
    compileChart(layer, { ...options, onWarn });
    expect(sent).toEqual(Array(8).fill(mismatch));
    expect(layer).toEqual(original);
  });

  it('retains repeated schema advisories for each author during layer inspection', () => {
    const $schema = 'https://vega.github.io/schema/vega-lite/v5.json';
    const layer = { $schema, layer: [{ $schema, layer: [{ ...chart, $schema }] }] };
    const schema =
      '[openchart] "$schema" is accepted for Vega-Lite compatibility but ignored; it can be removed.';
    expect(compile(layer).warnings).toEqual([
      schema,
      schema,
      schema,
      'Layer inspection returns only the first mark. Use compileChart to render the whole figure.',
      mismatch,
      mismatch,
    ]);
  });

  it('reports the inferred theta once without naming its generated y alias', () => {
    const input = {
      mark: 'arc',
      data: [
        { kind: 'A', v: 5 },
        { kind: 'B', v: 6 },
      ],
      encoding: { theta: { field: 'v' }, color: { field: 'kind', type: 'nominal' } },
    };
    const sent: string[] = [];
    compileChart(input, { ...options, onWarn: (message) => sent.push(message) });
    const expected = [
      'Inferred encoding.theta.type as "quantitative" from data values for field "v"',
    ];
    expect(sent).toEqual(expected);
    expect(compile(input).warnings).toEqual(expected);
  });

  it('does not classify ignored settings as deprecations', () => {
    const sent: string[] = [];
    const onWarn = (message: string) => sent.push(message);
    const input = {
      ...chart,
      encoding: { x: encoding.y, y: encoding.y },
      labels: { highlightedOnly: true },
    };
    compileChart(input, { ...options, onWarn });
    compileChart(input, { ...options, onWarn });
    expect(sent).toEqual([
      'labels.highlightedOnly has no effect without encoding.color.highlight.',
      'labels.highlightedOnly has no effect without encoding.color.highlight.',
    ]);
  });
});
