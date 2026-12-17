import { createRenderContext, type RenderContext } from '../render-context';
/**
 * Endpoint-labels rendering: per-series label columns for multi-series
 * line/area charts. Supports trailing (right) and optional leading (left)
 * columns when `ends: 'both'` is set.
 *
 * The engine resolves all positions, colors, and styles. This renderer is dumb:
 * it reads `layout.endpointLabels` and stamps SVG. Suppression logic lives in
 * the engine — when entries is empty, the renderer is a no-op.
 */

import {
  type ChartLayout,
  type EndpointLabelEntry,
  type EndpointLabelsLayout,
  findAccessibleColor,
  isOpaqueColor,
  type Rect,
} from '@opendata-ai/openchart-core';
import { applyTextStyle, createSVGElement, setAttrs } from './svg-dom';

const LEADER_STROKE_WIDTH = 1;
const LEADER_OPACITY = 0.45;

function renderColumn(
  root: SVGElement,
  entries: EndpointLabelEntry[],
  bounds: Rect,
  ep: EndpointLabelsLayout,
  surface: string,
  leaderAnchorX: number,
  side: 'trailing' | 'leading',
  ctx: RenderContext = createRenderContext(),
): void {
  const labelFontSize = ep.labelStyle.fontSize ?? 11;
  const labelLineHeight = labelFontSize * (ep.labelStyle.lineHeight ?? 1.25);
  const valueFontSize = ep.valueStyle.fontSize ?? 11;

  const chipX = bounds.x;
  const chipWidth = ep.swatchSize;
  const textX = chipX + chipWidth + ep.gap;

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];

    const entryG = createSVGElement('g', ctx.factory);
    entryG.setAttribute('class', 'oc-endpoint-label-entry');
    entryG.setAttribute('role', 'listitem');
    entryG.setAttribute('data-endpoint-index', String(i));
    entryG.setAttribute('data-endpoint-key', entry.seriesKey);
    entryG.setAttribute('data-endpoint-side', side);
    entryG.setAttribute(
      'aria-label',
      `${entry.seriesKey}: ${entry.value}${entry.date ? ` (${entry.date})` : ''}`,
    );

    if (entry.showLeader) {
      const leader = createSVGElement('line', ctx.factory);
      leader.setAttribute('class', 'oc-endpoint-leader');
      setAttrs(leader, {
        x1: chipX,
        y1: entry.labelY + labelFontSize / 2,
        x2: entry.dataX ?? leaderAnchorX,
        y2: entry.dataY,
        stroke: entry.color,
        'stroke-width': LEADER_STROKE_WIDTH,
        'stroke-opacity': LEADER_OPACITY,
      });
      entryG.appendChild(leader);
    }

    const rowY = entry.labelY + labelFontSize / 2;
    const line = createSVGElement('line', ctx.factory);
    line.setAttribute('class', 'oc-endpoint-swatch-line');
    setAttrs(line, {
      x1: chipX,
      y1: rowY,
      x2: chipX + chipWidth,
      y2: rowY,
      stroke: entry.color,
      'stroke-width': 2,
      'stroke-linecap': 'round',
    });
    if (entry.strokeDasharray) line.setAttribute('stroke-dasharray', entry.strokeDasharray);
    entryG.appendChild(line);

    const label = createSVGElement('text', ctx.factory);
    label.setAttribute('class', 'oc-endpoint-label');
    setAttrs(label, { x: textX, y: entry.labelY + labelFontSize });
    applyTextStyle(label, ep.labelStyle);
    // Keep the swatch, leader and marker in the series ink. Only the name
    // needs text contrast. Leave unbound CSS colors for the browser.
    let ink = entry.muted ? ep.mutedTextColor : entry.color;
    if (!entry.muted && isOpaqueColor(ink) && isOpaqueColor(surface)) {
      ink = findAccessibleColor(ink, surface);
    }
    label.style.setProperty('fill', ink);

    if (entry.labelLines.length <= 1) {
      label.textContent = entry.labelLines[0] ?? entry.seriesKey;
    } else {
      for (let li = 0; li < entry.labelLines.length; li++) {
        const tspan = createSVGElement('tspan', ctx.factory);
        setAttrs(tspan, { x: textX, dy: li === 0 ? 0 : labelLineHeight });
        tspan.textContent = entry.labelLines[li];
        label.appendChild(tspan);
      }
    }
    entryG.appendChild(label);

    const lineCount = Math.max(entry.labelLines.length, 1);
    const valueY =
      entry.labelY +
      labelFontSize +
      (lineCount - 1) * labelLineHeight +
      ep.valueGap +
      valueFontSize;
    const value = createSVGElement('text', ctx.factory);
    value.setAttribute('class', 'oc-endpoint-value');
    setAttrs(value, { x: textX, y: valueY });
    applyTextStyle(value, ep.valueStyle);
    if (entry.muted) value.style.setProperty('fill', ep.mutedTextColor);
    value.textContent = entry.value;
    entryG.appendChild(value);
    if (entry.date) {
      const date = createSVGElement('text', ctx.factory);
      date.setAttribute('class', 'oc-endpoint-date');
      const dateY =
        valueY +
        (entry.value ? valueFontSize * (ep.valueStyle.lineHeight ?? 1.25) + ep.valueGap : 0);
      setAttrs(date, { x: textX, y: dateY });
      applyTextStyle(date, ep.valueStyle);
      if (entry.muted) date.style.setProperty('fill', ep.mutedTextColor);
      date.textContent = entry.date;
      entryG.appendChild(date);
    }

    if (entry.marker) {
      const marker = createSVGElement('circle', ctx.factory);
      marker.setAttribute('class', 'oc-endpoint-marker');
      setAttrs(marker, {
        cx: entry.marker.x,
        cy: entry.marker.y,
        r: entry.marker.radius,
        fill: entry.marker.fill,
        stroke: entry.marker.stroke,
        'stroke-width': entry.marker.strokeWidth,
      });
      entryG.appendChild(marker);
    }

    root.appendChild(entryG);
  }
}

