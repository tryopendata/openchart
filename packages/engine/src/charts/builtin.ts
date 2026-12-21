/** Immutable default renderers for keys selected by the chart compiler. */

import { barRenderer } from './bar';
import { computeMirrorMarks } from './bar/mirror';
import { beeswarmRenderer } from './beeswarm';
import { binnedBarRenderer } from './binned-bar';
import { calendarRenderer } from './calendar';
import { columnRenderer } from './column';
import { dotRenderer } from './dot';
import { errorbarRenderer } from './errorbar';
import { areaRenderer, lineRenderer } from './line';
import { parliamentRenderer } from './parliament';
import { donutRenderer, pieRenderer } from './pie';
import { rangeRenderer } from './range';
import { rectRenderer } from './rect';
import type { ChartRenderer } from './registry';
import { ruleRenderer } from './rule';
import { scatterRenderer } from './scatter';
import { textRenderer } from './text';
import { tickRenderer } from './tick';
import { waffleRenderer } from './waffle';

/** Every key here must be reachable after spec sugar expansion. */
export const builtinRenderers = /* @__PURE__ */ Object.freeze({
  errorbar: errorbarRenderer,
  line: lineRenderer,
  area: areaRenderer,
  bar: barRenderer, // horizontal bars
  'bar:vertical': columnRenderer, // vertical bars (old 'column')
  'bar:binned': binnedBarRenderer, // histogram: rects sized from a linear x scale via x2
  'bar-mirror': computeMirrorMarks, // mirrored bars (population pyramid): halves around a gutter
  point: scatterRenderer, // old 'scatter'
  arc: pieRenderer, // old 'pie' (donut handled via innerRadius)
  'arc:donut': donutRenderer, // old 'donut'
  circle: dotRenderer, // old 'dot'
  lollipop: dotRenderer, // semantic alias for dot/circle
  beeswarm: beeswarmRenderer, // dodged distribution dots
  text: textRenderer,
  rule: ruleRenderer,
  tick: tickRenderer,
  rect: rectRenderer, // heatmap cells (band x band); see charts/rect
  range: rangeRenderer, // dumbbell / arrow / range bar (orientation resolved internally)
  waffle: waffleRenderer, // unit grid for part-to-whole counts
  calendar: calendarRenderer, // weeks x weekdays daily heatmap (no positional scales)
  parliament: parliamentRenderer, // hemicycle seat dots (no positional scales)
} satisfies Record<string, ChartRenderer>);
