/** Compile a settled destination from a transformed, breakpoint-specific base. */
import type {
  Annotation,
  ChartLayout,
  Mark,
  Rect,
  ResolvedAnnotation,
  SequenceDiagnostic,
  SequenceResult,
} from '@opendata-ai/openchart-core';
import { compilePreparedChart } from '../compile/chart';
import type { FrameCapture, InternalCompileOptions } from '../compile/internal-options';
import { failure, success } from './diagnostics';
import { noteWindow } from './note-window';
import { observationWindow, visibleRows } from './observations';
import type { Selection, SequenceContext, SequenceDomains, SequenceTarget } from './types';

function destinationSpec(
  context: SequenceContext,
  selection: Selection,
  domains: SequenceDomains,
  annotations: Annotation[],
) {
  const { chartSpec } = context.prepared;
  const { x, y } = chartSpec.encoding;
  // Selection already honors the base clip. A destination changes the camera
  // only, so neither row filtering nor clamping may move the line to its edges.
  return {
    ...chartSpec,
    annotations,
    hiddenSeries: [...new Set([...chartSpec.hiddenSeries, ...selection.hidden])],
    endpointRows: visibleRows(selection.rows, context, domains),
    encoding: {
      ...chartSpec.encoding,
      x: {
        ...x!,
        scale: {
          ...x?.scale,
          type: context.capability.xType,
          domain: domains.x,
          clip: false,
          clamp: false,
        },
      },
      y: { ...y!, scale: { ...y?.scale, domain: domains.y, clip: false, clamp: false } },
    },
  };
}

function plotClip(layout: ChartLayout): Rect | undefined {
  const { xInvert: x, yInvert: y } = layout;
  if (!x || !y || (x.scaleType !== 'utc' && x.scaleType !== 'time') || y.scaleType !== 'linear')
    return;
  if (!(x.topData < x.bottomData && y.topData < y.bottomData)) return;
  const clip = {
    x: Math.min(x.topPixel, x.bottomPixel),
    y: Math.min(y.topPixel, y.bottomPixel),
    width: Math.abs(x.bottomPixel - x.topPixel),
    height: Math.abs(y.bottomPixel - y.topPixel),
  };
  if (Object.values(clip).every(Number.isFinite) && clip.width > 0 && clip.height > 0) return clip;
}

function drawable(mark: Mark): boolean {
  if (mark.type === 'point') return Number.isFinite(mark.cx) && Number.isFinite(mark.cy);
  return (
    mark.type === 'line' &&
    !!mark.path &&
    !/NaN|Infinity/.test(mark.path) &&
    mark.points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
  );
}

function finiteAnnotation(note: ResolvedAnnotation): boolean {
  const connector = note.label?.connector;
  const positions = [
    note.dot,
    note.label,
    note.subtitle,
    note.line?.start,
    note.line?.end,
    connector?.from,
    connector?.to,
    connector?.endpoint,
    connector?.control,
  ];
  const bounds = [note.rect, note.bounds, note.label?.bounds];
  return (
    positions.every((p) => !p || (Number.isFinite(p.x) && Number.isFinite(p.y))) &&
    bounds.every((rect) => !rect || Object.values(rect).every(Number.isFinite))
  );
}

/** Report the disposition of each authored note in a settled layout. */
export function noteWarnings(
  id: string,
  annotations: Annotation[],
  layout: ChartLayout,
  source: (index: number) => string,
): SequenceDiagnostic[] {
  const resolved = new Map(layout.annotations.map((note) => [note.specIndex, note]));
  const unplaced = new Set(layout.unplacedAnnotations);
  return annotations.flatMap((note, index) => {
    const placed = resolved.get(index);
    if (placed && !placed.footnoteIndex && placed.label?.visible !== false) return [];
    const status = placed?.footnoteIndex ? 'thinned' : unplaced.has(index) ? 'unplaced' : 'hidden';
    return [
      {
        code: `annotation-${status}`,
        path: source(index),
        stepId: id,
        message: `Annotation "${note.id ?? index}" is ${status} at this size.`,
        suggestion:
          status === 'unplaced'
            ? 'Check the anchor against the destination scales.'
            : 'Check the responsive annotation settings or allow more space.',
      },
    ];
  });
}

