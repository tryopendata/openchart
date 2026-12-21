/** Saved callout positions and the review report returned to v9 document owners. */
import { describe, expect, it } from 'vitest';
import { migrateSpecV10, validateSpec } from '../../index';

const chart = {
  mark: 'line',
  data: [{ x: 2024, y: 5 }],
  encoding: {
    x: { field: 'x', type: 'ordinal' },
    y: { field: 'y', type: 'quantitative' },
  },
};
const label = { type: 'text', x: 2024, y: 5, text: 'Peak' };
const top = { ...label, anchor: 'top', offset: { dx: 10, dy: -8 } };
const bottom = { ...label, anchor: 'bottom', offset: { dy: 0 } };
// At 13 px and weight 400, the heuristic width of "Peak" is 29.627 px.
const moved = { ...top, offset: { dx: expect.closeTo(-4.8135, 6), dy: -8 } };
const added = { ...bottom, offset: { dx: expect.closeTo(-14.8135, 6), dy: 0 } };

function repair(path: string, from: number | undefined, to: number) {
  return {
    path: `${path}/offset/dx`,
    from,
    to: expect.closeTo(to, 6),
    reason: 'Subtract half the text width to preserve the centered v9 callout position.',
  };
}

function review(path: string) {
  return {
    path,
    message:
      'Check this callout visually. Its single-line width could not be established, so the offset is unchanged.',
  };
}

const step = { id: 'first', atMs: 500, durationMs: 300, spec: { annotations: [{ ref: 'peak' }] } };

