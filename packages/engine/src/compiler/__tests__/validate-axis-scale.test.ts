import { describe, expect, it } from 'vitest';
import { validateSpec } from '../validate';

function validate(channel: Record<string, unknown>, axis = 'y') {
  return validateSpec({
    mark: 'point',
    data: [
      { x: '2023', y: 120 },
      { x: '2024', y: 640 },
    ],
    encoding: {
      x: { field: 'x', type: 'temporal', ...(axis === 'x' ? channel : {}) },
      y: { field: 'y', type: 'quantitative', ...(axis === 'y' ? channel : {}) },
    },
  });
}

describe('axis and scale option validation', () => {
  const cases: Array<[Record<string, unknown>, string, string, string]> = [];
  for (const end of ['domainMin', 'domainMax'])
    for (const value of [NaN, '0', Infinity])
      cases.push([
        { scale: { [end]: value } },
        'y',
        `/encoding/y/scale/${end}`,
        `encoding.y.scale.${end} must be a finite number.`,
      ]);
  for (const domainMax of [100, 50])
    cases.push([
      { scale: { domainMin: 100, domainMax } },
      'y',
      '/encoding/y/scale',
      'encoding.y.scale.domainMin must be less than domainMax.',
    ]);
  cases.push([
    { scale: { domain: [0, 10], domainMin: 0 } },
    'y',
    '/encoding/y/scale',
    'Use either encoding.y.scale.domain or domainMin/domainMax, not both.',
  ]);
  for (const type of ['temporal', 'nominal'])
    cases.push([
      { type, scale: { domainMin: 0 } },
      'x',
      '/encoding/x/scale',
      'encoding.x.scale.domainMin and domainMax apply to quantitative scales only. Use scale.domain for other scales.',
    ]);
  cases.push([
    { scale: { type: 'band', domainMin: 0 } },
    'y',
    '/encoding/y/scale',
    'encoding.y.scale.domainMin and domainMax apply to quantitative scales only. Use scale.domain for other scales.',
  ]);
  for (const tickStep of [0, -5, NaN, Infinity])
    cases.push([
      { axis: { tickStep } },
      'y',
      '/encoding/y/axis/tickStep',
      'encoding.y.axis.tickStep must be a positive number.',
    ]);
  cases.push([
    { axis: { tickStep: 3 } },
    'x',
    '/encoding/x/axis/tickStep',
    "encoding.x.axis.tickStep on a temporal axis takes { interval, step }, such as { interval: 'month', step: 3 }.",
  ]);
  cases.push([
    { axis: { tickStep: { interval: 'year' } } },
    'y',
    '/encoding/y/axis/tickStep',
    'encoding.y.axis.tickStep on a quantitative axis takes a number.',
  ]);
  cases.push([
    { type: 'nominal', axis: { tickStep: 3 } },
    'x',
    '/encoding/x/axis/tickStep',
    'encoding.x.axis.tickStep applies to quantitative and temporal axes only.',
  ]);
  for (const step of [0, -1, 0.5, NaN, Infinity, '3'])
    cases.push([
      { axis: { tickStep: { interval: 'month', step } } },
      'x',
      '/encoding/x/axis/tickStep/step',
      'encoding.x.axis.tickStep.step must be a positive whole number.',
    ]);
  cases.push([
    { axis: { tickStep: { interval: 'second' } } },
    'x',
    '/encoding/x/axis/tickStep/interval',
    'encoding.x.axis.tickStep.interval must be one of year, quarter, month, week, day, hour, minute.',
  ]);

  it.each(cases)('rejects %j on %s', (channel, axis, path, message) => {
    const result = validate(channel, axis);
    expect(result.valid).toBe(false);
    expect(result.errors.map(({ code, path, message }) => ({ code, path, message }))).toEqual([
      { code: 'INVALID_VALUE', path, message },
    ]);
    expect(result.errors[0].suggestion).toBeTruthy();
  });

  it.each([
    { scale: { domainMin: 0 } },
    { scale: { domainMax: 700 } },
    { scale: { domainMin: 0, domainMax: 700 }, axis: { tickStep: 100 } },
    { scale: { domain: [0, 700] }, axis: { values: [0, 100] } },
  ])('accepts quantitative options %j', (channel) => {
    expect(validate(channel).errors).toEqual([]);
  });
  it.each([
    'year',
    'quarter',
    'month',
    'week',
    'day',
    'hour',
    'minute',
  ])('accepts temporal interval %s', (interval) => {
    expect(validate({ axis: { tickStep: { interval, step: 3 } } }, 'x').errors).toEqual([]);
  });
});