function settledTarget(
  target: Omit<SequenceTarget, 'drawMarks' | 'plotClip'> & { id: string },
  capture: FrameCapture,
  warnings: SequenceDiagnostic[],
  source: (index: number) => string,
): SequenceResult<SequenceTarget> {
  const { id, annotations, layout } = target;
  const clip = plotClip(layout);
  const { drawMarks } = capture;
  if (
    !clip ||
    layout.markRenderMode === 'canvas' ||
    !drawMarks?.length ||
    !drawMarks.every(drawable)
  ) {
    return failure(
      'unsupported-layout',
      'encoding',
      'The destination has no usable SVG line geometry.',
      'Use a larger plot and finite, distinct scale limits.',
      id,
    );
  }
  const invalid = layout.annotations.find((note) => !finiteAnnotation(note));
  // Hidden anchors still have to be projectable during the approach to this view.
  const [lo, hi] = target.domains.y;
  const overflow = annotations.findIndex((note) => {
    const ys = note.type === 'range' ? [note.y1, note.y2] : [note.y];
    return ys.some(
      (y) =>
        y !== undefined &&
        Number.isFinite(+y) &&
        !Number.isFinite(((+y - lo) / (hi - lo)) * clip.height),
    );
  });
  if (invalid || overflow !== -1)
    return failure(
      'invalid-annotation-layout',
      source(invalid ? (invalid.specIndex ?? layout.annotations.indexOf(invalid)) : overflow),
      'The annotation cannot be projected to finite coordinates.',
      'Move the annotation closer to the visible scale limits.',
      id,
    );
  return success({ ...target, drawMarks, plotClip: clip }, [
    ...warnings,
    ...noteWarnings(id, annotations, layout, source),
  ]);
}

/**
 * Compile a selected population against pinned limits without replaying transforms.
 * @throws If a host measurement or diagnostic callback throws during compilation.
 */
export function compileTarget(
  context: SequenceContext,
  id: string,
  selection: Selection,
  domains: SequenceDomains,
  annotations: Annotation[],
  source: (index: number) => string = (index) => `annotations[${index}]`,
): SequenceResult<SequenceTarget> {
  const { prepared } = context;
  const base = prepared.options.frameCapture;
  const color = base?.scales?.color;
  if (!base?.renderSpec || !base.scales?.x || !base.scales.y || color?.type !== 'ordinal') {
    return failure(
      'missing-capture',
      'base',
      'The base chart has no captured line scales or render rows.',
      'Prepare the base chart again before resolving this step.',
      id,
    );
  }
  const notes = noteWindow(annotations, domains);
  const chartSpec = destinationSpec(context, selection, domains, notes.annotations);
  const warnings: SequenceDiagnostic[] = [];
  const frameCapture: FrameCapture = {};
  const options: InternalCompileOptions = {
    ...prepared.options,
    frameCapture,
    observationWindow: {
      hiddenNotes: notes.hiddenNotes,
      ...observationWindow(
        chartSpec,
        base.renderSpec,
        selection,
        color.scale.domain().map(String),
        context.base.drawMarks,
      ),
    },
    onWarn: (message) =>
      warnings.push({
        code: 'chart-warning',
        path: 'spec',
        stepId: id,
        message,
        suggestion: 'Check the destination chart settings.',
      }),
  };
  const layout = compilePreparedChart(context.spec, options, { ...prepared, options, chartSpec });
  return settledTarget(
    { id, series: selection.series, domains, annotations, layout },
    frameCapture,
    warnings,
    source,
  );
}
