import { encodePointerToken } from '@opendata-ai/openchart-core';
import { SOURCE_MARK_TYPE, type SourceMarkSpec } from '../compile/source-mark';
import type { ValidationError } from './types';
import { VALID_FIELD_TYPES } from './validation/helpers';

type Node = Record<string, unknown>;
const node = (value: unknown): Node | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Node)
    : undefined;

/** Density sugar compiles to an area and can use the same stack ordering. */
export function isAreaOrderMark(mark: unknown): boolean {
  return mark === 'area' || mark === 'density';
}

/** Fields retained by the distribution transforms as their grouping keys. */
export function distributionGroupFields(encoding: Node): string[] {
  const fields = new Set<string>();
  for (const channel of ['color', 'detail', 'facet', 'row', 'column']) {
    const field = node(encoding[channel])?.field;
    if (typeof field === 'string') fields.add(field);
  }
  return [...fields];
}

export function densityOrderFieldError(
  encoding: Node,
  path = '/encoding/order',
): ValidationError | undefined {
  const field = node(encoding.order)?.field;
  if (typeof field !== 'string' || !field) return;
  const groups = distributionGroupFields(encoding);
  if (groups.includes(field)) return;
  const choices = groups.map((group) => JSON.stringify(group)).join(', ');
  return {
    code: 'INVALID_VALUE',
    path: `${path}/field`,
    message: `Spec error: encoding.order.field ${JSON.stringify(field)} must name a density grouping field${choices ? `: ${choices}.` : ', but neither encoding.color nor encoding.detail names one.'}`,
    suggestion: 'Use a field from encoding.color or encoding.detail, or remove encoding.order.',
  };
}

/** Check the options shared by authored channels and breakpoint patches. */
export function validateAreaOrderShape(
  value: unknown,
  errors: ValidationError[],
  path = '/encoding/order',
): void {
  const order = node(value);
  if (!order) {
    errors.push({
      code: 'INVALID_TYPE',
      path,
      message: 'encoding.order must be an object.',
      suggestion: 'Use encoding.order: { field: "column" }.',
    });
    return;
  }
  if (order.sort !== undefined && order.sort !== 'ascending' && order.sort !== 'descending') {
    errors.push({
      code: 'INVALID_VALUE',
      path: `${path}/sort`,
      message: 'encoding.order.sort must be "ascending" or "descending".',
      suggestion: 'Use "ascending" or "descending".',
    });
  }
  if (
    order.type !== undefined &&
    (typeof order.type !== 'string' || !VALID_FIELD_TYPES.has(order.type))
  ) {
    errors.push({
      code: 'INVALID_VALUE',
      path: `${path}/type`,
      message: 'encoding.order.type must be a field type.',
      suggestion: `Use one of: ${[...VALID_FIELD_TYPES].join(', ')}.`,
    });
  }
}

/**
 * Reject retired authoring forms before sugar can hide them. Migration accepts raw v8 input.
 * A layer or override that contains itself is skipped here; the structural check reports it.
 */
