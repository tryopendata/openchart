/** Writes an existing chart in the compact format, or says which part has no place in it. */
import { jsonPointer, type VizInput } from '@opendata-ai/openchart-core';
import { isRecord } from '../compiler/authored/rule';
import type { ValidationError } from '../compiler/types';
import type { CompactChart } from './decode';
import { encodeFilter } from './filter';
import type { GenerationField, GenerationRequest, GenerationResult } from './types';
import { MEASURES, STACKS } from './vocabulary';

type Record_ = Record<string, unknown>;

const shown = (value: unknown) => JSON.stringify(value) ?? 'undefined';

/** Collects what the compact format cannot hold while a spec is read. */
class Reader {
  readonly errors: ValidationError[] = [];
  constructor(private readonly request: GenerationRequest) {}

  reject(path: string, message: string, suggestion: string): void {
    this.errors.push({ code: 'INVALID_VALUE', path, message, suggestion });
  }

  /** Read an object whose defined keys must all be in `known`. */
  object(value: unknown, known: string[], path: string): Record_ {
    if (!isRecord(value)) {
      this.reject(
        path,
        `Expected an object, found ${shown(value)}.`,
        `Use an object with ${known.join(', ')}.`,
      );
      return {};
    }
    for (const key of Object.keys(value)) {
      if (value[key] === undefined || known.includes(key)) continue;
      this.reject(
        path + jsonPointer(key),
        `The compact format cannot hold "${key}" here.`,
        `It holds ${known.join(', ')}. Remove "${key}", set it in the host after decoding, or use the full chart schema.`,
      );
    }
    return value;
  }

  /** The requested field a channel names, reporting an unknown one or a different type. */
  field(channel: Record_, path: string, type?: string): GenerationField | undefined {
    const field = this.request.fields.find(({ name }) => name === channel.field);
    if (!field) {
      const names = this.request.fields.map(({ name }) => name).join(', ');
      this.reject(
        `${path}/field`,
        `Field ${shown(channel.field)} is not in the generation request.`,
        `Use one of: ${names}.`,
      );
      return undefined;
    }
    this.type(channel, type ?? field.type, path);
    return field;
  }

  type(channel: Record_, expected: string, path: string): void {
    if (channel.type === expected) return;
    this.reject(
      `${path}/type`,
      `This channel has type ${shown(channel.type)}; the compact format reads it back as "${expected}".`,
      `Set type: "${expected}", or change the field's type in the request.`,
    );
  }
}

/** `off` lists the spellings that hide a guide. Any other setting has no compact form. */
function guide(reader: Reader, value: unknown, off: unknown[], path: string): string {
  if (value === undefined) return 'default';
  if (!off.includes(value))
    reader.reject(
      path,
      'The compact format can only show or hide this guide.',
      `Leave it out, or use ${shown(off[0])} to hide it.`,
    );
  return 'hidden';
}

function stackWord(reader: Reader, value: unknown, path: string): string {
  if (value === undefined) return 'unset';
  if (value === null || value === false) return 'null';
  if (value === true) return 'zero';
  // `unset` and `null` are words of the compact format, not values a spec can hold.
  if ((STACKS.slice(2) as readonly unknown[]).includes(value)) return value as string;
  reader.reject(
    path,
    `Unknown stack ${shown(value)}.`,
    `Use null or one of: ${STACKS.slice(2).join(', ')}.`,
  );
  return 'unset';
}

