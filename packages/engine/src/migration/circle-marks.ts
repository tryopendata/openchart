/** Rewrite stemmed `circle` marks as `lollipop`, pinning the defaults the two marks don't share. */
import { getBreakpoint, HEIGHT_CRAMPED_MAX } from '@opendata-ai/openchart-core';
import { inheritLayer, type LayerScope } from '../compiler/layer-scope';
import { specFamily } from '../compiler/spec-family';
import { validateSpec } from '../compiler/validate';
import { validateSequence } from '../sequence/validate';
import { copyDocument, detachRecord, isPlainRecord, setOwn } from './document';
import { sequenceError } from './sequence-errors';
import type { MigrationOptions, MigrationResult } from './v9';

type Fields = Record<string, unknown>;
type Changes = Required<Pick<MigrationResult, 'repairs' | 'notices'>>;

/** What a chart takes from the document around it. */
interface Placement {
  path: string;
  /** Position, color and facet channels, including those inherited from parent layers. */
  scope: LayerScope;
  /** The first chart of a layer, or a chart on its own, draws the figure's x axis. */
  primary: boolean;
  display: unknown;
  width: unknown;
  height: unknown;
  /** The outermost layer's legend, which replaces the chart's own. */
  legend: unknown;
}

const BREAKPOINTS = ['compact', 'medium', 'full'] as const;

const MARK_REASON =
  'Name the stemmed mark. Generated alt text now says "Lollipop chart" instead of "Dot plot".';
const AXIS_REASON = 'A lollipop draws the x axis line by default and a circle does not.';
const LEGEND_REASON =
  'A lollipop hides a legend that repeats its categories by default and a circle shows it.';
const INVALID =
  'This mark is still a circle because the document has errors. Fix them and run the migration again.';
const MIXED_DISPLAY =
  'This mark is still a circle. The migration does not convert charts that switch between full and sparkline display. To convert it by hand, change the mark to "lollipop". In the override of each full-display breakpoint, set encoding.x.axis.domain to false if the chart has no axis settings, and legend to { show: true } if color repeats the y categories. If the chart has axis settings, add domain: false to those instead.';
const SPARKLINE_FACET =
  'This mark is still a circle. Setting the x axis line would change the spacing of faceted sparklines.';
const SHORT_CONTAINER =
  'With the added axis setting, this chart draws its x axis in containers under 200px tall, where the circle hides it. If the chart is always that short, remove the setting. If it is shown at both heights, keep the original circle, because without the setting an x axis line appears at 200px and taller.';

function record(value: unknown): Fields | undefined {
  return isPlainRecord(value) ? value : undefined;
}

/** Set a nested key on copies of its owners. The repair points at the first key that was missing. */
function pin(
  chart: Fields,
  path: string,
  keys: string[],
  value: unknown,
  reason: string,
  changes: Changes,
) {
  let owner = chart;
  for (const [depth, key] of keys.entries()) {
    const child = record(owner[key]);
    if (child && depth < keys.length - 1) {
      const copy = detachRecord(child);
      setOwn(owner, key, copy);
      owner = copy;
      continue;
    }
    const to = keys.slice(depth + 1).reduceRight<unknown>((inner, k) => ({ [k]: inner }), value);
    const at = `${path}/${keys.slice(0, depth + 1).join('/')}`;
    changes.repairs.push({ path: at, from: owner[key], to: copyDocument(to), reason });
    setOwn(owner, key, to);
    return;
  }
}

/** Each breakpoint's authored override, in a fixed order. */
function overridesOf(chart: Fields) {
  const overrides = record(chart.overrides);
  return BREAKPOINTS.map((name) => ({ name, patch: record(overrides?.[name]) ?? {} }));
}

function patchedChannel(patch: Fields, channel: string): Fields {
  return record(record(patch.encoding)?.[channel]) ?? {};
}

/** Whether some breakpoint colors the dots by the categories already named on the y axis. */
function legendRepeatsCategories(chart: Fields, { scope, legend }: Placement): boolean {
  const color = record(scope.encoding?.color);
  const y = record(scope.encoding?.y);
  // The compiler ignores a channel that only an override names.
  if (!color) return false;
  if ((legend ?? chart.legend) !== undefined || color.legend !== undefined) return false;
  return [{}, ...overridesOf(chart).map(({ patch }) => patch)].some((patch) => {
    const field = patchedChannel(patch, 'color').field ?? color.field;
    return field !== undefined && field === (patchedChannel(patch, 'y').field ?? y?.field);
  });
}

/** Whether every breakpoint the chart can be drawn at authors the x axis itself. */
function overridesAuthorAxis(chart: Fields, width: unknown): boolean {
  const active = typeof width === 'number' ? getBreakpoint(width) : undefined;
  return overridesOf(chart)
    .filter(({ name }) => active === undefined || name === active)
    .every(({ patch }) => patchedChannel(patch, 'x').axis !== undefined);
}

