/** Warnings for layer settings that are valid but don't do what they suggest. */
import { type ChartSpec, jsonPointer } from '@opendata-ai/openchart-core';
import { isSpecObject } from '../compiler/validation/collect';
import type { LayerDocument } from './layer-diagnostics';
import { layerMeasures } from './layer-measures';
import { advise, type WarningTarget } from './warnings';

/**
 * Warn when `resolve.scale.x` or `resolve.scale.y` is `'independent'` and a faceted layer draws
 * different measures on that axis. The setting separates the panels, and the measures still share
 * each panel's scale.
 */
export function warnSharedPanelMeasures(
  leaves: ChartSpec[],
  axis: 'x' | 'y',
  target: WarningTarget,
): void {
  // Layers may mix a category or date with a number on x, so only numbers compare as measures.
  const measured =
    axis === 'x' ? leaves.filter(({ encoding }) => encoding.x?.type === 'quantitative') : leaves;
  const names = layerMeasures(measured, axis);
  if (names.length < 2) return;
  const path = `/resolve/scale/${axis}`;
  const effect = axis === 'x' ? 'bunch up' : 'look flat';
  advise(
    target,
    'panel-measures',
    path,
    `[openchart] ${path}: "independent" applies between panels in a faceted layer. Inside each panel ${names.map((name) => `"${name}"`).join(' and ')} share one ${axis} scale, so a much smaller measure can ${effect}. Facet each measure in its own chart to give it a scale.`,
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
