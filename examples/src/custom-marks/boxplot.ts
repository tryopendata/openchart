/** Box plot: quartile box, median, whiskers and outliers from one row per observation. */

import {
  buildD3Formatter,
  type DataRow,
  type EncodingChannel,
  formatNumber,
  type LayerInput,
} from '@opendata-ai/openchart-core';
import { type ValidationError, validateSpec } from '@opendata-ai/openchart-engine';
import type { AuthoredDocument, ExpandMark } from './expand';

type Channels = Record<'x' | 'y' | 'color', EncodingChannel>;

/** Version 1: horizontal boxes with whiskers at the last value within 1.5 IQR. */
export const expandBoxplot: ExpandMark = (document) => {
  const { mark: _mark, data, encoding, ...figure } = document;
  const errors = checkDocument(document);
  if (errors.length) return errors;

  const { x, y, color } = encoding as Channels;
  const rows = Array.isArray(data) ? data : data.values;
  const groups = new Map<string, DataRow[]>();
  for (const row of rows) {
    if (measured(row[x.field]) === undefined || row[y.field] == null) continue;
    const name = String(row[y.field]);
    const group = groups.get(name);
    if (group) group.push(row);
    else groups.set(name, [row]);
  }
  if (!groups.size) {
    return [
      {
        path: '/encoding/x/field',
        code: 'EMPTY_DATA',
        message: `No row has both a number in "${x.field}" and a value in "${y.field}".`,
        suggestion: 'Provide at least one measured row.',
      },
    ];
  }
  const mixed =
    color && [...groups].find(([, g]) => new Set(g.map((r) => r[color.field])).size > 1);
  if (mixed) {
    return [
      {
        path: '/encoding/color/field',
        code: 'ENCODING_MISMATCH',
        message: `"${mixed[0]}" has more than one value of "${color.field}", so its box has no single color.`,
        suggestion: `Color by "${y.field}" or by a field that is constant within it.`,
      },
    ];
  }

  const pattern = typeof x.axis === 'object' ? x.axis?.format : undefined;
  const format = (pattern && buildD3Formatter(pattern)) || formatNumber;
  const boxes: DataRow[] = [];
  const outliers: DataRow[] = [];
  for (const [name, group] of groups) {
    const box = summarize(group.map((row) => measured(row[x.field]) as number));
    boxes.push({
      ...box,
      [y.field]: group[0][y.field],
      ...(color && { [color.field]: group[0][color.field] }),
      boxText: `${name}: median ${format(box.boxMedian)}, middle half ${format(box.boxQ1)} to ${format(box.boxQ3)}, whiskers ${format(box.boxLow)} to ${format(box.boxHigh)}, ${group.length} values`,
    });
    for (const row of group) {
      const value = measured(row[x.field]) as number;
      if (value < box.boxLow || value > box.boxHigh) outliers.push(row);
    }
  }

  // Each layer repeats the authored x so its axis, scale and title still apply.
  const title = x.title ?? x.field;
  const axis = x.axis === false || x.axis === null ? x.axis : { title, ...x.axis };
  const at = (field: string, label: string) => ({ ...x, field, title: label, axis });
  const end = (field: string, label: string) =>
    ({ field, title: label, type: 'quantitative' }) as const;
  const stat = (field: string, label: string) => ({
    ...end(field, label),
    ...(pattern && { format: pattern }),
  });
  // The box and its median describe one summary, so they share a tooltip and label.
  const summary = {
    description: { field: 'boxText', type: 'nominal' },
    tooltip: [
      stat('boxHigh', 'Upper whisker'),
      stat('boxQ3', 'Upper quartile'),
      stat('boxMedian', 'Median'),
      stat('boxQ1', 'Lower quartile'),
      stat('boxLow', 'Lower whisker'),
      end('boxCount', 'Values'),
    ],
  };
  const layers = [
    {
      mark: { type: 'errorbar', ticks: true, strokeWidth: 1.5, opacity: 1 },
      encoding: { x: at('boxLow', 'Lower whisker'), x2: end('boxHigh', 'Upper whisker') },
    },
    {
      mark: { type: 'range', style: 'bar' },
      encoding: {
        x: at('boxQ1', 'Lower quartile'),
        x2: end('boxQ3', 'Upper quartile'),
        ...summary,
      },
    },
    {
      // A ring in the box color, so hiding a legend entry hides it too.
      mark: { type: 'point', size: 4, fillOpacity: 1, stroke: '#ffffff', strokeWidth: 2 },
      encoding: {
        x: at('boxMedian', 'Median'),
        key: { field: y.field, type: y.type },
        ...summary,
      },
    },
    ...(outliers.length
      ? [{ mark: { type: 'point', size: 3 }, data: outliers, encoding: { x: at(x.field, title) } }]
      : []),
  ];
  // OpenChart would describe the layers one by one, so name the figure unless the author did.
  const description = `Box plot of ${title} by ${y.title ?? y.field}, ${boxes.length} boxes.`;
  return {
    ...figure,
    a11y: { description, ...(figure.a11y as object) },
    data: boxes,
    encoding: { y, ...(color && { color }) },
    layer: layers,
  } as LayerInput;
};

