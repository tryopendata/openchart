/** Warnings for layer settings that are valid but don't do what they suggest. */
import {
  type ChartSpec,
  type EncodingChannel,
  jsonPointer,
  type Transform,
} from '@opendata-ai/openchart-core';
import { isSpecObject } from '../compiler/validation/collect';
import type { LayerDocument } from './layer-diagnostics';
import { advise, type WarningTarget } from './warnings';

/** Operations whose result is not in the units of the field they read. */
const OTHER_UNITS: ReadonlySet<string> = new Set([
  'count',
  'distinct',
  'variance',
  'rank',
  'pct_change',
]);

/** The data field behind a column, so a mean and the values it averages count as one measure. */
function sourceMeasure(field: string, transforms: Transform[] = []): string {
  return transforms.reduceRight((name, step) => {
    const steps =
      'aggregate' in step
        ? step.aggregate
        : 'joinaggregate' in step
          ? step.joinaggregate
          : 'window' in step
            ? step.window
            : [];
    const made = steps.find(({ as }) => as === name);
    return made && !OTHER_UNITS.has(made.op) ? made.field : name;
  }, field);
}

function measure(channel: EncodingChannel, transforms?: Transform[]): string {
  const { field, aggregate } = channel;
  if (aggregate && (!field || OTHER_UNITS.has(aggregate)))
    return field ? `${aggregate} of ${field}` : aggregate;
  return sourceMeasure(field, transforms);
}

/**
 * Warn when `resolve.scale.y: 'independent'` meets layers with different measures in a faceted
 * layer. The setting separates the panels, and both measures still share each panel's scale.
 * The two ends of an interval, and marks that repeat one of them, are one measure.
 */
export function warnSharedPanelMeasures(leaves: ChartSpec[], target: WarningTarget): void {
  const ends = new Set<string>();
  const measures = new Set<string>();
  for (const { encoding, transform } of leaves) {
    const { y, y2 } = encoding;
    if (!y) continue;
    if (y2 && 'field' in y2)
      for (const { field } of [y, y2]) ends.add(sourceMeasure(field, transform));
    else measures.add(measure(y, transform));
  }
  const names = [...measures].filter((name) => !ends.has(name));
  if (names.length < 2) return;
  advise(
    target,
    'panel-measures',
    '/resolve/scale/y',
    `[openchart] /resolve/scale/y: "independent" applies between panels in a faceted layer. Inside each panel ${names.map((name) => `"${name}"`).join(' and ')} share one y scale, so a much smaller measure can look flat. Facet each measure in its own chart to give it a scale.`,
  );
}

/** Warn about annotations on any layer but the first. Only the figure and first layer draw them. */
export function warnUnusedAnnotations(root: LayerDocument, target: WarningTarget): void {
  let first = true;
  const check = (node: object, path: string) => {
    if (!('annotations' in node) || !Array.isArray(node.annotations) || !node.annotations.length)
      return;
    const pointer = `${path}/annotations`;
    advise(
      target,
      'unused-annotations',
      pointer,
      `[openchart] ${pointer} is not drawn. The figure or its first layer supplies annotations, so move these to the root annotations.`,
    );
  };
  const visit = ({ layer }: LayerDocument, prefix: string) => {
    for (const [index, child] of layer.entries()) {
      const path = prefix + jsonPointer('layer', index);
      if ('layer' in child && Array.isArray(child.layer)) {
        check(child, path);
        visit(child as LayerDocument, path);
        continue;
      }
      if (!first) {
        check(child, path);
        if ('overrides' in child && isSpecObject(child.overrides))
          for (const [name, patch] of Object.entries(child.overrides))
            if (isSpecObject(patch)) check(patch, path + jsonPointer('overrides', name));
      }
      first = false;
    }
  };
  visit(root, '');
}
