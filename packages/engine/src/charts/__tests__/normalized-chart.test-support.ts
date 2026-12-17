/**
 * The defaults `normalizeSpec` writes into a chart that authors none of these
 * fields, for suites that hand-build a `NormalizedChartSpec`.
 */
import type { NormalizedChartSpec } from '../../compiler/types';

/** Normalized values for the fields a hand-built chart fixture does not author. */
export const NORMALIZED_CHART_DEFAULTS = {
  chromeLayout: 'notes',
  autoThin: true,
  watermark: true,
  hiddenSeries: [],
  seriesStyles: {},
  highlight: [],
  display: 'full',
  userExplicit: {
    chrome: false,
    legend: false,
    endpointLabels: false,
    xAxis: false,
    yAxis: false,
    labels: false,
    animation: false,
    watermark: false,
    crosshair: false,
  },
} satisfies Partial<NormalizedChartSpec>;