export function renderEndpointLabels(
  parent: SVGElement,
  layout: ChartLayout,
  ctx: RenderContext = createRenderContext(),
): void {
  const ep = layout.endpointLabels;
  if (!ep || (ep.entries.length === 0 && !ep.interior?.length)) return;

  const chartArea = layout.area;
  const { background, neutral } = layout.theme.colors;
  // A transparent chart can sit on off-white paper. Leave enough contrast
  // on #fafafa when the light reference surface is plain white.
  const surface =
    background === 'transparent' && neutral.surface === '#ffffff' ? '#fafafa' : neutral.surface;

  const root = createSVGElement('g', ctx.factory);
  root.setAttribute('class', 'oc-endpoint-labels');
  root.setAttribute('role', 'list');
  root.setAttribute('aria-label', 'Endpoint labels');

  // Trailing column (right side).
  const chartRightX = chartArea.x + chartArea.width;
  renderColumn(root, ep.entries, ep.bounds, ep, surface, chartRightX, 'trailing', ctx);

  // Leading column (left side) when `ends: 'both'`.
  if (ep.leading && ep.leading.length > 0 && ep.leadingBounds) {
    const chartLeftX = chartArea.x;
    renderColumn(root, ep.leading, ep.leadingBounds, ep, surface, chartLeftX, 'leading', ctx);
  }

  for (const entry of ep.interior ?? []) {
    const label = createSVGElement('text', ctx.factory);
    label.setAttribute('class', 'oc-area-interior-label');
    label.setAttribute('data-endpoint-key', entry.seriesKey);
    label.setAttribute('aria-label', entry.text);
    setAttrs(label, { x: entry.x, y: entry.y + (ep.labelStyle.fontSize ?? 11) });
    applyTextStyle(label, ep.labelStyle);
    label.style.setProperty('fill', entry.color);
    label.textContent = entry.text;
    root.appendChild(label);
  }

  parent.appendChild(root);
}
