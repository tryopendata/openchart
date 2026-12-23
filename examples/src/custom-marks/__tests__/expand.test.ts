/** Which host draws a custom mark, and what the author reads when it cannot. */
import type { ChartInput } from '@opendata-ai/openchart-core';
import { compileChart, validateSpec } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import type { ExpandMark } from '../expand';
import { expandCustomMark } from '../expand';
import { layoutOf, marks, waits } from './custom-marks.test-support';

const bar = {
  mark: 'bar',
  data: [{ team: 'Blue', wins: 4 }],
  encoding: { x: { field: 'wins', type: 'quantitative' }, y: { field: 'team', type: 'nominal' } },
} as const;

describe('hosts without the custom mark', () => {
  it('plain OpenChart rejects the document at its mark', () => {
    const { valid, spec, errors } = validateSpec(waits);
    expect({ valid, spec }).toEqual({ valid: false, spec: null });
    expect(errors).toEqual([
      {
        path: '/mark',
        code: 'INVALID_VALUE',
        message: expect.stringContaining('"newsroom/boxplot" is not a valid mark type'),
        suggestion: expect.stringContaining('Change mark to one of: bar, line, area'),
      },
    ]);
  });

  it.each([
    [{}, 'no custom marks'],
    [{ 'newsroom/ridgeline': marks['newsroom/boxplot'] }, 'newsroom/ridgeline'],
  ])('an expanding host names the missing mark and lists its own (%#)', (host, drawn) => {
    expect(expandCustomMark(waits, host).errors).toEqual([
      {
        path: '/mark/type',
        code: 'INVALID_VALUE',
        message: 'This host does not draw the custom mark "newsroom/boxplot".',
        suggestion: `Add an expander for "newsroom/boxplot" to the host. It draws: ${drawn}.`,
      },
    ]);
  });

  it.each([
    [{ type: 'newsroom/boxplot', version: 2 }, '/mark/version', 'INVALID_VALUE', '2'],
    [{ type: 'newsroom/boxplot', version: '1' }, '/mark/version', 'INVALID_VALUE', '"1"'],
    [{ type: 'newsroom/boxplot' }, '/mark/version', 'MISSING_FIELD', '(not set)'],
    ['newsroom/boxplot', '/mark', 'MISSING_FIELD', '(not set)'],
  ])('never guesses a version for %j', (mark, path, code, shown) => {
    expect(expandCustomMark({ ...waits, mark }, marks)).toEqual({
      valid: false,
      spec: null,
      errors: [
        {
          path,
          code,
          message: `This host cannot draw "newsroom/boxplot" version ${shown}.`,
          suggestion:
            'Set mark to {"type": "newsroom/boxplot", "version": <n>}. This host draws version 1.',
        },
      ],
    });
  });

  it('does not mistake an inherited object property for an expander', () => {
    const mark = { type: 'newsroom/boxplot', version: 'constructor' };
    expect(expandCustomMark({ ...waits, mark }, marks).errors[0].path).toBe('/mark/version');
  });
});

describe('two hosts at once', () => {
  it('keeps each host on its own marks and leaves built-ins alone', async () => {
    const strip: ExpandMark = ({ mark: _mark, ...rest }) => ({ ...rest, mark: 'point' }) as never;
    const other = { 'newsroom/boxplot': { 1: strip } };
    const before = compileChart(bar, { width: 400, height: 200 });
    const request = async (host: typeof marks) => {
      await Promise.resolve();
      const { spec } = expandCustomMark(waits, host);
      await Promise.resolve();
      return compileChart(spec as ChartInput, { width: 640, height: 360 }).marks.map((m) => m.type);
    };
    const [boxes, dots] = await Promise.all([request(marks), request(other)]);
    expect(new Set(boxes)).toEqual(new Set(['rule', 'tick', 'rect', 'point']));
    expect(dots).toEqual(Array(10).fill('point'));
    expect(compileChart(bar, { width: 400, height: 200 })).toEqual(before);
  });
});

describe('documents without a custom mark', () => {
  it.each([
    ['a built-in chart', bar],
    ['an unknown built-in mark', { ...bar, mark: 'boxplot' }],
    ['null', null],
    ['a string', 'newsroom/boxplot'],
  ])('gives %s the ordinary validation result', (_name, input) => {
    expect(expandCustomMark(input, marks)).toEqual(validateSpec(input));
  });
});

it('blames the expander, not the author, for an invalid layer', () => {
  const broken: ExpandMark = ({ data }) =>
    ({ data, layer: [{ mark: 'point', encoding: {} }] }) as never;
  expect(() => expandCustomMark(waits, { 'newsroom/boxplot': { 1: broken } })).toThrow(
    /^The "newsroom\/boxplot" expander built an invalid layer at \/layer\/0\//,
  );
});

it('saves the authored document, not its expansion', () => {
  const saved = JSON.stringify(waits);
  const layout = layoutOf(waits);
  expect(JSON.stringify(waits)).toBe(saved);
  expect(layoutOf(JSON.parse(saved))).toEqual(layout);
});
