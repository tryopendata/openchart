/** Frozen, engine-owned geometry for a single annotation editing gesture. */
import type {
  AnnotationOffset,
  ChartLayout,
  ElementRef,
  Rect,
  ResolvedAnnotation,
  TextAnnotation,
} from '@opendata-ai/openchart-core';
import { activeAnnotationSource } from '@opendata-ai/openchart-core/internal';
import { clampAnnotationsToBounds } from './collisions';
import type { AnnotationContext } from './compute';
import { refreshConnector } from './geometry';
import { moveAnnotationBy } from './move';
import {
  markerClearance,
  resolveDot,
  resolveTextAnnotation,
  textConnectorSeed,
} from './resolve-text';
import { adoptPointMarker } from './series-marker';
import { footnotePosition } from './thinning';

// Keep measurement functions and scales out of serializable public layout objects.
// Each compiled annotation owns the exact inputs which produced its geometry.
const geometry = new WeakMap<
  ResolvedAnnotation,
  { context: AnnotationContext; authored: TextAnnotation }
>();
export function rememberAnnotationGeometry(
  annotation: ResolvedAnnotation,
  authored: TextAnnotation,
  context: AnnotationContext,
): void {
  geometry.set(annotation, { context, authored });
}

interface Entry {
  ref: Extract<ElementRef, { type: 'annotation' }>;
  resolved: ResolvedAnnotation;
  base: ResolvedAnnotation;
  defaultDot: boolean;
  connectorSeed?: NonNullable<ResolvedAnnotation['label']>['connector'];
  anchor: 'left' | 'right';
  context: AnnotationContext;
}
/** Opaque gesture snapshot. Create a new context after a committed edit or resize. */
export interface AnnotationEditContext {
  readonly kind: 'annotation-edit-context';
}

const snapshots = new WeakMap<AnnotationEditContext, readonly Entry[]>();

/** Snapshot a compiled layout without asking callers to reconstruct scales or obstacles. */
export function createAnnotationEditContext(
  layout: ChartLayout,
  spec: unknown,
): AnnotationEditContext {
  const source = activeAnnotationSource(spec, layout.dimensions.width);
  const entries: Entry[] = [];
  const panels = layout.facet
    ? layout.facet.panels.map((p) => ({ annotations: p.annotations, facet: p.key }))
    : [{ annotations: layout.annotations, facet: undefined }];
  for (const panel of panels) {
    for (const resolved of panel.annotations) {
      if (resolved.type !== 'text' || !resolved.label || !resolved.bounds) continue;
      const metadata = geometry.get(resolved);
      if (!metadata || !source) continue;
      const index = resolved.specIndex;
      if (index === undefined) continue;
      const authored = source.annotations[index] as TextAnnotation | undefined;
      if (!authored || authored.type !== 'text' || authored.id !== resolved.id) continue;
      const context = metadata.context;
      const anchor = resolved.label.style.textAnchor === 'end' ? 'left' : 'right';
      const base = resolveTextAnnotation(
        { ...metadata.authored, anchor, offset: undefined },
        context.scales,
        context.chartArea,
        context.isDark,
        context.measure,
        context.fontFamily,
        context.colors,
        context,
      );
      if (!base) continue;
      entries.push({
        ref: {
          type: 'annotation',
          index,
          id: authored.id,
          path: `${source.path}/${index}`,
          ...(panel.facet !== undefined ? { facetInstance: panel.facet } : {}),
        },
        resolved: structuredClone(resolved),
        base,
        anchor,
        defaultDot: metadata.authored.dot === undefined,
        connectorSeed: textConnectorSeed(
          resolved,
          metadata.authored,
          context.scales,
          context.isDark,
          context.colors,
        ),
        context: {
          ...context,
          chartArea: { ...context.chartArea },
          svg: { ...context.svg },
          obstacles: [],
        },
      });
    }
  }
  const snapshot: AnnotationEditContext = Object.freeze({ kind: 'annotation-edit-context' });
  snapshots.set(snapshot, entries);
  return snapshot;
}

function entryFor(ctx: AnnotationEditContext, ref: ElementRef): Entry {
  if (ref.type !== 'annotation') throw new Error('Expected an annotation reference');
  const matches = (snapshots.get(ctx) ?? []).filter(
    (entry) =>
      entry.ref.index === ref.index &&
      (ref.id === undefined || entry.ref.id === ref.id) &&
      (ref.path === undefined ||
        ref.path === entry.ref.path ||
        ref.path.startsWith(`${entry.ref.path}/`)) &&
      (ref.facetInstance === undefined || ref.facetInstance === entry.ref.facetInstance),
  );
  if (matches.length !== 1)
    throw new Error('Annotation reference is missing or ambiguous in this edit context');
  return matches[0];
}

