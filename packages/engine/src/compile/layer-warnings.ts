/** Warnings for layer settings that are valid but don't do what they suggest. */
import { type ChartSpec, jsonPointer } from '@opendata-ai/openchart-core';
import { isSpecObject } from '../compiler/validation/collect';
import type { LayerDocument } from './layer-diagnostics';
import { layerMeasures } from './layer-measures';
import { advise, type WarningTarget } from './warnings';

/**
 * Warn when `resolve.scale.y: 'independent'` meets layers with different measures in a faceted
 * layer. The setting separates the panels, and both measures still share each panel's scale.
 */
export function warnSharedPanelMeasures(leaves: ChartSpec[], target: WarningTarget): void {
  const names = layerMeasures(leaves, 'y');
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
