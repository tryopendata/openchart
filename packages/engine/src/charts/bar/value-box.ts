/** Text metrics and conversion between value-label collision boxes and SVG anchors. */
import {
  estimateTextWidth,
  type LabelCandidate,
  type MeasureTextFn,
  type ResolvedLabel,
  resolveCollisions,
  textAscent,
} from '@opendata-ai/openchart-core';

/**
 * The tabular run used for both reservation and drawing.
 * @throws Propagates text measurement errors.
 */
export function measureValue(
  text: string,
  size: number,
  family: string,
  measureText?: MeasureTextFn,
) {
  const measured = measureText?.(text, size, 600, family, 'tabular-nums');
  return {
    width: measured?.width ?? estimateTextWidth(text, size, 600),
    height: Math.max(size * 1.2, measured?.height ?? 0),
  };
}

/** A value's top-left box, including labels excluded from collision resolution. */
export interface ValueBox extends LabelCandidate {
  fits: boolean;
  inside: boolean;
}

function displayLabel(box: ValueBox, resolved?: ResolvedLabel): ResolvedLabel {
  const { width, height, style, inside } = box;
  const dx = style.textAnchor === 'middle' ? width / 2 : style.textAnchor === 'end' ? width : 0;
  const central = style.dominantBaseline === 'central';
  const dy = central ? height / 2 : textAscent(style.fontSize);
  const { index: _index, ...label } = resolved ?? {
    text: box.text,
    style,
    x: box.anchorX,
    y: box.anchorY,
    visible: false,
  };
  const connector = resolved?.connector;
  return {
    ...label,
    ...(inside ? { halo: false } : {}),
    x: label.x + dx,
    y: label.y + dy,
    ...(connector
      ? {
          connector: {
            ...connector,
            from: { ...connector.from, x: connector.from.x + dx, y: connector.from.y + dy },
            to: { ...connector.to, x: connector.to.x + dx, y: connector.to.y + (central ? dy : 0) },
          },
        }
      : {}),
  };
}

/**
 * Preserve mark order and hidden entries when the collision solver reorders candidates.
 * Row values stay at their anchors or hide. They may share the default line
 * leading, but larger host measurements must still keep adjacent labels apart.
 */
export function placeValues(boxes: ValueBox[], rows = false): ResolvedLabel[] {
  const candidates = boxes.flatMap(({ fits, inside: _inside, ...box }, index) => {
    if (!fits) return [];
    const compact = rows && box.height === box.style.fontSize * 1.2;
    return [{ ...box, index, height: compact ? box.style.fontSize : box.height }];
  });
  const positioned = new Map(
    resolveCollisions(candidates, rows ? [{ dx: 0, dy: 0 }] : undefined).map((label) => [
      label.index,
      label,
    ]),
  );
  return boxes.map((box, index) => displayLabel(box, positioned.get(index)));
}
