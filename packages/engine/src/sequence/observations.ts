/** Partition selected line data into drawing geometry and observations inside both axes. */
import type { DataRow, LineMark, Mark } from '@opendata-ai/openchart-core';
import { strokeDashPatterns } from '../charts/line/compute';
import type { InternalCompileOptions } from '../compile/internal-options';
import type { NormalizedChartSpec } from '../compiler/types';
import { finiteNumber } from '../data/finite-number';
import { countColorSeries, resolveSuppression } from '../legend/suppression';
import type { Selection, SequenceContext, SequenceDomains } from './types';
import { placementMarks } from './window';

/** Retain observations on either edge using the line renderer's date and number semantics. */
export function visibleRows(
  rows: DataRow[],
  context: SequenceContext,
  domains: SequenceDomains,
): DataRow[] {
  const { fields, prepared, base } = context;
  // With point: false, isolated observations have no line segment or marker.
  const plotted =
    prepared.chartSpec.markDef.point === false
      ? new Set(base.drawMarks.flatMap((mark) => (mark.type === 'line' ? mark.data : [])))
      : undefined;
  return rows.filter((row) => {
    if (plotted && !plotted.has(row)) return false;
    const raw = row[fields.x];
    const x = raw instanceof Date ? raw.getTime() : Date.parse(String(raw));
    const y = finiteNumber(row[fields.y]);
    return (
      x >= domains.x[0] &&
      x <= domains.x[1] &&
      y !== undefined &&
      y >= domains.y[0] &&
      y <= domains.y[1]
    );
  });
}

function visibleLine(mark: LineMark, visible: Set<DataRow>): LineMark {
  const keep = (_: unknown, index: number) => visible.has(mark.data[index]);
  const data = mark.data.filter(keep);
  // The SVG path must keep outside neighbors and every moveto across missing observations.
  return {
    ...mark,
    data,
    points: mark.points.filter(keep),
    pointKeys: mark.pointKeys?.filter(keep),
    dataPoints: mark.dataPoints?.filter(keep).map((point) => ({ ...point })),
    aria: data.length
      ? {
          ...mark.aria,
          label:
            mark.authoredDescription ??
            `${mark.seriesKey}: line with ${data.length} data point${data.length === 1 ? '' : 's'}`,
        }
      : { decorative: true },
  };
}

function windowMarks(
  marks: Mark[],
  visible: Set<DataRow>,
  pointKeys: Map<DataRow, string>,
): Mark[] {
  const observations: Mark[] = [];
  for (const mark of marks) {
    if (mark.type === 'line') observations.push(visibleLine(mark, visible));
    else if (mark.type === 'point') {
      // The renderer deduplicates explicit keys across series. Restore the
      // original suffix on every fresh point, including those outside the clip.
      const key = pointKeys.get(mark.data);
      if (key !== undefined) mark.key = key;
      if (visible.has(mark.data)) observations.push(mark);
    }
  }
  return observations;
}

/** Pin categorical slots from the base even when authored domains name only some series. */
function drawingSpec(
  chart: NormalizedChartSpec,
  base: NormalizedChartSpec,
  rows: DataRow[],
  colorDomain: string[],
): NormalizedChartSpec {
  const { color, strokeDash } = base.encoding;
  const encoding = { ...base.encoding, x: chart.encoding.x, y: chart.encoding.y };
  if (color && 'field' in color) {
    encoding.color = { ...color, scale: { ...color.scale, domain: colorDomain } };
  }
  if (strokeDash && 'field' in strokeDash) {
    encoding.strokeDash = {
      ...strokeDash,
      scale: { ...strokeDash.scale, domain: [...strokeDashPatterns(base).keys()] },
    };
  }
  return {
    ...base,
    encoding,
    data: rows,
    annotations: chart.annotations,
    hiddenSeries: chart.hiddenSeries,
  };
}

/** Reuse one observation window for the summary preview and the final layout. */
export function observationWindow(
  chart: NormalizedChartSpec & { endpointRows: DataRow[] },
  base: NormalizedChartSpec,
  selection: Selection,
  colorDomain: string[],
  baseMarks: Mark[],
): NonNullable<InternalCompileOptions['observationWindow']> {
  const visible = new Set(chart.endpointRows);
  const pointKeys = new Map<DataRow, string>();
  if (base.encoding.key) {
    for (const mark of baseMarks) {
      if (mark.type === 'point' && mark.key !== undefined) pointKeys.set(mark.data, mark.key);
    }
  }
  const { showEndpointLabels } = resolveSuppression(chart, {
    seriesCount: countColorSeries(chart),
    labelsHiddenByStrategy: false,
  });
  // The endpoint pass admits a lone focused series via highlight. Scope this to
  // the observation spec so it never changes the palette, line style or legend.
  const highlight =
    showEndpointLabels && !chart.highlight.length ? selection.series : chart.highlight;
  return {
    renderSpec: drawingSpec(chart, base, selection.rows, colorDomain),
    spec: {
      ...chart,
      data: chart.endpointRows,
      highlight,
      endpointLabels: showEndpointLabels ? chart.endpointLabels : false,
    },
    placementMarks,
    marks: (marks) => windowMarks(marks, visible, pointKeys),
  };
}
