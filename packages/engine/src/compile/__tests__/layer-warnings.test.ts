/** Layer settings that compile but don't do what they suggest, and the warning for each. */
import type { LayerSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileLayer } from '../../compile';
import { lineAndPoints, n, q, ROWS, SIZE } from './faceted-layer.test-support';

const warnings = (spec: LayerSpec, options: object = {}) => {
  const messages: string[] = [];
  compileLayer(spec, { ...SIZE, onWarn: (message) => messages.push(message), ...options });
  return messages;
};
const notes = [{ type: 'refline', y: 5 }];

describe('annotations on layers that cannot draw them', () => {
  const encoding = { x: q('x'), y: q('v') };
  const unused = (path: string) =>
    `[openchart] ${path} is not drawn. The figure or its first layer supplies annotations, so move these to the root annotations.`;

  it.each([
    ['a plain layer', {}],
    ['a faceted layer', { encoding: { ...encoding, facet: n('region') } }],
    ['a layer with two y axes', { resolve: { scale: { y: 'independent' } } }],
  ])('names the second layer of %s', (_name, extra) => {
    const layer = [{ mark: 'line' }, { mark: 'point', annotations: notes }];
    expect(warnings(lineAndPoints({ encoding, layer, ...extra }))).toEqual([
      unused('/layer/1/annotations'),
    ]);
  });

  it('names a nested layer and a breakpoint override', () => {
    const layer = [
      { annotations: notes, layer: [{ mark: 'line' }] },
      { layer: [{ mark: 'point', overrides: { compact: { annotations: notes } } }] },
    ];
    expect(warnings(lineAndPoints({ encoding, layer }))).toEqual([
      unused('/layer/0/annotations'),
      unused('/layer/1/layer/0/overrides/compact/annotations'),
    ]);
  });

  it('accepts annotations on the figure, the first layer and empty lists', () => {
    const first = { mark: 'line', annotations: notes, overrides: { compact: { annotations: [] } } };
    const layer = [first, { mark: 'point', annotations: [] }];
    expect(warnings(lineAndPoints({ encoding, layer }))).toEqual([]);
    expect(warnings(lineAndPoints({ encoding, annotations: notes }))).toEqual([]);
  });
});

describe('independent x between panels whose layers measure different things', () => {
  const data = ROWS.map((row) => ({ ...row, target: row.x * 10 }));
  const panels = (second: object, extra: object = {}) =>
    lineAndPoints({
      data,
      encoding: { y: q('v'), facet: n('region') },
      layer: [
        { mark: 'point', encoding: { x: q('x') } },
        { mark: 'rule', encoding: { x: second } },
      ],
      resolve: { scale: { x: 'independent' } },
      ...extra,
    });

  it('names both measures and still draws both layers in every panel', () => {
    const spec = panels(q('target'));
    expect(warnings(spec)).toEqual([
      '[openchart] /resolve/scale/x: "independent" applies between panels in a faceted layer. Inside each panel "x" and "target" share one x scale, so a much smaller measure can bunch up. Facet each measure in its own chart to give it a scale.',
    ]);
    const { facet, independentX } = compileLayer(spec, { ...SIZE, onWarn: () => {} });
    expect(independentX).toBeUndefined();
    expect(facet!.panels.length).toBeGreaterThan(1);
    for (const { marks } of facet!.panels)
      expect(new Set(marks.map(({ type }) => type))).toEqual(new Set(['point', 'rule']));
  });

  it('stays quiet when the layers share a measure or the panels share a scale', () => {
    expect(warnings(panels(q('x')))).toEqual([]);
    expect(warnings(panels(q('target'), { resolve: undefined }))).toEqual([]);
  });
});

describe('independent y between panels whose layers measure different things', () => {
  const data = ROWS.map((row) => ({ ...row, share: row.v / 100, lo: row.v - 1, hi: row.v + 1 }));
  const figure = (layer: object[], extra: object = {}) =>
    lineAndPoints({
      data,
      encoding: { x: q('x'), facet: n('region') },
      layer,
      resolve: { scale: { y: 'independent' } },
      ...extra,
    });
  const y = (field: string, extra: object = {}) => ({ encoding: { y: { ...q(field), ...extra } } });
  const line = { mark: 'line', ...y('v') };
  const between = (names: string) =>
    `[openchart] /resolve/scale/y: "independent" applies between panels in a faceted layer. Inside each panel ${names} share one y scale, so a much smaller measure can look flat. Facet each measure in its own chart to give it a scale.`;

  it('names both measures and says where independence applies', () => {
    const share = { mark: 'line', ...y('share') };
    expect(warnings(figure([line, share]))).toEqual([between('"v" and "share"')]);
    expect(warnings(figure([line, share], { resolve: undefined }))).toEqual([]);
    expect(
      warnings(figure([line, share], { encoding: { x: q('x'), row: n('region') }, resolve: {} })),
    ).toEqual([]);
  });

  it('treats a count as a measure of its own', () => {
    const count = { mark: 'line', encoding: { y: { ...q('v'), aggregate: 'count' } } };
    expect(warnings(figure([line, count]))).toEqual([between('"v" and "count of v"')]);
  });

  it('reads the field a breakpoint override selects', () => {
    const compact = { encoding: { y: { field: 'share' } } };
    const spec = figure([line, { mark: 'point', ...y('v'), overrides: { compact } }]);
    expect(warnings(spec)).toEqual([]);
    expect(warnings(spec, { width: 330 })).toEqual([between('"v" and "share"')]);
  });

  const mean = (name: 'aggregate' | 'joinaggregate') => ({
    mark: 'line',
    transform: [
      { [name]: [{ op: 'mean', field: 'v', as: 'average' }], groupby: ['region', 'x'] },
      { window: [{ op: 'max', field: 'average', as: 'peak' }], sort: [{ field: 'x' }] },
    ],
    ...y('peak'),
  });
  it.each([
    ['one field', [line, { mark: 'point', ...y('v') }]],
    [
      'two aggregates of one field',
      [
        { mark: 'line', ...y('v', { aggregate: 'mean' }) },
        { mark: 'line', ...y('v', { aggregate: 'max' }) },
      ],
    ],
    ['an aggregate transform of the same field', [line, mean('aggregate')]],
    ['a joined aggregate of the same field', [line, mean('joinaggregate')]],
    [
      'an interval around the value',
      [{ mark: 'area', encoding: { y: q('lo'), y2: q('hi') } }, line],
    ],
    [
      'an interval with its ends outlined',
      [
        { mark: 'area', encoding: { y: q('lo'), y2: q('hi') } },
        { mark: 'line', ...y('lo') },
        { mark: 'line', ...y('hi') },
      ],
    ],
    ['a layer without y', [line, { mark: 'rule' }]],
  ])('stays quiet for %s', (_name, layer) => {
    expect(warnings(figure(layer))).toEqual([]);
  });
});