export function collectRemovedSpecErrors(
  value: unknown,
  prefix = '',
  inheritedMark?: unknown,
  parentEncoding?: Node,
  ancestors: ReadonlySet<object> = new Set(),
): ValidationError[] {
  const spec = node(value);
  if (!spec || ancestors.has(spec)) return [];
  const within = new Set(ancestors).add(spec);
  const errors: ValidationError[] = [];
  const suggestion = 'Run migrateSpecV8 on older documents before compiling.';
  // Paths are JSON Pointers, matching mark-option errors and migration repairs.
  const reject = (path: string, replacement: string) =>
    errors.push({
      code: 'INVALID_VALUE',
      path: `${prefix}/${path}`,
      message: `${prefix}/${path} was removed in v9. ${replacement} ${suggestion}`,
      suggestion,
    });
  if ('darkMode' in spec) reject('darkMode', 'Set darkMode on the mount option.');
  if (spec.type === 'table' && 'compact' in spec) reject('compact', 'Use density: "condensed".');
  if (['sankey', 'map', 'barlist'].includes(String(spec.type)) && 'valueFormat' in spec)
    reject('valueFormat', `Use encoding.${spec.type === 'map' ? 'color' : 'value'}.format.`);
  if (node(spec.labels) && 'offsets' in node(spec.labels)!)
    reject('labels/offsets', 'Use endpointLabels.');
  if (spec.animation === 'legacy' || node(spec.animation)?.preset === 'legacy')
    reject('animation', 'Omit the preset for the former timing.');
  const mark = node(spec.mark);
  if (mark && 'render' in mark) reject('mark/render', 'Use the renderer mount option.');
  const encoding = node(spec.encoding);
  const effectiveEncoding = parentEncoding ? { ...parentEncoding, ...encoding } : encoding;
  for (const key of ['radius', 'shape', 'href'])
    if (encoding && key in encoding) reject(`encoding/${key}`, 'This channel has no renderer.');
  const markType = typeof spec.mark === 'string' ? spec.mark : mark?.type;
  const orderMark = markType ?? inheritedMark;
  if (encoding?.order !== undefined) {
    const path = `${prefix}/encoding/order`;
    const applies = isAreaOrderMark(orderMark);
    if (!applies && !Array.isArray(spec.layer) && (orderMark !== undefined || spec.type)) {
      const name = typeof orderMark === 'string' ? orderMark : spec.type;
      const markDetail = typeof name === 'string' ? `, not ${JSON.stringify(name)}` : '';
      errors.push({
        code: 'INVALID_VALUE',
        path,
        message: `Spec error: encoding.order applies to area or density marks${markDetail}. Remove it or use mark: "area".`,
        suggestion: 'Remove encoding.order from this mark.',
      });
    } else if (applies && inheritedMark !== undefined) {
      // Breakpoint patches do not go through the regular chart channel walk.
      validateAreaOrderShape(encoding.order, errors, path);
      if (orderMark === 'density') {
        const error = densityOrderFieldError({ ...parentEncoding, order: encoding.order }, path);
        if (error) errors.push(error);
      }
    }
  }
  // Sugar mirrors theta into y, so only a y that disagrees with theta is authored.
  if (
    ['arc', 'waffle', 'parliament'].includes(String(markType)) &&
    encoding?.y &&
    JSON.stringify(encoding.y) !== JSON.stringify(encoding.theta)
  )
    reject(
      'encoding/y',
      encoding.theta
        ? 'Remove encoding.y; encoding.theta already sets the angle.'
        : 'Use encoding.theta.',
    );
  const chrome = node(node(spec.theme)?.chrome);
  for (const [key, entry] of Object.entries(chrome ?? {}))
    if (typeof entry === 'string')
      reject(`theme/chrome/${encodePointerToken(key)}`, 'Use a { color } object.');
  if (Array.isArray(spec.annotations))
    spec.annotations.forEach((entry, index) => {
      const annotation = node(entry);
      if (annotation?.type === 'rule') reject(`annotations/${index}/type`, 'Use refline.');
      if (annotation?.type === 'text' && 'label' in annotation)
        reject(
          `annotations/${index}/label`,
          'label had no effect on text annotations; put the callout copy in text (and supporting copy in subtitle).',
        );
    });
  if (Array.isArray(spec.layer))
    spec.layer.forEach((entry, index) => {
      errors.push(
        ...collectRemovedSpecErrors(
          entry,
          `${prefix}/layer/${index}`,
          undefined,
          effectiveEncoding,
          within,
        ),
      );
    });
  for (const [breakpoint, override] of Object.entries(node(spec.overrides) ?? {}))
    errors.push(
      ...collectRemovedSpecErrors(
        override,
        `${prefix}/overrides/${encodePointerToken(breakpoint)}`,
        (spec as SourceMarkSpec)[SOURCE_MARK_TYPE] ?? orderMark,
        effectiveEncoding,
        within,
      ),
    );
  return errors;
}