describe('migrateSpecV10', () => {
  it('measures bold spans and authored typography without counting the delimiters', () => {
    const rich = { ...top, fontSize: 18, fontWeight: 500, text: 'New **high**' };
    const input = { ...chart, annotations: [rich, bottom] };
    // "New " at weight 500 is 41.82408 px and "high" at weight 700 is 37.998 px.
    const shifted = { ...rich, offset: { dx: expect.closeTo(-29.91104, 6), dy: -8 } };
    expect(migrateSpecV10(input)).toStrictEqual({
      spec: { ...chart, annotations: [shifted, added] },
      valid: true,
      repairs: [
        repair('/annotations/0', 10, -29.91104),
        repair('/annotations/1', undefined, -14.8135),
      ],
      errors: [],
    });
  });

  it('repairs each shared or nested layer and breakpoint at its own pointer on a writable copy', () => {
    const pin = Object.freeze({ ...top, offset: Object.freeze({ ...top.offset }) });
    const notes = Object.freeze([pin]);
    const compact = Object.freeze({ annotations: notes });
    const overrides = { compact, medium: { annotations: [bottom] }, full: compact };
    const leaf = Object.freeze({ ...chart, annotations: notes, overrides });
    const input = Object.freeze({
      data: [{ ...chart.data[0], raw: leaf }],
      annotations: notes,
      layer: [{ layer: [leaf] }, { ...chart, annotations: [bottom] }],
    });
    const original = structuredClone(input);
    const copy = migrateSpecV10(input);
    const shifted = { annotations: [moved] };
    const sizes = { compact: shifted, medium: { annotations: [added] }, full: shifted };
    const adjusted = { ...chart, ...shifted, overrides: sizes };
    expect(copy).toStrictEqual({
      spec: {
        data: original.data,
        ...shifted,
        layer: [{ layer: [adjusted] }, { ...chart, annotations: [added] }],
      },
      valid: true,
      repairs: [
        repair('/annotations/0', 10, -4.8135),
        repair('/layer/0/layer/0/annotations/0', 10, -4.8135),
        repair('/layer/0/layer/0/overrides/compact/annotations/0', 10, -4.8135),
        repair('/layer/0/layer/0/overrides/medium/annotations/0', undefined, -14.8135),
        repair('/layer/0/layer/0/overrides/full/annotations/0', 10, -4.8135),
        repair('/layer/1/annotations/0', undefined, -14.8135),
      ],
      errors: [],
    });
    const writable = copy.spec as { data: { raw: { annotations: (typeof top)[] } }[] };
    writable.data[0].raw.annotations[0].offset.dx = 100;
    expect(input).toStrictEqual(original);
  });

  it('reports each uncertain width without changing the note or invalidating the chart', () => {
    const uncertain = [
      { ...top, maxWidth: 200 },
      { ...top, maxWidth: null },
      { ...bottom, text: 'A\nB' },
      { ...top, subtitle: 'Annual' },
      { ...top, text: 'W'.repeat(20), fontSize: 8 },
      { ...top, text: '' },
      { ...top, fontSize: 0 },
      { ...top, text: 'W'.repeat(20), fontSize: -5 },
      { ...top, fontWeight: 0 },
    ];
    const annotations = [...uncertain, bottom];
    const input = { ...chart, overrides: { compact: { annotations } } };
    const at = '/overrides/compact/annotations';
    expect(migrateSpecV10(input)).toStrictEqual({
      spec: {
        ...chart,
        overrides: { compact: { annotations: [...uncertain, added] } },
      },
      valid: true,
      errors: [],
      repairs: [repair(`${at}/9`, undefined, -14.8135)],
      notices: uncertain.map((_, i) => review(`${at}/${i}`)),
    });
  });

  it('leaves automatic, side, unpinned, drop-line and non-text annotations alone', () => {
    const annotations = [
      { ...label, offset: top.offset },
      { ...top, anchor: 'auto' },
      { ...top, anchor: 'left' },
      { ...top, anchor: 'right' },
      { ...label, anchor: 'top' },
      { ...top, connector: 'drop-line' },
      { ...bottom, connector: { type: 'drop-line' } },
      { type: 'refline', y: 5, label: 'Mean', labelAnchor: 'top', labelOffset: top.offset },
      { type: 'range', x1: 2020, x2: 2024, label: 'Years', labelOffset: top.offset },
    ];
    const spec = { ...chart, annotations };
    expect(migrateSpecV10(spec)).toStrictEqual({ spec, valid: true, errors: [], repairs: [] });
  });

  it('repairs coordinate and point definitions in sequence companions and preserves references', () => {
    const point = {
      id: 'peak',
      type: 'text',
      text: 'Peak',
      point: { field: 'x', equal: 2024 },
      anchor: 'bottom',
      offset: { dy: 0 },
    };
    const other = { ...top, id: 'other' };
    const manual = { ...top, id: 'manual', subtitle: 'Annual' };
    const input = { version: 1, steps: [step], annotations: [point, other, manual] };
    const byPoint = { ...point, offset: added.offset };
    const byPosition = { ...other, offset: moved.offset };
    expect(migrateSpecV10(input, { kind: 'sequence' })).toStrictEqual({
      spec: { ...input, annotations: [byPoint, byPosition, manual] },
      valid: true,
      errors: [],
      repairs: [
        repair('/annotations/0', undefined, -14.8135),
        repair('/annotations/1', 10, -4.8135),
      ],
      notices: [review('/annotations/2')],
    });
  });

  it('preserves invalid companion offsets and reports the authored JSON Pointer', () => {
    const spec = {
      version: 1,
      steps: [step],
      annotations: [{ ...top, id: 'peak', offset: { dx: '5' } }],
    };
    expect(migrateSpecV10(spec, { kind: 'sequence' })).toStrictEqual({
      spec,
      valid: false,
      repairs: [],
      errors: [
        {
          code: 'INVALID_VALUE',
          path: '/annotations/0/offset/dx',
          message: 'Invalid value at annotations[0].offset.dx.',
          suggestion: 'Use a finite number.',
        },
      ],
    });
  });

  it('keeps invalid fields for validation and never strips unknown keys or moves source credits', () => {
    const spec = {
      ...chart,
      source: 'Ledger',
      extra: true,
      annotations: [
        null,
        { ...top, anchor: 'north' },
        { ...top, text: 42 },
        { ...top, offset: null },
        { ...top, offset: { dx: NaN } },
        { ...top, offset: { dy: '' } },
        { ...top, fontSize: '12' },
        { ...top, fontWeight: false },
        { type: 'text', x: 1, y: 2, anchor: 'top', offset: {} },
      ],
    };
    expect(migrateSpecV10(spec, { stripUnknown: true })).toStrictEqual({
      spec,
      valid: false,
      repairs: [],
      errors: validateSpec(spec).errors,
    });
  });

  it('uses spec validation for unrecognized options and keeps negative offsets eligible', () => {
    const pin = { ...top, offset: { dx: -14.8135 } };
    const spec = { ...chart, annotations: [pin] };
    const options = JSON.parse('{"kind":"unknown"}');
    expect(migrateSpecV10(spec, options)).toStrictEqual({
      spec: { ...chart, annotations: [{ ...pin, offset: { dx: expect.closeTo(-29.627, 6) } }] },
      repairs: [repair('/annotations/0', -14.8135, -29.627)],
      valid: true,
      errors: [],
    });
  });

  it('reports a circular layer at the original pointer', () => {
    const spec: { layer: unknown[] } = { layer: [] };
    spec.layer.push(spec);
    expect(migrateSpecV10(spec)).toStrictEqual({
      spec,
      valid: false,
      repairs: [],
      errors: validateSpec(spec).errors,
    });
  });

  it('defaults to spec validation and skips unsupported envelopes and non-chart families', () => {
    for (const spec of [
      null,
      '',
      { annotations: [top] },
      { type: 'graph', annotations: [top] },
      { version: 1, steps: [step], annotations: [{ ...top, id: 'peak' }] },
    ]) {
      expect(migrateSpecV10(spec)).toStrictEqual({
        spec,
        valid: false,
        repairs: [],
        errors: validateSpec(spec).errors,
      });
    }
  });
});
