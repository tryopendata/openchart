import { describe, expect, it } from 'vitest';
import { validateSpec } from '../validate';
import { validLineSpec } from './validate.test-support';

describe('UTC timeUnit and downsample validation', () => {
  const validateTransform = (transform: unknown) =>
    validateSpec({
      ...validLineSpec,
      transform: [{ filter: { field: 'value', gt: 0 } }, transform],
    });

  it.each([
    'quarter',
    'month',
    'week',
    'day',
    'dayofyear',
    'date',
    'hours',
    'minutes',
    'seconds',
    'milliseconds',
    'monthdate',
    'hoursminutes',
  ])('rejects start output for non-truncating %s', (timeUnit) => {
    expect(
      validateTransform({ timeUnit, field: 'date', as: 'period', output: 'start' }).errors,
    ).toEqual([
      {
        message:
          'Spec error: transform[1].output "start" needs a truncating timeUnit (year, yearquarter, yearmonth, yearweek or yearmonthdate)',
        path: '/transform/1/output',
        code: 'INVALID_VALUE',
        suggestion: 'Use a truncating timeUnit or set output to "value".',
      },
    ]);
  });

  it.each([
    'year',
    'yearquarter',
    'yearmonth',
    'yearweek',
    'yearmonthdate',
  ])('accepts start output for truncating %s', (timeUnit) => {
    expect(
      validateTransform({ timeUnit, field: 'date', as: 'date', utc: true, output: 'start' }).errors,
    ).toEqual([]);
  });

  it.each(['invalid', '', null, 2])('rejects output = %j', (output) => {
    expect(
      validateTransform({ timeUnit: 'year', field: 'date', as: 'period', output }).errors,
    ).toEqual([
      {
        message: 'Spec error: transform[1].output must be "value" or "start"',
        path: '/transform/1/output',
        code: 'INVALID_VALUE',
        suggestion: 'Set output to "value" or "start".',
      },
    ]);
  });

  it.each(['true', null, 1])('rejects utc = %j', (utc) => {
    expect(
      validateTransform({ timeUnit: 'year', field: 'date', as: 'period', utc }).errors,
    ).toEqual([
      {
        message: 'Spec error: transform[1].utc must be a boolean',
        path: '/transform/1/utc',
        code: 'INVALID_TYPE',
        suggestion: 'Set utc to true or false.',
      },
    ]);
  });

  it('accepts explicit defaults and value output for a non-truncating unit', () => {
    expect(
      validateTransform({
        timeUnit: 'month',
        field: 'date',
        as: 'month',
        utc: false,
        output: 'value',
      }).errors,
    ).toEqual([]);
  });

  it.each([
    ['points', 2, 'must be an integer of at least 3'],
    ['points', 3.5, 'must be an integer of at least 3'],
    ['points', '3', 'must be an integer of at least 3'],
    ['points', undefined, 'must be an integer of at least 3'],
    ['points', Infinity, 'must be an integer of at least 3'],
    ['x', '', 'must be a non-empty string'],
    ['x', '  ', 'must be a non-empty string'],
    ['x', null, 'must be a non-empty string'],
    ['x', 1, 'must be a non-empty string'],
    ['y', '', 'must be a non-empty string or a non-empty array of non-empty strings'],
    ['y', [], 'must be a non-empty string or a non-empty array of non-empty strings'],
    ['y', ['value', ''], 'must be a non-empty string or a non-empty array of non-empty strings'],
    ['y', ['value', 1], 'must be a non-empty string or a non-empty array of non-empty strings'],
    ['y', undefined, 'must be a non-empty string or a non-empty array of non-empty strings'],
    ['groupby', 'country', 'must be an array of strings'],
    ['groupby', [1], 'must be an array of strings'],
    ['groupby', null, 'must be an array of strings'],
  ])('rejects downsample.%s = %j at its exact path', (field, value, sentence) => {
    const suggestions: Record<string, string> = {
      points: 'Set points to an integer such as 100.',
      x: 'Set x to a non-empty field name such as "date".',
      y: 'Set y to a non-empty field name or a non-empty array of field names.',
      groupby: 'Set groupby to an array of field names such as ["series"].',
    };
    expect(
      validateTransform({ downsample: { points: 3, x: 'date', y: 'value', [field]: value } })
        .errors,
    ).toEqual([
      {
        message: `Spec error: transform[1].downsample.${field} ${sentence}`,
        path: `/transform/1/downsample/${field}`,
        code: 'INVALID_VALUE',
        suggestion: suggestions[field],
      },
    ]);
  });

  it.each([
    { points: 3, x: 'date', y: 'value' },
    { points: 3, x: 'date', y: ['value'], groupby: [] },
    { points: 5, x: 'date', y: ['value'], groupby: ['country'] },
  ])('accepts valid downsample %j without creating fields', (downsample) => {
    expect(validateTransform({ downsample }).errors).toEqual([]);
  });

  it('does not treat a downsample input field as a newly created encoding field', () => {
    expect(
      validateSpec({
        ...validLineSpec,
        transform: [{ downsample: { points: 3, x: 'date', y: 'value', groupby: ['missing'] } }],
        encoding: { ...validLineSpec.encoding, color: { field: 'missing', type: 'nominal' } },
      }).errors,
    ).toEqual([
      {
        code: 'DATA_FIELD_MISSING',
        path: '/transform/0/downsample/groupby/0',
        message: 'Transform 0 reads "missing" before it is available.',
        suggestion:
          'Use an input column (date, value, country) or create "missing" in an earlier transform.',
      },
      {
        message:
          'Spec error: encoding.color.field "missing" does not exist in data. Available columns: date, value, country',
        path: '/encoding/color/field',
        code: 'DATA_FIELD_MISSING',
        suggestion: 'Use one of the available data columns: date, value, country.',
      },
    ]);
  });
});
