import { describe, expect, it } from 'vitest';
import { validateSpec } from '../validate';
import { validLineData, validLineSpec } from './validate.test-support';

// ---------------------------------------------------------------------------
describe('animation ease validation', () => {
  it.each(['smooth', 'snappy', 'gentle'])('accepts ease %s', (ease) => {
    const result = validateSpec({ ...validLineSpec, animation: { enter: { ease } } });
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
  });

  it.each(['enter', 'update', 'exit'])('rejects an unknown ease on %s', (phase) => {
    const result = validateSpec({ ...validLineSpec, animation: { [phase]: { ease: 'bouncy' } } });
    expect(result.valid).toBe(false);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({
      code: 'INVALID_VALUE',
      path: `/animation/${phase}/ease`,
    });
  });
});

describe('graph animation validation', () => {
  const graphWith = (animation: unknown) => ({
    type: 'graph',
    nodes: [{ id: 'a' }, { id: 'b' }],
    edges: [{ source: 'a', target: 'b' }],
    animation,
  });
  const errorsAt = (animation: unknown, path: string) =>
    validateSpec(graphWith(animation)).errors.filter((e) => e.path === path);

  it('accepts booleans and full phase configs', () => {
    for (const animation of [
      undefined,
      true,
      false,
      {
        enter: { duration: 400, ease: 'snappy', stagger: false, trigger: 'mount' },
        update: { spring: { stiffness: 170, damping: 26 } },
        exit: false,
        camera: { duration: 'auto', ease: 'gentle' },
        hover: { duration: 100 },
      },
    ]) {
      expect(validateSpec(graphWith(animation)).errors).toEqual([]);
    }
  });

  it.each(
    [{}, { delay: 40 }, 'yes', null, [], 0].map((value) => [value] as const),
  )('diagnoses a non-boolean graph stagger %j', (stagger) => {
    expect(validateSpec(graphWith({ enter: { stagger } })).errors).toEqual([
      {
        code: 'INVALID_TYPE',
        path: '/animation/enter/stagger',
        message: 'Graph animation.enter.stagger must be true or false.',
        suggestion:
          'Graphs reveal nodes in layout order. Use stagger: true or false, or run migrateSpecV9.',
      },
    ]);
  });

  it('rejects an unknown trigger on enter', () => {
    expect(errorsAt({ enter: { trigger: 'scroll' } }, '/animation/enter/trigger')).toHaveLength(1);
  });

  it.each([
    'enter',
    'update',
    'exit',
    'camera',
    'hover',
  ])('rejects a bad ease and negative duration on %s', (phase) => {
    expect(errorsAt({ [phase]: { ease: 'bouncy' } }, `/animation/${phase}/ease`)).toHaveLength(1);
    expect(errorsAt({ [phase]: { duration: -1 } }, `/animation/${phase}/duration`)).toHaveLength(1);
  });

  it('rejects spring combined with duration, as for charts', () => {
    expect(
      errorsAt({ update: { spring: { stiffness: 100 }, duration: 300 } }, '/animation/update'),
    ).toHaveLength(1);
  });

  it('rejects a preset string on a graph', () => {
    expect(errorsAt('fluid', '/animation')).toHaveLength(1);
  });
});

// animation.enter.trigger
// ---------------------------------------------------------------------------

describe('animation.enter.trigger validation', () => {
  const specWith = (enter: unknown) => ({
    mark: 'line',
    data: validLineData,
    animation: { enter },
    encoding: {
      x: { field: 'date', type: 'temporal' },
      y: { field: 'value', type: 'quantitative' },
    },
  });
  const triggerErrors = (spec: unknown) =>
    validateSpec(spec).errors.filter((e) => e.path === '/animation/enter/trigger');

  it.each([['visible'], ['mount']])('accepts trigger %p', (value) => {
    expect(validateSpec(specWith({ trigger: value })).valid).toBe(true);
  });

  it.each([['scroll'], [true], [null], [1]])('rejects trigger %p', (value) => {
    const errors = triggerErrors(specWith({ trigger: value }));
    expect(errors).toHaveLength(1);
    expect(errors[0].code).toBe('INVALID_VALUE');
    expect(errors[0].message).toContain("'visible' or 'mount'");
    expect(errors[0].suggestion).toContain("trigger: 'mount'");
  });
});

// ---------------------------------------------------------------------------
// animation.update.maxMarks
// ---------------------------------------------------------------------------

describe('animation.update.maxMarks validation', () => {
  const specWith = (update: unknown) => ({
    mark: 'line',
    data: validLineData,
    animation: { update },
    encoding: {
      x: { field: 'date', type: 'temporal' },
      y: { field: 'value', type: 'quantitative' },
    },
  });

  const maxMarksErrors = (spec: unknown) =>
    validateSpec(spec).errors.filter((e) => e.path === '/animation/update/maxMarks');

  it('accepts a positive maxMarks', () => {
    const result = validateSpec(specWith({ maxMarks: 5000 }));
    expect(result.valid).toBe(true);
  });

  it.each([[0], [-1], [Number.NaN], ['5000'], [null]])('rejects maxMarks %p', (value) => {
    const errors = maxMarksErrors(specWith({ maxMarks: value }));
    expect(errors).toHaveLength(1);
    expect(errors[0].code).toBe('INVALID_VALUE');
    expect(errors[0].suggestion).toContain('animation: { update: { maxMarks:');
  });

  it.each([[0.5], [0.99]])('rejects a fractional maxMarks below 1 (%p)', (value) => {
    // The resolver floors the cap, so 0.5 would become 0, and `0 ?? DEFAULT`
    // keeps 0 -- disabling every update transition instead of raising the cap.
    const errors = maxMarksErrors(specWith({ maxMarks: value }));
    expect(errors).toHaveLength(1);
    expect(errors[0].code).toBe('INVALID_VALUE');
  });

  it('accepts maxMarks of exactly 1', () => {
    expect(maxMarksErrors(specWith({ maxMarks: 1 }))).toHaveLength(0);
  });

  it('rejects maxMarks on a graph spec as an unknown field, not as a bad count', () => {
    // Graph carries GraphAnimationSpec, which has no maxMarks. A "must be >= 1" error would
    // imply the field is otherwise legal on a graph.
    const graph = {
      type: 'graph',
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ source: 'a', target: 'b' }],
      animation: { update: { maxMarks: -5 } },
    };
    expect(validateSpec(graph).errors).toEqual([
      {
        code: 'INVALID_VALUE',
        path: '/animation/update/maxMarks',
        message: 'Unknown field "maxMarks" at /animation/update',
        suggestion: 'Remove it. Allowed fields: duration, ease or spring.',
      },
    ]);
  });

  it('ignores an absent maxMarks', () => {
    expect(maxMarksErrors(specWith({ duration: 800 }))).toHaveLength(0);
  });

  it('ignores shorthand animation forms', () => {
    expect(maxMarksErrors({ ...specWith(true), animation: true })).toHaveLength(0);
    expect(maxMarksErrors(specWith(true))).toHaveLength(0);
    expect(maxMarksErrors(specWith(false))).toHaveLength(0);
  });
});
