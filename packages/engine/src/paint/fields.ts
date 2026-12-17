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
function visitColorTree(
  node: unknown,
  path: PaintPath,
  visit: PaintFieldVisitor,
  themeAt?: number,
): void {
  if (Array.isArray(node)) {
    for (const [index, item] of node.entries())
      visitColorTree(item, [...path, index], visit, themeAt);
  } else if (isRecord(node)) {
    for (const [key, value] of Object.entries(node))
      visitColorTree(value, [...path, key], visit, themeAt);
  } else {
    visit(node, path, themeAt);
  }
}

/** Visit strings held directly under a paint key anywhere in a style subtree, gradient stops included. */
function visitStyleTree(node: unknown, path: PaintPath, visit: PaintFieldVisitor): void {
  if (Array.isArray(node)) {
    for (const [index, item] of node.entries()) visitStyleTree(item, [...path, index], visit);
    return;
  }
  if (!isRecord(node)) return;
  for (const [key, value] of Object.entries(node)) {
    if (typeof value === 'string') {
      if (PAINT_KEYS.includes(key)) visit(value, [...path, key]);
    } else {
      visitStyleTree(value, [...path, key], visit);
    }
  }
}

/** Visit a color channel's constant value, condition values and scale range. */
function visitColorChannel(channel: SpecRecord, path: PaintPath, visit: PaintFieldVisitor): void {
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
function visitChannel(
  name: string,
  channel: unknown,
  path: PaintPath,
  visit: PaintFieldVisitor,
): void {
  visitStyleTree(channel, path, visit);
  if (COLOR_CHANNELS.includes(name) && isRecord(channel)) visitColorChannel(channel, path, visit);
}

/**
 * Visit a theme's palettes, chrome and rule colors, and the font stacks pasted
 * into CSS text. `path` locates the theme object; every field carries its index.
 */
export function visitThemePaintFields(
  theme: SpecRecord,
  path: PaintPath,
  visit: PaintFieldVisitor,
): void {
  const themeAt = path.length;
  const { colors, chrome, rule, fonts } = theme;
  if (isRecord(colors)) {
    for (const [key, value] of Object.entries(colors)) {
      // A ramp name, not a color.
      if (key === 'defaultSequential') continue;
      visitColorTree(value, [...path, 'colors', key], visit, themeAt);
    }
  } else {
    visitColorTree(colors, [...path, 'colors'], visit, themeAt);
  }
  if (isRecord(chrome)) {
    for (const [element, style] of Object.entries(chrome)) {
      if (isRecord(style))
        visitColorTree(style.color, [...path, 'chrome', element, 'color'], visit, themeAt);
    }
  }
  if (isRecord(rule)) visitColorTree(rule.color, [...path, 'rule', 'color'], visit, themeAt);
  if (isRecord(fonts)) {
    for (const key of ['family', 'mono'])
      visit(fonts[key], [...path, 'fonts', key], themeAt, 'font');
  }
}

/** Visit table column bar, sparkline, heatmap palette and category colors. */
function visitTableColumns(columns: unknown[], path: PaintPath, visit: PaintFieldVisitor): void {
  columns.forEach((column, index) => {
    if (!isRecord(column)) return;
    const at = [...path, index];
    const { bar, sparkline, heatmap, categoryColors } = column;
    if (isRecord(bar)) visit(bar.color, [...at, 'bar', 'color']);
    if (isRecord(sparkline)) visit(sparkline.color, [...at, 'sparkline', 'color']);
    // A string palette is a ramp name; only an array lists colors.
    if (isRecord(heatmap) && Array.isArray(heatmap.palette))
      visitColorTree(heatmap.palette, [...at, 'heatmap', 'palette'], visit);
    if (isRecord(categoryColors)) visitColorTree(categoryColors, [...at, 'categoryColors'], visit);
  });
}

/** Visit a graph node style override's fill and stroke. */
function visitNodeStyle(style: unknown, path: PaintPath, visit: PaintFieldVisitor): void {
  if (!isRecord(style)) return;
  visit(style.fill, [...path, 'fill']);
  visit(style.stroke, [...path, 'stroke']);
}

/** Visit graph per-node overrides and the seed node style. */
function visitGraphStyles(spec: SpecRecord, path: PaintPath, visit: PaintFieldVisitor): void {
  if (isRecord(spec.nodeOverrides)) {
    for (const [id, style] of Object.entries(spec.nodeOverrides))
      visitNodeStyle(style, [...path, 'nodeOverrides', id], visit);
  }
  if (isRecord(spec.seedNode))
    visitNodeStyle(spec.seedNode.style, [...path, 'seedNode', 'style'], visit);
}

/** Visit responsive overrides and layer children, which repeat the spec's own color fields. */
function visitNestedSpecs(spec: SpecRecord, path: PaintPath, visit: PaintFieldVisitor): void {
  if (isRecord(spec.overrides)) {
    for (const [breakpoint, override] of Object.entries(spec.overrides)) {
      if (isRecord(override)) visitSpec(override, [...path, 'overrides', breakpoint], visit);
    }
  }
  if (Array.isArray(spec.layer)) {
    spec.layer.forEach((child, index) => {
      if (isRecord(child)) visitSpec(child, [...path, 'layer', index], visit);
    });
  }
}

/** Visit every paint field of one spec object of any kind. */
function visitSpec(spec: SpecRecord, path: PaintPath, visit: PaintFieldVisitor): void {
  for (const section of STYLE_SECTIONS) visitStyleTree(spec[section], [...path, section], visit);
  if (isRecord(spec.encoding)) {
    for (const [name, channel] of Object.entries(spec.encoding))
      visitChannel(name, channel, [...path, 'encoding', name], visit);
  }
  if (isRecord(spec.theme)) visitThemePaintFields(spec.theme, [...path, 'theme'], visit);
  if (Array.isArray(spec.columns)) visitTableColumns(spec.columns, [...path, 'columns'], visit);
  visitGraphStyles(spec, path, visit);
  // Tile map category colors; no other spec kind has a top-level `colors`.
  if (isRecord(spec.colors)) visitColorTree(spec.colors, [...path, 'colors'], visit);
  // Geo map overlay layers hold their channels inline next to their own data rows.
  if (isRecord(spec.points))
    visitChannel('color', spec.points.color, [...path, 'points', 'color'], visit);
  if (isRecord(spec.lines))
    visitChannel('color', spec.lines.color, [...path, 'lines', 'color'], visit);
  visitNestedSpecs(spec, path, visit);
}

/**
 * Visit every field of a spec that a renderer paints or pastes into CSS:
 * marks, encodings (constant values, conditions, color scale ranges, axis label
 * colors), annotations, chrome, labels, endpoint labels, theme palettes and
 * fonts, table columns, graph node styles, tile map colors, geo map points and
 * lines, responsive overrides and layer children. Values are reported as found,
 * of any type; a field may be visited more than once.
 */
export function visitPaintFields(spec: Record<string, unknown>, visit: PaintFieldVisitor): void {
  visitSpec(spec, [], visit);
}
