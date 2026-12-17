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
 * With `rows`, a value never leaves its row: it shows at its anchor or hides. Rows clash
 * only when their glyphs would touch, so each box keeps the em height, not the leading;
 * a chart's values share one font, so this trims every box alike.
 */
export function placeValues(boxes: ValueBox[], rows = false): ResolvedLabel[] {
  const candidates = boxes.flatMap(({ fits, inside: _inside, ...box }, index) =>
    fits ? [{ ...box, index, ...(rows ? { height: box.style.fontSize } : {}) }] : [],
  );
  const positioned = new Map(
    resolveCollisions(candidates, rows ? [{ dx: 0, dy: 0 }] : undefined).map((label) => [
      label.index,
      label,
    ]),
  );
  return boxes.map((box, index) => displayLabel(box, positioned.get(index)));
}
