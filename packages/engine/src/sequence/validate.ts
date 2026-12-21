/** Validate a portable v1 companion without resolving chart fields or annotation references. */
import {
  type SequenceResult,
  type SequenceSpec,
  sequenceSchedule,
} from '@opendata-ai/openchart-core';
import type { ValidationError } from '../compiler/types';
import { isSpecObject } from '../compiler/validation/collect';
import { validateColorValues } from '../compiler/validation/color-values';
import { success } from './diagnostics';
import { sequenceGrammarFailure } from './grammar';
import {
  type Check,
  choice,
  domain,
  filter,
  finite,
  invalid,
  isoDate,
  list,
  nonblank,
  point,
  scalar,
  shape,
} from './predicates';

const number: Check = (v, p) => (finite(v) ? undefined : invalid(p, 'Use a finite number.'));
const text: Check = (v, p) => (nonblank(v) ? undefined : invalid(p, 'Use a nonblank string.'));
const flag: Check = (v, p) =>
  typeof v === 'boolean' ? undefined : invalid(p, 'Use true or false.');
const positive: Check = (v, p) =>
  finite(v) && v > 0 ? undefined : invalid(p, 'Use a positive finite number.');
const width: Check = (v, p) =>
  finite(v) && v >= 0 ? undefined : invalid(p, 'Use a nonnegative finite number.');

const paint: Check = (input, path) => {
  if (!nonblank(input)) return invalid(path, 'Supply a color string.');
  const errors: ValidationError[] = [];
  validateColorValues({ annotations: [{ fill: input }] }, errors);
  if (errors.length)
    return invalid(path, errors[0].suggestion ?? 'Use a color without external resources.');
};

function timeAnchor(input: unknown): number {
  if (typeof input === 'string' && /^\d{4}(-\d{2})?$/.test(input)) return Date.parse(input);
  if (isoDate(input)) return Date.parse(input);
  if (!finite(input)) return NaN;
  // As in annotations/position, numbers below 10,000 represent years.
  return Math.abs(input) >= 10000 ? new Date(input).getTime() : Date.parse(String(input));
}

const x: Check = (v, p) =>
  Number.isFinite(timeAnchor(v))
    ? undefined
    : invalid(p, 'Use an ISO date, year or epoch milliseconds.');
const y: Check = (v, p) =>
  finite(v) || (nonblank(v) && Number.isFinite(Number(v)))
    ? undefined
    : invalid(p, 'Use a finite numeric coordinate.');
const offset: Check = (v, p) => shape({ dx: number, dy: number })(v, p);

const connector: Check = (input, path) => {
  if (typeof input === 'boolean') return;
  const type = choice('straight', 'curve', 'drop-line');
  if (typeof input === 'string') return type(input, path);
  return shape(
    {
      type,
      arrow: flag,
      bend: scalar((v) => finite(v) && Math.abs(v) <= 1, 'a bend between -1 and 1'),
    },
    ['type'],
  )(input, path);
};

function textFields() {
  return {
    text,
    subtitle: scalar((v) => typeof v === 'string', 'a string'),
    subtitleFontSize: positive,
    priority: number,
    maxWidth: (v, p) => (v === null ? undefined : positive(v, p)),
    anchor: choice('top', 'bottom', 'left', 'right', 'auto'),
    offset,
    connector,
    connectorOffset: shape({ from: offset, to: offset }),
    dot: (v, p) =>
      typeof v === 'boolean'
        ? undefined
        : shape({ radius: width, fill: paint, stroke: paint, strokeWidth: width })(v, p),
    background: (v, p) => (v === true ? undefined : paint(v, p)),
    halo: flag,
  } satisfies Record<string, Check>;
}

function annotationFields() {
  return {
    id: text,
    type: choice('text', 'range', 'refline'),
    fill: paint,
    stroke: paint,
    opacity: scalar((v) => finite(v) && v >= 0 && v <= 1, 'an opacity from 0 to 1'),
    zIndex: number,
    responsive: choice(true, false, 'hide'),
    fontSize: positive,
    fontWeight: positive,
  };
}

