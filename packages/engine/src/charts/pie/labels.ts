/**
 * Pie/donut chart label computation.
 *
 * Produces leader-line labels positioned outside each arc slice.
 * Labels are placed at the midpoint of each arc's angle, extended
 * outward from the centroid. Collision detection resolves overlaps.
 *
 * Respects the spec's label density setting:
 * - 'all': show every label, skip collision detection
 * - 'auto': existing behavior (collision detection)
 * - 'endpoints': first and last slices only
 * - 'none': return empty array
 */

import type {
  ArcMark,
  LabelCandidate,
  LabelDensity,
  Rect,
  ResolvedLabel,
} from '@opendata-ai/openchart-core';
import {
  detectCollision,
  EXTENDED_OFFSET_STRATEGIES,
  estimateTextWidth,
} from '@opendata-ai/openchart-core';
import { filterByDensity } from '../_shared/density-filter';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const LABEL_FONT_SIZE = 11;
const LABEL_FONT_WEIGHT = 500;
const LEADER_LINE_OFFSET = 12;

/** Theme-derived options for pie/donut leader-line labels. */
export interface PieLabelOptions {
  /** Font family for the label text. Defaults to the system stack. */
  fontFamily?: string;
  /**
   * Formats the slice's raw value. Supplied only when the author set
   * `labels.format`; otherwise the label shows the slice's percent share.
   */
  formatValue?: (value: number) => string;
  /** Exact aggregate slice values supplied by compute, aligned with marks. */
  values?: readonly number[];
  valueField?: string;
  /** Text before the formatted slice value. */
  prefix?: string;
  /** Text after the formatted slice value. */
  suffix?: string;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** Horizontal room for the widest pie label, its leader and an edge gap. */
export function pieLabelReserve(texts: string[], fontSize: number): number {
  if (texts.length === 0) return 0;
  return (
    Math.max(...texts.map((text) => estimateTextWidth(text, fontSize))) + LEADER_LINE_OFFSET + 8
  );
}

/**
 * Compute leader-line labels for pie/donut arc marks.
 *
 * Each label is positioned outward from the arc centroid with a connector
 * line from the centroid to the label. Labels go through collision
 * detection to avoid overlap.
 */
export function computePieLabels(
  marks: ArcMark[],
  chartArea: Rect,
  density: LabelDensity = 'auto',
  _textFill = '#333333',
  options: PieLabelOptions = {},
): ResolvedLabel[] {
  const fontFamily = options.fontFamily ?? 'system-ui, -apple-system, sans-serif';
  const formatValue = options.formatValue;
  if (marks.length === 0) return [];

  // Get the pie center from the first mark's center property
  // (read before filtering — 'endpoints' still needs the original center)
  const centerX = marks[0].center.x;
  const centerY = marks[0].center.y;

  const targetMarks = filterByDensity(marks, density);
  if (targetMarks.length === 0) return [];

  const candidates: LabelCandidate[] = [];

  for (let mi = 0; mi < targetMarks.length; mi++) {
    const mark = targetMarks[mi];
    // Extract the slice name and its share from the aria label, whose format
    // is "Category: value (percent%)". Split on the FIRST colon so category
    // names containing colons survive, and take the LAST parenthesised group
    // as the percent. A name alone is a chart the reader has to eyeball, so
    // the label carries the number too: the percent by default, or the
    // formatted raw value when the author set `labels.format`.
    const ariaLabel = mark.aria.label;
    if (!ariaLabel) continue;
    const firstColon = ariaLabel.indexOf(':');
    const sliceName = firstColon >= 0 ? ariaLabel.slice(0, firstColon).trim() : '';
    if (!sliceName) continue;
    const openParen = ariaLabel.lastIndexOf('(');
    const closeParen = ariaLabel.lastIndexOf(')');
    const percentText =
      openParen > firstColon && closeParen > openParen
        ? ariaLabel.slice(openParen + 1, closeParen).trim()
        : '';
    const rawValue =
      options.values?.[marks.indexOf(mark)] ?? Number(mark.data[options.valueField ?? 'value']);
    const valueText =
      formatValue && Number.isFinite(rawValue) ? formatValue(rawValue) : percentText;
    const labelText = valueText
      ? `${sliceName} ${options.prefix ?? ''}${valueText}${options.suffix ?? ''}`
      : sliceName;

    const textWidth = estimateTextWidth(labelText, LABEL_FONT_SIZE, LABEL_FONT_WEIGHT);
    const textHeight = LABEL_FONT_SIZE * 1.2;

    // Position label outward from centroid
    const midAngle = (mark.startAngle + mark.endAngle) / 2;
    const labelRadius = mark.outerRadius + LEADER_LINE_OFFSET;

    // Determine text anchor based on which side of the pie the label is on
    const isRight = Math.sin(midAngle) > 0;

    // The 'central' baseline draws the line a half line above its box, so the
    // leader end is the text's bottom corner. A line that would leave the plot
    // slides along the leader circle to the nearest height where it fits.
    let labelX = centerX + Math.sin(midAngle) * labelRadius;
    const labelY = centerY - Math.cos(midAngle) * labelRadius;
    const fitY = Math.min(
      Math.max(labelY, chartArea.y + textHeight),
      chartArea.y + chartArea.height,
    );
    if (fitY !== labelY) {
      const dx = Math.sqrt(Math.max(0, labelRadius ** 2 - (fitY - centerY) ** 2));
      labelX = centerX + (isRight ? dx : -dx);
    }

    candidates.push({
      text: labelText,
      anchorX: labelX,
      anchorY: fitY - textHeight / 2,
      // Labels pushed onto the same edge can meet side by side. Allow half a
      // line of clearance for glyphs wider than the estimated text width.
      width: textWidth + (fitY === labelY ? 0 : textHeight / 2),
      height: textHeight,
      priority: 'data',
      // Index into the ORIGINAL marks array, not `targetMarks`. Density
      // filtering drops slices before collision resolution, so
      // the returned labels line up with neither. Callers assign by this index
      // instead of zipping positionally.
      index: marks.indexOf(mark),
      style: {
        fontFamily,
        fontSize: LABEL_FONT_SIZE,
        fontWeight: LABEL_FONT_WEIGHT,
        fill: _textFill,
        lineHeight: 1.2,
        textAnchor: isRight ? 'start' : 'end',
        dominantBaseline: 'central',
        fontVariant: 'tabular-nums',
      },
    });
  }

  if (candidates.length === 0) return [];

  // 'all': skip collision detection, mark everything visible
  let resolved: ResolvedLabel[];
  if (density === 'all') {
    resolved = candidates.map((c) => ({
      text: c.text,
      x: c.anchorX,
      y: c.anchorY,
      style: c.style,
      visible: true,
      index: c.index,
    }));
  } else {
    // Greedy placement in slice order. A nudge moves a line only outward on its
    // own side: a left line nudged right could cross the center. The line stays
    // inside the plot, and a nudge that brings its leader end inside the leader
    // circle slides it back out along that circle, clear of the slices.
    const placed: Rect[] = [];
    resolved = candidates.map((c) => {
      const side = c.style.textAnchor === 'end' ? -1 : 1;
      const radius = marks[c.index!].outerRadius + LEADER_LINE_OFFSET;
      const { text, style, index } = c;
      const label = { text, x: c.anchorX, y: c.anchorY, style, visible: false, index };
      for (const { dx, dy } of EXTENDED_OFFSET_STRATEGIES) {
        const y = c.anchorY + dy * c.height;
        const reach = Math.sqrt(Math.max(0, radius ** 2 - (y + c.height / 2 - centerY) ** 2));
        let x = c.anchorX + dx * c.width;
        if (side * (x - centerX) < reach - 1e-9) x = centerX + side * reach;
        const box = { ...c, x: side < 0 ? x - c.width : x, y: y - c.height / 2 };
        if (
          dx * side >= 0 &&
          box.y >= chartArea.y - 1e-6 &&
          box.y + c.height <= chartArea.y + chartArea.height + 1e-6 &&
          !placed.some((other) => detectCollision(box, other))
        ) {
          placed.push(box);
          return { ...label, x, y, visible: true };
        }
      }
      return label;
    });
  }

  for (const label of resolved) {
    if (!label.visible) continue;
    const { centroid: to, outerRadius: r, startAngle, endAngle } = marks[label.index!];
    const from = { x: label.x, y: label.y };
    label.connector = { from, to, stroke: _textFill, style: 'straight', arrow: false };

    // Viewed from the centroid, the two ends of the outer arc bound the
    // directions in which a straight leader can leave through its own slice.
    const mid = (startAngle + endAngle) / 2;
    const u = Math.sin(mid);
    const v = -Math.cos(mid);
    const half = (endAngle - startAngle) / 2;
    const depth = r - Math.hypot(to.x - centerX, to.y - centerY);
    const x = from.x - to.x;
    const y = from.y - to.y;
    if (
      Math.abs(x * v - y * u) * (depth + r * (Math.cos(half) - 1)) >
      (x * u + y * v) * r * Math.sin(half)
    ) {
      // Route a displaced leader through the middle of the rim. The quadratic
      // reaches it at t = distance / (distance + depth), in proportion to the
      // distances from the label to the rim and from there to the centroid.
      const dx = x - depth * u;
      const dy = y - depth * v;
      const distance = Math.hypot(dx, dy);
      label.connector.style = 'curve';
      label.connector.control = {
        x: to.x + (depth + distance / 2) * u - (depth * dx) / (2 * distance),
        y: to.y + (depth + distance / 2) * v - (depth * dy) / (2 * distance),
      };
    }
  }

  return resolved;
}
