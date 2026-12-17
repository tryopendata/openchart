import type { ChartSpec, LayerSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileChart, compileLayer, validateSpec } from '../../index';
import { compile } from '../index';

const data = [
  { category: 'A', value: 5, other: 8 },
  { category: 'B', value: 7, other: 12 },
];
const x = { field: 'category', type: 'nominal' };
const y = { field: 'value', type: 'quantitative' };
const bar = { mark: 'bar', data, encoding: { x, y } };

function rejects(spec: unknown, path: string, code: string) {
  const snapshot = structuredClone(spec);
  const { errors, valid } = validateSpec(spec);
  expect(valid).toBe(false);
  expect(errors.map((e) => [e.path, e.code])).toEqual([[path, code]]);
  const failure = expect.objectContaining({ code: 'INVALID_SPEC', errors });
  expect(() => compile(spec as ChartSpec)).toThrow(failure);
  for (const width of [300, 1100]) {
    const size = { width, height: 400 };
    expect(() => compileChart(spec as ChartSpec, size)).toThrow(failure);
    if ('layer' in (spec as LayerSpec))
      expect(() => compileLayer(spec as LayerSpec, size)).toThrow(failure);
  }
  expect(spec).toEqual(snapshot);
}

it.each([
  { channel: 'color', base: x, range: [null], index: 0 },
  { channel: 'color', base: x, range: [1, 2], index: 0, single: false },
  { channel: 'color', base: x, range: ['red', {}], index: 1 },
  { channel: 'color', base: y, range: [0, 'red'], index: 0 },
  { channel: 'size', base: y, range: [1, []], index: 1 },
  { channel: 'x', base: x, range: [0, Infinity], index: 1 },
])('rejects a malformed $channel range $range at its source', ({
  channel,
  base,
  range,
  index,
  single,
}) => {
  const scale = { range };
  const encoding = { ...bar.encoding, [channel]: { ...base, scale } };
  const input = { ...bar, encoding };
  const suffix = `/encoding/${channel}/scale/range/`;
  if (single === false) {
    expect(validateSpec(input).errors.map((e) => e.path)).toEqual([`${suffix}0`, `${suffix}1`]);
    return;
  }
  rejects(input, suffix + index, 'INVALID_TYPE');
  rejects({ data, encoding, layer: [{ mark: 'bar' }] }, suffix + index, 'INVALID_TYPE');
  rejects(
    { data, layer: [{ mark: 'bar', encoding }] },
    `/layer/0${suffix}${index}`,
    'INVALID_TYPE',
  );
  const patch = { [channel]: { scale } };
  rejects(
    {
      ...input,
      encoding: { ...bar.encoding, [channel]: base },
      overrides: { compact: { encoding: patch } },
    },
    `/overrides/compact${suffix}${index}`,
    'INVALID_TYPE',
  );
});

it.each([
  { channel: 'x', patch: { field: 'zz' }, key: 'field', code: 'DATA_FIELD_MISSING' },
  { channel: 'y', patch: { type: 'nominal' }, key: 'type', code: 'ENCODING_MISMATCH' },
  { channel: 'y', patch: { field: 'category' }, key: 'field', code: 'ENCODING_MISMATCH' },
])('checks a phone-only $channel $key before rendering any width', ({
  channel,
  patch,
  key,
  code,
}) => {
  const overrides = { compact: { encoding: { [channel]: patch } } };
  const path = `/overrides/compact/encoding/${channel}/${key}`;
  rejects({ ...bar, overrides }, path, code);
  rejects(
    { data, encoding: bar.encoding, layer: [{ mark: 'bar', overrides }] },
    `/layer/0${path}`,
    code,
  );
});

it('uses the complete patch and accepts swapped axes and valid color and size ranges', () => {
  const input = {
    ...bar,
    encoding: {
      x,
      y,
      color: { ...x, scale: { range: ['red', 'blue'] } },
      size: { ...y, scale: { range: [1, 10] } },
    },
    overrides: { compact: { encoding: { x: { ...y, field: 'other' }, y: x } } },
  } as ChartSpec;
  expect(validateSpec(input).errors).toEqual([]);
  const actual = compileChart(input, { width: 300, height: 400 });
  const control = compileChart(
    {
      ...input,
      overrides: undefined,
      encoding: { ...input.encoding, x: { ...y, field: 'other' }, y: x },
    } as ChartSpec,
    { width: 300, height: 400 },
  );
  expect(actual.marks).toEqual(control.marks);
  expect(actual.marks).not.toEqual([]);
});

it('attributes an inherited field mistake only to the base channel', () => {
  const input = {
    ...bar,
    encoding: { x: { ...x, field: 'typo' }, y },
    overrides: { compact: { encoding: { x: { type: 'ordinal' } } } },
  };
  rejects(input, '/encoding/x/field', 'DATA_FIELD_MISSING');
});
