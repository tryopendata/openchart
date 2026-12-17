/**
 * The spec fields a renderer paints, found structurally. Spec validation checks
 * them for CSS injection and paint normalization resolves their expressions,
 * and both walk them through `visitPaintFields`, so the two never disagree
 * about which fields are paint. Data rows are never visited.
 */

/** Collect a visitor's arguments as one field. */
export function paintField(
  value: unknown,
  path: PaintPath,
  themeAt?: number,
  kind?: 'font',
): PaintField {
  return { value, path, kind: kind ?? 'color', themeAt };
}

/** A field's location from the spec root, as JSON Pointer segments. */
export type PaintPath = readonly (string | number)[];

/** One visited field, as a value. Font stacks are pasted into CSS text, so they are checked but never painted. */
export interface PaintField {
  value: unknown;
  path: PaintPath;
  kind: 'color' | 'font';
  /** For a theme leaf, the index in `path` where the theme object starts. */
  themeAt?: number;
}

/**
 * Receives each field positionally, which keeps the walk small in every bundle
 * that validates specs. `themeAt` is set for theme leaves.
 */
export type PaintFieldVisitor = (
  value: unknown,
  path: PaintPath,
  themeAt?: number,
  kind?: 'font',
) => void;

type SpecRecord = Record<string, unknown>;

/** One walk's visitor and the containers it is inside of. */
interface Walk {
  readonly visit: PaintFieldVisitor;
  readonly inside: Set<object>;
  /** Set when a container held itself, directly or through its children. */
  cyclic: boolean;
}

function startWalk(visit: PaintFieldVisitor): Walk {
  return { visit, inside: new Set(), cyclic: false };
}

/**
 * Walk into `node` with `body` unless the walk is already inside it. A spec
 * that contains itself would otherwise recurse until the stack overflows,
 * before validation could report the circular reference at its path.
 */
function enter(node: object, walk: Walk, body: () => void): void {
  if (walk.inside.has(node)) {
    walk.cyclic = true;
    return;
  }
  walk.inside.add(node);
  body();
  walk.inside.delete(node);
}

/** Keys whose string values a renderer writes into a fill, stroke or CSS color. */
const PAINT_KEYS: readonly string[] = ['fill', 'stroke', 'color', 'background', 'labelColor'];

/** Spec sections whose paint keys are found by walking the whole section. */
const STYLE_SECTIONS = ['mark', 'annotations', 'chrome', 'labels', 'endpointLabels'] as const;

/** Encoding channels whose value, conditions and scale range are colors. */
const COLOR_CHANNELS: readonly string[] = ['color', 'nodeColor', 'edgeColor'];

