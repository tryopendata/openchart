/** The facet definitions and settings a faceted layer refuses, and where the error points. */
import { describe, expect, it } from 'vitest';
import { validateSpec } from '../validate';

const q = (field: string) => ({ field, type: 'quantitative' });
const facet = { field: 'region', type: 'nominal' };
const data = [
  { region: 'North', group: 'a', x: 0, v: 2 },
  { region: 'South', group: 'b', x: 1, v: 4 },
];
const layered = (extra: object = {}) => ({
  data,
  encoding: { x: q('x'), y: q('v'), facet },
  layer: [{ mark: 'line' }, { mark: 'point' }],
  ...extra,
});
const errors = (spec: object) =>
  validateSpec(spec).errors.map(({ path, message, suggestion }) => ({ path, message, suggestion }));
const position = { x: q('x'), y: q('v') };

describe('facet definitions in a layer', () => {
  it('accepts a facet inherited from the root or repeated the same way on every leaf', () => {
    expect(errors(layered())).toEqual([]);
    expect(
      errors(
        layered({
          encoding: position,
          layer: [
            { mark: 'line', encoding: { facet } },
            { layer: [{ mark: 'point', encoding: { facet: { ...facet, sort: 'ascending' } } }] },
          ],
        }),
      ),
    ).toEqual([]);
  });

  it('reports a layer without the facet at the channel that has it', () => {
    const spec = layered({
      encoding: position,
      layer: [{ mark: 'line' }, { mark: 'point', encoding: { facet } }],
    });
    expect(errors(spec)).toEqual([
      {
        path: '/layer/1/encoding/facet',
        message:
          'Every layer in a faceted figure needs the same panels, but /layer/0 has no facet channel.',
        suggestion: 'Move encoding.facet to the root layer so every layer inherits it.',
      },
    ]);
  });

  it.each([
    ['another field', 'facet', { ...facet, field: 'group' }, 'facet definitions'],
    ['another sort', 'facet', { ...facet, sort: null }, 'facet definitions'],
    ['another column count', 'facet', { ...facet, columns: 1 }, 'facet definitions'],
    ['another channel', 'row', facet, 'facet channels'],
  ])('reports %s on a second layer', (_name, channel, other, difference) => {
    const spec = layered({
      encoding: position,
      layer: [
        { mark: 'line', encoding: { facet } },
        { mark: 'point', encoding: { [channel]: other } },
      ],
    });
    expect(errors(spec)).toEqual([
      {
        path: `/layer/1/encoding/${channel}`,
        message: `Layers in a faceted figure must split into the same panels. /layer/0 and /layer/1 use different ${difference}.`,
        suggestion:
          'Set encoding.facet once on the root layer and remove it from the layers inside.',
      },
    ]);
  });
});

describe('scale policies of a faceted layer', () => {
  it.each(['shared', 'independent'])('accepts %s x and y between panels', (mode) => {
    expect(errors(layered({ resolve: { scale: { x: mode, y: mode } } }))).toEqual([]);
  });
});

describe('settings a layered panel cannot draw', () => {
  const second = (leaf: object) => layered({ layer: [{ mark: 'line' }, leaf] });
  it.each([
    ['youDrawIt', { mark: 'line', youDrawIt: { from: 0 } }],
    ['the sparkline display', { mark: 'line', display: 'sparkline' }],
    ['mirrored bars', { mark: { type: 'bar', mirror: true } }],
    ['labels.placement', { mark: 'bar', labels: { placement: 'inside' } }],
    ['the arc mark', { mark: 'arc' }],
  ])('refuses %s and names the layer', (label, leaf) => {
    expect(errors(second(leaf))).toContainEqual({
      path: '/encoding/facet',
      message: `Faceted layers cannot draw ${label} (/layer/1).`,
      suggestion: expect.any(String),
    });
    expect(errors({ ...second(leaf), encoding: position })).not.toContainEqual(
      expect.objectContaining({ message: expect.stringContaining('Faceted layers') }),
    );
  });

  it('refuses playback', () => {
    const encoding = { x: q('x'), y: q('v'), facet, time: { field: 'x' } };
    expect(errors(layered({ encoding })).map(({ path }) => path)).toContain('/encoding/time');
  });

  it('refuses the same setting inside a breakpoint override', () => {
    const leaf = { mark: 'bar', overrides: { compact: { labels: { placement: 'inside' } } } };
    expect(errors(second(leaf))).toContainEqual(
      expect.objectContaining({
        path: '/encoding/facet',
        message: 'Faceted layers cannot draw labels.placement (/layer/1/overrides/compact).',
      }),
    );
  });

  it.each([
    undefined,
    { scale: { y: 'independent' } },
  ])('refuses a second y axis inside the panels (resolve %j)', (resolve) => {
    const right = { ...q('x'), axis: { orient: 'right' } };
    const spec = second({ mark: 'line', encoding: { y: right } });
    expect(errors({ ...spec, ...(resolve && { resolve }) })).toEqual([
      {
        path: '/layer/1/encoding/y/axis/orient',
        message:
          'Faceted layers share one y axis in each panel, so one layer cannot move it to the right.',
        suggestion:
          'Remove axis.orient here, or facet each measure in its own chart. In a faceted layer, resolve.scale.y controls sharing between panels.',
      },
    ]);
  });

  it('refuses a breakpoint override that moves the axis of one layer', () => {
    const y = { axis: { orient: 'right' } };
    const leaf = { mark: 'point', overrides: { compact: { encoding: { y } } } };
    expect(errors(second(leaf)).map(({ path }) => path)).toEqual([
      '/layer/1/overrides/compact/encoding/y/axis/orient',
    ]);
  });

  it('accepts one axis moved for the whole figure', () => {
    const y = { ...q('v'), axis: { orient: 'right' } };
    expect(errors(layered({ encoding: { x: q('x'), y, facet } }))).toEqual([]);
  });

  it('refuses an independent scale on a nested layer', () => {
    const nested = {
      resolve: { scale: { y: 'independent' } },
      layer: [{ mark: 'line' }, { mark: 'point' }],
    };
    expect(errors(second(nested)).map(({ path }) => path)).toEqual(['/layer/1/resolve/scale/y']);
  });
});
