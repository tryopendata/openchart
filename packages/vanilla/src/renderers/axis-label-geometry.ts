import {
  type AxisLayout,
  type AxisTick,
  type ChartLayout,
  textAscent,
} from '@opendata-ai/openchart-core';
import { INLINE_Y_TICK_OFFSET, TICK_LABEL_OFFSET } from '@opendata-ai/openchart-core/internal';

import { applyTextStyle, setAttrs } from './svg-dom';

/** Which axis a label belongs to. `x2` is the top axis of a figure with independent x scales. */
export type AxisSlot = 'x' | 'x2' | 'y';

/** Descender depth below the baseline, as a fraction of the font size. */
const DESCENT = 0.2;

/** Static labels and update/enter/exit tweens must use the same SVG coordinates. */
export function axisTickLabelAttrs(
  axis: AxisLayout,
  tick: AxisTick,
  orientation: AxisSlot,
  layout: ChartLayout,
): {
  x: number;
  y: number;
  'text-anchor': string;
  'dominant-baseline'?: string;
  transform?: string;
} {
  if (orientation !== 'y') {
    const onTop = orientation === 'x2';
    const x = tick.labelPosition ?? tick.position;
    const padding = axis.labelPadding ?? layout.theme.spacing.xAxisLabelPadding;
    if (axis.tickAngle && Math.abs(axis.tickAngle) > 10) {
      const y = onTop ? axis.start.y - padding : axis.start.y + padding;
      return {
        x,
        y,
        'text-anchor': axis.tickAngle < 0 !== onTop ? 'end' : 'start',
        'dominant-baseline': 'central',
        transform: `rotate(${axis.tickAngle}, ${x}, ${y})`,
      };
    }
    return {
      x,
      // Use the alphabetic baseline: WebKit and Blink disagree on hanging.
      y: onTop
        ? axis.start.y - padding - axis.tickLabelStyle.fontSize * DESCENT
        : axis.start.y + padding + textAscent(axis.tickLabelStyle.fontSize),
      'text-anchor': 'middle',
    };
  }

  const isRight = axis.orient === 'right';
  if (axis.tickPosition === 'inline' && !isRight) {
    return {
      x: layout.area.x,
      y: tick.position - INLINE_Y_TICK_OFFSET,
      'text-anchor': 'start',
    };
  }
  return {
    x: isRight ? axis.start.x + TICK_LABEL_OFFSET : axis.start.x - TICK_LABEL_OFFSET,
    y: tick.position,
    'text-anchor': isRight ? 'start' : 'end',
    'dominant-baseline': 'central',
  };
}

/** Apply the same geometry, role class and typography to live and departing labels. */
export function applyAxisTickLabel(
  label: SVGElement,
  axis: AxisLayout,
  tick: AxisTick,
  orientation: AxisSlot,
  layout: ChartLayout,
  tickKey?: string,
): void {
  const inline = orientation === 'y' && axis.tickPosition === 'inline' && axis.orient !== 'right';
  label.setAttribute('class', `oc-axis-tick${inline ? ' oc-axis-tick-inline' : ''}`);
  // Preserve static SVG attribute order; exit ghosts deliberately carry no key.
  if (tickKey !== undefined) label.setAttribute('data-tick-key', tickKey);
  setAttrs(label, axisTickLabelAttrs(axis, tick, orientation, layout));
  applyTextStyle(label, axis.tickLabelStyle);
}