function encodePosition(reader: Reader, value: unknown, stacked: boolean, path: string): Record_ {
  const isCount = isRecord(value) && value.aggregate === 'count';
  const known = ['type', 'aggregate', 'axis', ...(isCount ? [] : ['field'])];
  const channel = reader.object(value, stacked ? [...known, 'stack'] : known, path);
  const axis = guide(reader, channel.axis, [false, null], `${path}/axis`);
  const measure = {
    axis,
    ...(stacked && { stack: stackWord(reader, channel.stack, `${path}/stack`) }),
  };
  if (isCount) {
    // A count is a number whether or not the channel says so.
    if (channel.type !== undefined) reader.type(channel, 'quantitative', path);
    return { role: 'count', ...measure };
  }
  if (channel.aggregate === 'distinct') {
    const field = reader.field(channel, path, 'quantitative');
    return { role: 'distinct', field: field?.name, ...measure };
  }
  const field = reader.field(channel, path);
  if (field && field.type !== 'quantitative') {
    if (channel.aggregate !== undefined)
      reader.reject(
        `${path}/aggregate`,
        `The compact format cannot take the ${shown(channel.aggregate)} of ${field.type} field "${field.name}".`,
        'Use count or distinct, or aggregate a quantitative field.',
      );
    if (channel.stack !== undefined)
      reader.reject(
        `${path}/stack`,
        'Only the measured axis takes stack in the compact format.',
        'Move stack to the quantitative channel.',
      );
    return { role: 'category', field: field.name, axis };
  }
  // `none` is a word of the compact format. In a spec it is an unknown aggregate, as null is.
  const { aggregate } = channel;
  if (aggregate !== undefined && !(MEASURES as readonly unknown[]).includes(aggregate))
    reader.reject(
      `${path}/aggregate`,
      `Unknown aggregate ${shown(aggregate)}.`,
      `Use one of: ${['count', 'distinct', ...MEASURES].join(', ')}.`,
    );
  return { role: 'value', field: field?.name, aggregate: aggregate ?? 'none', ...measure };
}

function encodeColor(reader: Reader, value: unknown): Record_ {
  if (value === undefined) return { split: 'none' };
  const path = '/encoding/color';
  const channel = reader.object(value, ['field', 'type', 'legend'], path);
  const legend = guide(reader, channel.legend, [null], `${path}/legend`);
  const field = reader.field(channel, path);
  if (field && field.type !== 'nominal' && field.type !== 'ordinal')
    reader.reject(
      `${path}/field`,
      `The compact format cannot color by ${field.type} field "${field.name}".`,
      'Color by a nominal or ordinal field.',
    );
  return { split: 'series', field: field?.name, legend };
}

function encodeTitle(reader: Reader, value: unknown): string {
  if (value === undefined) return '';
  const { title } = reader.object(value, ['title'], '/chrome');
  if (typeof title === 'string' && title !== '') return title;
  reader.reject(
    '/chrome/title',
    `The compact format cannot hold the title ${shown(title)}.`,
    'Use non-empty text, or leave chrome out for no title.',
  );
  return '';
}

/** Encode `spec` for `request`. Errors are located in `spec`; its `data` is ignored. */
export function encodeChart(
  spec: VizInput,
  request: GenerationRequest,
): GenerationResult<{ chart: CompactChart }> {
  const reader = new Reader(request);
  if (!isRecord(spec) || spec.mark === undefined) {
    const layered = isRecord(spec) && spec.layer !== undefined;
    reader.reject(
      layered ? '/layer' : '',
      `The compact format holds one chart with one mark${layered ? ', not a layer' : ''}.`,
      'Use the full chart schema for layers, tables, graphs and maps.',
    );
    return { ok: false, errors: reader.errors };
  }
  const known = ['mark', 'data', 'transform', 'encoding', 'chrome'];
  const root = reader.object(spec, known, '');
  const authored = isRecord(root.mark)
    ? reader.object(root.mark, ['type'], '/mark').type
    : root.mark;
  if (!(request.marks as unknown[]).includes(authored))
    reader.reject(
      isRecord(root.mark) ? '/mark/type' : '/mark',
      `Mark ${shown(authored)} is not in the generation request.`,
      `Use one of: ${request.marks.join(', ')}.`,
    );
  const encoding = reader.object(root.encoding, ['x', 'y', 'color'], '/encoding');
  const stacked = authored === 'bar';
  const { transform = [] } = root;
  if (!Array.isArray(transform))
    reader.reject(
      '/transform',
      'transform must be a list.',
      'Use a list of filter steps, or leave it out.',
    );
  const chart = {
    mark: authored,
    title: encodeTitle(reader, root.chrome),
    x: encodePosition(reader, encoding.x, stacked, '/encoding/x'),
    y: encodePosition(reader, encoding.y, stacked, '/encoding/y'),
    color: encodeColor(reader, encoding.color),
    filter: Array.isArray(transform) ? encodeFilter(transform, request, reader.errors) : [],
  };
  if (reader.errors.length > 0) return { ok: false, errors: reader.errors };
  return { ok: true, value: { chart: chart as CompactChart } };
}