/** True for a plain object, the only kind of node whose keys are walked. */
export function isRecord(value: unknown): value is SpecRecord {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** The value at `path` under `root`, or undefined when the path leaves the tree. */
export function valueAt(root: unknown, path: PaintPath): unknown {
  let node = root;
  for (const segment of path) {
    if (!node || typeof node !== 'object') return undefined;
    node = (node as Record<string | number, unknown>)[segment];
  }
  return node;
}

/** Visit every leaf of a subtree whose values are all colors (palettes, light/dark pairs). */
function visitColorTree(node: unknown, path: PaintPath, walk: Walk, themeAt?: number): void {
  if (Array.isArray(node)) {
    enter(node, walk, () => {
      for (const [index, item] of node.entries())
        visitColorTree(item, [...path, index], walk, themeAt);
    });
  } else if (isRecord(node)) {
    enter(node, walk, () => {
      for (const [key, value] of Object.entries(node))
        visitColorTree(value, [...path, key], walk, themeAt);
    });
  } else {
    walk.visit(node, path, themeAt);
  }
}

/** Visit strings held directly under a paint key anywhere in a style subtree, gradient stops included. */
function visitStyleTree(node: unknown, path: PaintPath, walk: Walk): void {
  if (Array.isArray(node)) {
    enter(node, walk, () => {
      for (const [index, item] of node.entries()) visitStyleTree(item, [...path, index], walk);
    });
    return;
  }
  if (!isRecord(node)) return;
  enter(node, walk, () => {
    for (const [key, value] of Object.entries(node)) {
      if (typeof value === 'string') {
        if (PAINT_KEYS.includes(key)) walk.visit(value, [...path, key]);
      } else {
        visitStyleTree(value, [...path, key], walk);
      }
    }
  });
}

/** Visit a color channel's constant value, condition values and scale range. */
function visitColorChannel(channel: SpecRecord, path: PaintPath, { visit }: Walk): void {
  visit(channel.value, [...path, 'value']);
  const { condition, scale } = channel;
  if (Array.isArray(condition)) {
    condition.forEach((entry, index) => {
      if (isRecord(entry)) visit(entry.value, [...path, 'condition', index, 'value']);
    });
  } else if (isRecord(condition)) {
    visit(condition.value, [...path, 'condition', 'value']);
  }
  if (isRecord(scale) && Array.isArray(scale.range)) {
    scale.range.forEach((entry, index) => {
      visit(entry, [...path, 'scale', 'range', index]);
    });
  }
}

/** Visit one encoding channel: paint keys inside it (axis label colors, gradients), plus color values when it is a color channel. */
function visitChannel(name: string, channel: unknown, path: PaintPath, walk: Walk): void {
  visitStyleTree(channel, path, walk);
  if (COLOR_CHANNELS.includes(name) && isRecord(channel)) visitColorChannel(channel, path, walk);
}

function visitThemeFields(theme: SpecRecord, path: PaintPath, walk: Walk): void {
  const themeAt = path.length;
  const { colors, chrome, rule, fonts } = theme;
  if (isRecord(colors)) {
    for (const [key, value] of Object.entries(colors)) {
      // A ramp name, not a color.
      if (key === 'defaultSequential') continue;
      visitColorTree(value, [...path, 'colors', key], walk, themeAt);
    }
  } else {
    visitColorTree(colors, [...path, 'colors'], walk, themeAt);
  }
  if (isRecord(chrome)) {
    for (const [element, style] of Object.entries(chrome)) {
      if (isRecord(style))
        visitColorTree(style.color, [...path, 'chrome', element, 'color'], walk, themeAt);
    }
  }
  if (isRecord(rule)) visitColorTree(rule.color, [...path, 'rule', 'color'], walk, themeAt);
  if (isRecord(fonts)) {
    for (const key of ['family', 'mono'])
      walk.visit(fonts[key], [...path, 'fonts', key], themeAt, 'font');
  }
}

/**
 * Visit a theme's palettes, chrome and rule colors, and the font stacks pasted
 * into CSS text. `path` locates the theme object; every field carries its index.
 *
 * @returns True when a palette, pair or chrome entry contains itself; nothing
 *   past that point was visited.
 */
export function visitThemePaintFields(
  theme: SpecRecord,
  path: PaintPath,
  visit: PaintFieldVisitor,
): boolean {
  const walk = startWalk(visit);
  visitThemeFields(theme, path, walk);
  return walk.cyclic;
}

/** Visit table column bar, sparkline, heatmap palette and category colors. */
function visitTableColumns(columns: unknown[], path: PaintPath, walk: Walk): void {
  columns.forEach((column, index) => {
    if (!isRecord(column)) return;
    const at = [...path, index];
    const { bar, sparkline, heatmap, categoryColors } = column;
    if (isRecord(bar)) walk.visit(bar.color, [...at, 'bar', 'color']);
    if (isRecord(sparkline)) walk.visit(sparkline.color, [...at, 'sparkline', 'color']);
    // A string palette is a ramp name; only an array lists colors.
    if (isRecord(heatmap) && Array.isArray(heatmap.palette))
      visitColorTree(heatmap.palette, [...at, 'heatmap', 'palette'], walk);
    if (isRecord(categoryColors)) visitColorTree(categoryColors, [...at, 'categoryColors'], walk);
  });
}

/** Visit a graph node style override's fill and stroke. */
function visitNodeStyle(style: unknown, path: PaintPath, { visit }: Walk): void {
  if (!isRecord(style)) return;
  visit(style.fill, [...path, 'fill']);
  visit(style.stroke, [...path, 'stroke']);
}

/** Visit graph per-node overrides and the seed node style. */
function visitGraphStyles(spec: SpecRecord, path: PaintPath, walk: Walk): void {
  if (isRecord(spec.nodeOverrides)) {
    for (const [id, style] of Object.entries(spec.nodeOverrides))
      visitNodeStyle(style, [...path, 'nodeOverrides', id], walk);
  }
  if (isRecord(spec.seedNode))
    visitNodeStyle(spec.seedNode.style, [...path, 'seedNode', 'style'], walk);
}

/** Visit responsive overrides and layer children, which repeat the spec's own color fields. */
function visitNestedSpecs(spec: SpecRecord, path: PaintPath, walk: Walk): void {
  if (isRecord(spec.overrides)) {
    for (const [breakpoint, override] of Object.entries(spec.overrides)) {
      if (isRecord(override)) visitSpec(override, [...path, 'overrides', breakpoint], walk);
    }
  }
  if (Array.isArray(spec.layer)) {
    spec.layer.forEach((child, index) => {
      if (isRecord(child)) visitSpec(child, [...path, 'layer', index], walk);
    });
  }
}

/** Visit every paint field of one spec object of any kind. */
function visitSpec(spec: SpecRecord, path: PaintPath, walk: Walk): void {
  enter(spec, walk, () => {
    for (const section of STYLE_SECTIONS) visitStyleTree(spec[section], [...path, section], walk);
    if (isRecord(spec.encoding)) {
      for (const [name, channel] of Object.entries(spec.encoding))
        visitChannel(name, channel, [...path, 'encoding', name], walk);
    }
    if (isRecord(spec.theme)) visitThemeFields(spec.theme, [...path, 'theme'], walk);
    if (Array.isArray(spec.columns)) visitTableColumns(spec.columns, [...path, 'columns'], walk);
    visitGraphStyles(spec, path, walk);
    // Tile map category colors; no other spec kind has a top-level `colors`.
    if (isRecord(spec.colors)) visitColorTree(spec.colors, [...path, 'colors'], walk);
    // Geo map overlay layers hold their channels inline next to their own data rows.
    if (isRecord(spec.points))
      visitChannel('color', spec.points.color, [...path, 'points', 'color'], walk);
    if (isRecord(spec.lines))
      visitChannel('color', spec.lines.color, [...path, 'lines', 'color'], walk);
    visitNestedSpecs(spec, path, walk);
  });
}

/**
 * Visit every field of a spec that a renderer paints or pastes into CSS:
 * marks, encodings (constant values, conditions, color scale ranges, axis label
 * colors), annotations, chrome, labels, endpoint labels, theme palettes and
 * fonts, table columns, graph node styles, tile map colors, geo map points and
 * lines, responsive overrides and layer children. Values are reported as found,
 * of any type; a field may be visited more than once.
 *
 * @returns True when the spec contains itself through a walked field, such as
 *   a layer listing its own parent. The walk stops at the repeated container,
 *   so it ends, and validation reports the cycle at its path.
 */
export function visitPaintFields(spec: Record<string, unknown>, visit: PaintFieldVisitor): boolean {
  const walk = startWalk(visit);
  visitSpec(spec, [], walk);
  return walk.cyclic;
}