/** Check the authored channels as a strip plot, which takes the same x, y and color. */
function checkDocument({ mark, encoding, ...rest }: AuthoredDocument): ValidationError[] {
  const errors: ValidationError[] = [];
  const reject = (path: string, message: string, suggestion: string) =>
    errors.push({ path, code: 'INVALID_VALUE', message, suggestion });

  for (const key of Object.keys(mark)) {
    if (key !== 'type' && key !== 'version')
      reject(`/mark/${key}`, `A box plot has no "${key}" option.`, `Remove "${key}" from mark.`);
  }
  if (rest.transform)
    reject(
      '/transform',
      'A box plot reads its rows before OpenChart runs transforms.',
      'Transform the rows in the host and pass the result as data.',
    );
  const channels = (encoding ?? {}) as Channels;
  for (const channel of Object.keys(channels)) {
    if (!['x', 'y', 'color'].includes(channel))
      reject(
        `/encoding/${channel}`,
        `A box plot has no "${channel}" channel.`,
        'Use x for the measure, y for the category and color for groups of categories.',
      );
  }
  const allowed = { x: ['quantitative'], y: ['nominal', 'ordinal'], color: ['nominal', 'ordinal'] };
  for (const [name, types] of Object.entries(allowed)) {
    const channel = channels[name as keyof Channels];
    if (!channel && name === 'color') continue;
    if (!types.includes(channel?.type))
      reject(
        channel ? `/encoding/${name}/type` : `/encoding/${name}`,
        `A box plot needs a ${types.join(' or ')} field on ${name}.`,
        `Set encoding.${name} to { "field": "...", "type": "${types[0]}" }.`,
      );
    for (const option of ['aggregate', 'bin', 'timeUnit'] as const) {
      if (channel?.[option])
        reject(
          `/encoding/${name}/${option}`,
          `A box plot summarizes raw rows, so ${name} cannot set "${option}".`,
          `Remove "${option}" and pass one row per observation.`,
        );
    }
  }
  if (typeof channels.y?.sort === 'object' && channels.y.sort && !Array.isArray(channels.y.sort))
    reject(
      '/encoding/y/sort',
      'A box plot cannot sort by a field, because its rows are summarized first.',
      'List the categories in order, such as ["A", "B"].',
    );
  if (errors.length) return errors;
  return validateSpec({ ...rest, mark: 'point', encoding }).errors;
}

/** Read a number the way OpenChart does: missing and nonnumeric values are not zero. */
function measured(value: unknown): number | undefined {
  if (typeof value === 'string' ? !value.trim() : typeof value !== 'number') return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

/** Linear-interpolated quartiles, matching OpenChart's q1, median and q3 aggregates. */
function summarize(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const quantile = (p: number) => {
    const position = (sorted.length - 1) * p;
    const below = Math.floor(position);
    const next = sorted[Math.min(below + 1, sorted.length - 1)];
    return sorted[below] + (next - sorted[below]) * (position - below);
  };
  const [boxQ1, boxMedian, boxQ3] = [quantile(0.25), quantile(0.5), quantile(0.75)];
  const reach = 1.5 * (boxQ3 - boxQ1);
  const within = sorted.filter((v) => v >= boxQ1 - reach && v <= boxQ3 + reach);
  return {
    boxLow: within[0],
    boxQ1,
    boxMedian,
    boxQ3,
    boxHigh: within[within.length - 1],
    boxCount: sorted.length,
  };
}
