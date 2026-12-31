import type {
  ChartLayout,
  ChartSpec,
  DataRow,
  DesignDiagnostic,
  EncodingChannel,
} from '@opendata-ai/openchart-core';
import { computeLabelBounds, contrastRatio, isOpaqueColor } from '@opendata-ai/openchart-core';
import { MIN_CHART_WIDTH } from '../layout/frame';
import { unplacedAnnotationDiagnostics } from './annotation-diagnostic';
import { outsideDomainDiagnostics } from './domain-diagnostic';
import { observationKey, resolveObservationIdentities } from './identity';
import { patchPrecondition } from './patch-precondition';
import { stackedAreaDiagnostics } from './stacked-area-diagnostic';

/** A fixed figure budget may be exhausted by the stable source-note capacity. */
export function noteCapacityDiagnostic(layout: ChartLayout): DesignDiagnostic | undefined {
  if ((layout.chrome.noteBandHeight ?? 0) <= 0 || layout.area.height > 0) return undefined;
  return {
    code: 'layout.note-capacity',
    path: '/annotations',
    origin: 'author',
    status: 'failed',
    severity: 'error',
    viewport: layout.dimensions,
    message:
      'Reserved annotation note capacity leaves no plotting space. Increase the requested height, explicitly choose chromeLayout: "grow", or reduce annotation text/count.',
  };
}

/**
 * A time spec observes each key once per period, so a key recurs across periods; it must
 * be present and unique within each one. Without time, every row is its own observation.
 */
function hasAmbiguousKeys(spec: ChartSpec, key: string): boolean {
  const ambiguous = (rows: DataRow[]) =>
    resolveObservationIdentities(rows, key).some((id) => !id.persistent);
  const time = (spec.encoding as { time?: EncodingChannel }).time?.field;
  if (!time) return ambiguous(spec.data);
  const periods = new Map<string | null, DataRow[]>();
  for (const row of spec.data) {
    const period = observationKey(row[time]);
    const rows = periods.get(period);
    if (rows) rows.push(row);
    else periods.set(period, [row]);
  }
  return [...periods.values()].some(ambiguous);
}