/** Measure the dropped block against the plot and anchor used after pinning. */
export function inverseReferenceOffset(
  layout: ChartLayout,
  pinned: ChartLayout,
  ref: ElementRef,
  delta: AnnotationOffset,
): AnnotationOffset | undefined {
  if (ref.type !== 'annotation') return;
  const bounds = (chart: ChartLayout) => {
    const annotations =
      ref.facetInstance === undefined
        ? chart.annotations
        : chart.facet?.panels.find((panel) => panel.key === ref.facetInstance)?.annotations;
    return annotations?.find((annotation) => annotation.specIndex === ref.index)?.bounds;
  };
  const start = bounds(layout);
  const base = bounds(pinned);
  if (!start || !base) return;
  return {
    dx: Math.round((start.x - base.x + (delta.dx ?? 0)) * 1e10) / 1e10,
    dy: Math.round((start.y - base.y + (delta.dy ?? 0)) * 1e10) / 1e10,
  };
}

/** Convert the rendered block box to an explicit placement, preserving its alignment. */
export function inverseLabelPlacement(
  ctx: AnnotationEditContext,
  ref: ElementRef,
  renderedBox: Rect,
): Pick<TextAnnotation, 'anchor' | 'offset' | 'responsive'> {
  const entry = entryFor(ctx, ref);
  const bounds = entry.base.bounds!;
  return {
    anchor: entry.anchor,
    offset: {
      dx: Math.round((renderedBox.x - bounds.x) * 1e10) / 1e10,
      dy: Math.round((renderedBox.y - bounds.y) * 1e10) / 1e10,
    },
    responsive: false,
  };
}

/** Move only the label block; keep its data anchor and the surrounding layout frozen. */
export function previewAnnotationMove(
  ctx: AnnotationEditContext,
  ref: ElementRef,
  delta: { dx: number; dy: number },
): ResolvedAnnotation {
  const entry = entryFor(ctx, ref);
  const annotation = structuredClone(entry.resolved);
  const context = entry.context;
  if (!annotation.label!.connector && entry.connectorSeed)
    annotation.label!.connector = structuredClone(entry.connectorSeed);
  moveAnnotationBy(annotation, annotation.label!, delta.dx, delta.dy, context.measure);
  clampAnnotationsToBounds(
    [annotation],
    context.svg.width,
    context.svg.height,
    context.measure,
    context.topBound,
  );
  if (annotation.footnote) annotation.footnote = footnotePosition(annotation, context.chartArea);
  return annotation;
}

/** Change a curve without moving its label, attachment, or marker. */
export function previewConnectorBend(
  ctx: AnnotationEditContext,
  ref: ElementRef,
  bend: number,
): ResolvedAnnotation {
  if (!Number.isFinite(bend) || bend < -1 || bend > 1)
    throw new RangeError('Connector bend must be between -1 and 1');
  const entry = entryFor(ctx, ref);
  const annotation = structuredClone(entry.resolved);
  const connector = annotation.label?.connector;
  if (connector?.style === 'curve') {
    // Dragging a bend authors a curve, even when the original style was automatic.
    delete connector.autoStyle;
    annotation.label!.connector = refreshConnector(
      { ...connector, bend },
      annotation.bounds!,
      markerClearance(annotation.dot),
    );
  }
  if (annotation.footnote)
    annotation.footnote = footnotePosition(annotation, entry.context.chartArea);
  return annotation;
}

/** Preview a connector endpoint nudge without parsing rendered path geometry. */
export function previewConnectorOffset(
  ctx: AnnotationEditContext,
  ref: ElementRef,
  end: 'from' | 'to',
  delta: { dx: number; dy: number },
): ResolvedAnnotation {
  const entry = entryFor(ctx, ref);
  const annotation = structuredClone(entry.resolved);
  const connector = structuredClone(annotation.label?.connector ?? entry.connectorSeed);
  if (!connector?.endpoint) return annotation;
  if (end === 'from')
    connector.fromOffset = {
      dx: (connector.fromOffset?.dx ?? 0) + delta.dx,
      dy: (connector.fromOffset?.dy ?? 0) + delta.dy,
    };
  else {
    connector.endpoint.x += delta.dx;
    connector.endpoint.y += delta.dy;
    if (annotation.dot && entry.defaultDot) {
      const { isDark, colors, pointMarkers } = entry.context;
      annotation.dot = resolveDot(
        undefined,
        true,
        connector.arrow,
        connector.endpoint.x,
        connector.endpoint.y,
        isDark,
        connector.stroke,
        colors,
        entry.context,
      );
      if (annotation.dot) adoptPointMarker(annotation.dot, pointMarkers);
    } else if (annotation.dot) {
      annotation.dot.x += delta.dx;
      annotation.dot.y += delta.dy;
    }
  }
  annotation.label!.connector = refreshConnector(
    connector,
    annotation.bounds!,
    markerClearance(annotation.dot),
  );
  if (annotation.footnote)
    annotation.footnote = footnotePosition(annotation, entry.context.chartArea);
  return annotation;
}