function migrateCircle(chart: Fields, at: Placement, changes: Changes): Fields {
  const { path, scope, primary, width, height } = at;
  const encoding = scope.encoding ?? {};
  const x = record(encoding.x) ?? {};
  const axis = record(x.axis);
  const overrides = overridesOf(chart);
  const displays = overrides.map(({ patch }) => patch.display ?? at.display);
  const sparkline = displays.includes('sparkline');
  const full = displays.some((display) => display !== 'sparkline');
  const faceted = ['facet', 'row', 'column'].some((channel) => encoding[channel] !== undefined);
  const short = typeof height === 'number' && height < HEIGHT_CRAMPED_MAX;

  // Authoring an axis or legend also asks a sparkline or a short chart to draw it.
  const defaultAxis = primary && x.axis === undefined && (faceted || (full && !short));
  const legend = full && legendRepeatsCategories(chart, at);
  if (sparkline && (defaultAxis || legend)) {
    changes.notices.push({
      path: `${path}/mark`,
      message: defaultAxis && faceted ? SPARKLINE_FACET : MIXED_DISPLAY,
    });
    return chart;
  }

  const copy = detachRecord(chart);
  const set = (keys: string[], value: unknown, reason: string) =>
    pin(copy, path, keys, value, reason, changes);
  set(typeof chart.mark === 'string' ? ['mark'] : ['mark', 'type'], 'lollipop', MARK_REASON);

  if (defaultAxis || (primary && axis && axis.domain === undefined)) {
    // A channel replaces its inherited counterpart whole, so take all of it.
    if (record(chart.encoding)?.x === undefined)
      set(
        ['encoding', 'x'],
        copyDocument({ ...x, axis: { ...axis, domain: false } }),
        `${AXIS_REASON} The other settings repeat the inherited channel.`,
      );
    else set(['encoding', 'x', 'axis', 'domain'], false, AXIS_REASON);
    const anyHeight = !faceted && typeof height !== 'number';
    if (defaultAxis && anyHeight && !overridesAuthorAxis(chart, width))
      changes.notices.push({ path: `${path}/encoding/x/axis`, message: SHORT_CONTAINER });
  } else if (primary && !axis) {
    // The base chart draws no axis, so a breakpoint that adds one carries its own setting.
    for (const { name, patch } of overrides) {
      const added = record(patchedChannel(patch, 'x').axis);
      if (added && added.domain === undefined)
        set(['overrides', name, 'encoding', 'x', 'axis', 'domain'], false, AXIS_REASON);
    }
  }
  if (legend) set(['legend'], { show: true }, LEGEND_REASON);
  return copy;
}

/** Rewrite each circle under a chart or layer, inheriting channels as the compiler does. */
function migrateNode(
  node: unknown,
  at: Omit<Placement, 'scope'> & { scope?: LayerScope; root?: Fields },
  rewrite: typeof migrateCircle,
  changes: Changes,
  ancestors: ReadonlySet<unknown> = new Set(),
): unknown {
  // The validator reports a layer that contains itself.
  if (!isPlainRecord(node) || ancestors.has(node)) return node;
  const { path, primary, root = node } = at;
  const scope = inheritLayer(at.scope, node, path);
  const display = node.display ?? at.display;

  if (Array.isArray(node.layer)) {
    const copy = detachRecord(node);
    const inside = new Set(ancestors).add(node);
    const children = node.layer.map((child, index) =>
      migrateNode(
        child,
        {
          path: `${path}/layer/${index}`,
          scope,
          root,
          primary: primary && index === 0,
          display,
          width: at.width ?? (node === root ? node.width : undefined),
          height: at.height ?? (node === root ? node.height : undefined),
          legend: root.legend,
        },
        rewrite,
        changes,
        inside,
      ),
    );
    setOwn(copy, 'layer', children);
    return copy;
  }

  const mark = record(node.mark)?.type ?? node.mark;
  if (mark !== 'circle') return node;
  const independent = record(record(root.resolve)?.scale)?.y === 'independent';
  return rewrite(
    node,
    {
      path,
      scope,
      primary,
      display: primary || independent ? (root.display ?? display) : display,
      width: node.width ?? at.width,
      height: node.height ?? at.height,
      legend: at.legend,
    },
    changes,
  );
}

function keepCircle(chart: Fields, { path }: Placement, changes: Changes): Fields {
  changes.notices.push({ path: `${path}/mark`, message: INVALID });
  return chart;
}

/**
 * Rewrite `circle` marks as `lollipop` on a copy of a chart or layer document.
 *
 * Both marks draw dots on stems. They differ in two defaults, so the copy also sets
 * `encoding.x.axis.domain: false` where the author left it out, and `legend: { show: true }`
 * where the color channel repeats the category axis. The drawing, keys, data and mark labels
 * stay the same. The mark name changes in layout metadata, `data-mark` and generated alt text.
 *
 * A circle whose drawing would change stays a circle, with a notice at its pointer. So does every
 * circle in a document that doesn't validate. A notice also flags the added axis setting on charts
 * without a fixed height, because it keeps the x axis in containers under 200px tall. Charts whose
 * breakpoints author the axis at every width they are drawn at already keep it.
 *
 * Safe to run again. Each repair holds the previous value for rollback. Other spec families and
 * companions (kind `'sequence'`) have no circle marks, so they are only validated. The
 * `stripUnknown` option has no effect here.
 */
export function migrateCircleMarks(
  input: unknown,
  options: MigrationOptions = {},
): MigrationResult {
  const copy = copyDocument(input);
  if (options?.kind === 'sequence') {
    const checked = validateSequence(copy);
    const errors = checked.ok ? [] : checked.diagnostics.map((d) => sequenceError(d, copy));
    return { spec: copy, valid: errors.length === 0, repairs: [], errors };
  }
  const changes: Changes = { repairs: [], notices: [] };
  const authored = validateSpec(copy).errors;
  const family = isPlainRecord(copy) ? specFamily(copy) : undefined;
  const start = {
    path: '',
    primary: true,
    display: undefined,
    width: undefined,
    height: undefined,
    legend: undefined,
  };
  const spec =
    family === 'chart' || family === 'layer'
      ? migrateNode(copy, start, authored.length ? keepCircle : migrateCircle, changes)
      : copy;
  const errors = changes.repairs.length ? validateSpec(spec).errors : authored;
  const report: MigrationResult = {
    spec,
    valid: errors.length === 0,
    repairs: changes.repairs,
    errors,
  };
  if (changes.notices.length) report.notices = changes.notices;
  return report;
}
