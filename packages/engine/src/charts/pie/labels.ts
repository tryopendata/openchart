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
import { estimateTextWidth, resolveCollisions } from '@opendata-ai/openchart-core';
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
      // filtering drops slices and resolveCollisions re-sorts by priority, so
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
    // Run collision detection
    const boxes = candidates.map((candidate) => {
      const boxLeft =
        candidate.style.textAnchor === 'end'
          ? candidate.anchorX - candidate.width
          : candidate.anchorX;
      return { ...candidate, anchorX: boxLeft };
    });
    // Placed first, these bands keep a nudged line inside the plot. A box sits
    // a half line below its drawn line, so each band edge moves down by that.
    const half = LABEL_FONT_SIZE * 0.6;
    const bandHeight = 4 * half; // Covers the 1.2-line vertical collision offset.
    const edge = (y: number) => ({
      ...boxes[0],
      anchorX: chartArea.x - chartArea.width,
      anchorY: y,
      width: 3 * chartArea.width,
      height: bandHeight,
    });
    resolved = resolveCollisions([
      edge(chartArea.y + half - bandHeight - 1e-6),
      edge(chartArea.y + chartArea.height + half + 1e-6),
      ...boxes,
    ]).slice(2);
    // Same priority throughout, so the results keep the boxes' order.
    resolved.forEach((label, i) => {
      if (label.style.textAnchor === 'end') label.x += boxes[i].width;
    });
  }

  // Add connector lines from centroid to label. Resolve the mark through the
  // carried index: after collision sorting, resolved[i] is not targetMarks[i],
  // so zipping positionally drew connectors to the wrong slice.
  for (let i = 0; i < resolved.length; i++) {
    const label = resolved[i];
    const mark = label.index !== undefined ? marks[label.index] : undefined;
    if (!mark) continue;

    if (label.visible) {
      label.connector = {
        from: { x: label.x, y: label.y },
        to: { x: mark.centroid.x, y: mark.centroid.y },
        stroke: _textFill,
        style: 'straight',
        arrow: false,
      };
    }
  }

  return resolved;
}