function band(input: Record<string, unknown>, path: string, fields: Record<string, Check>) {
  const error = shape(
    {
      ...fields,
      x1: x,
      x2: x,
      y1: y,
      y2: y,
      extendToEdges: flag,
      fillPattern: choice('none', 'hatch'),
    },
    ['id'],
  )(input, path);
  if (error) return error;
  if (
    input.x1 === undefined &&
    input.x2 === undefined &&
    input.y1 === undefined &&
    input.y2 === undefined
  )
    return invalid(path, 'Supply an x1/x2 or y1/y2 pair.');
  for (const axis of ['x', 'y']) {
    const start = input[`${axis}1`],
      end = input[`${axis}2`];
    if (start === undefined && end === undefined) continue;
    if (start === undefined || end === undefined)
      return invalid(
        `${path}.${axis}${start === undefined ? 1 : 2}`,
        'Provide both bounds on this axis.',
      );
    const project = axis === 'x' ? timeAnchor : Number;
    if (project(start) >= project(end))
      return invalid(`${path}.${axis}2`, 'End the range after its start.');
  }
}

const annotation: Check = (input, path) => {
  if (!isSpecObject(input)) return invalid(path, 'Provide an annotation object.');
  const fields = annotationFields();
  const typeError = fields.type(input.type, `${path}.type`);
  if (typeError) return typeError;
  if (input.type === 'text') {
    const options = { ...fields, ...textFields() };
    return Object.hasOwn(input, 'point')
      ? shape({ ...options, point }, ['id', 'text'])(input, path)
      : shape({ ...options, x, y }, ['id', 'text', 'x', 'y'])(input, path);
  }
  const labeled = {
    ...fields,
    label: scalar((v) => typeof v === 'string', 'a string'),
    labelOffset: offset,
    labelAnchor: choice('auto', 'top', 'bottom', 'left', 'right'),
  };
  if (input.type === 'range') return band(input, path, labeled);
  const error = shape(
    {
      ...labeled,
      x,
      y,
      style: choice('solid', 'dashed', 'dotted'),
      strokeWidth: width,
      strokeDash: list(width),
      labelPlacement: choice('auto', 'start', 'end', 'outside'),
    },
    ['id'],
  )(input, path);
  if (error) return error;
  if ((input.x === undefined) === (input.y === undefined))
    return invalid(
      input.x === undefined ? path : `${path}.y`,
      'Set exactly one reference coordinate, x or y.',
    );
};

const transform: Check = (input, path) => {
  if (!Array.isArray(input) || input.length !== 1)
    return invalid(path, 'Supply one series filter or omit transform.');
  return shape({ filter }, ['filter'])(input[0], `${path}[0]`);
};

const view: Check = (input, path) =>
  shape({
    transform,
    encoding: shape({
      x: shape({ scale: shape({ domain: domain('x') }, ['domain']) }, ['scale']),
      y: shape({ scale: shape({ domain: domain('y'), zero: flag, nice: flag }, ['domain']) }, [
        'scale',
      ]),
    }),
    annotations: list(shape({ ref: text, visible: flag }, ['ref']), 'ref'),
  })(input, path);

function destination(check: Check): Check {
  return (input, path) => {
    const error = check(input, path);
    if (!error) return;
    const id = path === 'intro' ? 'intro' : isSpecObject(input) ? input.id : undefined;
    if (nonblank(id)) error.diagnostics[0].stepId = id;
    return error;
  };
}

/**
 * Check structural errors in authored order, then timing, then the published grammar as a
 * backstop for anything the targeted checks miss. Return the original values on success.
 */
export function validateSequence(input: unknown): SequenceResult<SequenceSpec> {
  const intro = destination(
    shape({ style: text, durationMs: number, spec: view }, ['style', 'durationMs']),
  );
  const step = destination(
    shape({ id: text, name: text, atMs: number, durationMs: number, ease: text, spec: view }, [
      'id',
      'atMs',
      'durationMs',
      'spec',
    ]),
  );
  const error = shape(
    {
      version: choice(1),
      start: text,
      intro,
      annotations: list(annotation, 'id'),
      steps: list(step),
    },
    ['version', 'steps'],
  )(input, '');
  if (error) return error;
  const spec = input as SequenceSpec;
  const schedule = sequenceSchedule(spec);
  if (!schedule.ok) return schedule;
  return sequenceGrammarFailure(input as Record<string, unknown>) ?? success(spec);
}