/** Checks use resolved geometry and authored metadata, never headline interpretation. */
export function diagnoseChart(spec: ChartSpec, layout: ChartLayout): DesignDiagnostic[] {
  const diagnostics: DesignDiagnostic[] = [];
  const viewport = layout.dimensions;
  const emit = (
    code: string,
    path: string,
    message: string,
    origin: 'author' | 'default',
    status: 'failed' | 'uncheckable' = 'failed',
    severity: 'info' | 'warning' | 'error' = 'warning',
  ) => {
    diagnostics.push({ code, path, message, origin, status, severity, viewport });
  };
  const key = spec.encoding.key?.field;
  if (key && hasAmbiguousKeys(spec, key)) {
    emit(
      'identity.invalid-key',
      '/encoding/key',
      'Observation keys must be present and unique. Ambiguous selections cannot persist across revisions.',
      'author',
      'failed',
      'error',
    );
  }
  const channels = [spec.encoding.x, spec.encoding.y].filter(
    (channel) => channel && 'field' in channel,
  );
  for (const channel of channels) {
    if (!channel || !('field' in channel)) continue;
    const missing = spec.data.filter(
      (row) => row[channel.field] == null || row[channel.field] === '',
    ).length;
    if (missing)
      emit(
        'data.missing',
        '/data',
        `${missing} ${missing === 1 ? 'observation has' : 'observations have'} no ${channel.field}. Missing values are not zero; explain omissions or gaps in the methodology.`,
        'author',
      );
    const meta = spec.fields?.[channel.field];
    if (meta?.representation === 'percent' && channel.format?.includes('%')) {
      emit(
        'format.percent-scale',
        '/encoding',
        'Percent values are already 0–100; a percent formatter multiplies them by 100. Choose a number format or supply proportions.',
        'author',
      );
    }
  }
  const colors = spec.encoding.color;
  if (colors && 'field' in colors && colors.type === 'nominal') {
    const count = new Set(spec.data.map((row) => row[colors.field])).size;
    if (count > 6)
      emit(
        'color.crowded',
        '/encoding/color',
        `${count} series compete for color. Highlight an authored focus or use small multiples.`,
        'author',
      );
  }
  const background = layout.theme.colors.background;
  if (!isOpaqueColor(background)) {
    emit(
      'contrast.unknown-background',
      '/theme/colors/background',
      'Contrast cannot be verified against a transparent background. Supply the host surface color for a check.',
      spec.theme?.colors ? 'author' : 'default',
      'uncheckable',
      'info',
    );
  } else if (contrastRatio(layout.theme.colors.axis, background) < 4.5) {
    emit(
      'contrast.axis',
      '/theme/colors/axis',
      'Axis text contrast is below 4.5:1 against the resolved background.',
      spec.theme?.colors ? 'author' : 'default',
    );
  }
  const labels = layout.marks.flatMap((mark) =>
    'label' in mark && mark.label?.visible ? [computeLabelBounds(mark.label)] : [],
  );
  let collision = false;
  for (let i = 0; i < labels.length && !collision; i++) {
    for (let j = i + 1; j < labels.length; j++) {
      const a = labels[i];
      const b = labels[j];
      if (
        a.x < b.x + b.width &&
        a.x + a.width > b.x &&
        a.y < b.y + b.height &&
        a.y + a.height > b.y
      ) {
        collision = true;
        break;
      }
    }
  }
  if (collision)
    emit(
      'labels.collision',
      '/labels',
      'Visible data labels overlap at this viewport. Increase space or reduce label density.',
      spec.labels ? 'author' : 'default',
    );
  if (
    spec.labels &&
    typeof spec.labels === 'object' &&
    spec.labels.density === 'all' &&
    layout.marks.some((mark) => 'label' in mark && mark.label && !mark.label.visible)
  ) {
    emit(
      'labels.hidden',
      '/labels',
      'Some requested labels cannot fit at this viewport. Inspect the data view or give the figure more room.',
      'author',
    );
  }
  const exhaustedNotes = noteCapacityDiagnostic(layout);
  if (exhaustedNotes) diagnostics.push(exhaustedNotes);
  else if (layout.endpointLabels?.entries.length && layout.area.width < MIN_CHART_WIDTH)
    emit(
      'endpoint-labels.constrained',
      '/endpointLabels',
      'Endpoint columns leave less than the minimum usable plot width. Increase the figure width, shorten endpoint text, disable one endpoint column, or enable an identification fallback.',
      spec.endpointLabels !== undefined ? 'author' : 'default',
    );
  else if (layout.area.width < 80 || layout.area.height < 80)
    emit(
      'layout.constrained',
      '/chromeLayout',
      'Essential chart content has less than 80px of plotting space. Grow the figure or simplify its composition.',
      spec.chromeLayout ? 'author' : 'default',
    );
  if (layout.theme.fonts.sizes.axisTick < 12) {
    emit(
      'type.small-axis',
      '/theme/fonts/sizes/axisTick',
      'Axis labels are smaller than the 12px editorial target.',
      spec.theme?.fonts?.sizes?.axisTick !== undefined ? 'author' : 'default',
      'failed',
      'info',
    );
    // `set` needs the parent object; `add` creates any missing theme containers.
    const precondition = patchPrecondition(spec);
    if (precondition !== undefined)
      diagnostics[diagnostics.length - 1].fix = {
        label: 'Use 12px axis labels',
        precondition,
        changes: [
          {
            op: spec.theme?.fonts?.sizes ? 'set' : 'add',
            path: '/theme/fonts/sizes/axisTick',
            value: 12,
          },
        ],
      };
  }
  diagnostics.push(
    ...outsideDomainDiagnostics(spec, layout),
    ...stackedAreaDiagnostics(spec, layout),
    ...unplacedAnnotationDiagnostics(spec, layout),
  );
  return diagnostics;
}
