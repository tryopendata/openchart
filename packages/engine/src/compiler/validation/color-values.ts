/**
 * Rejects spec color strings and theme font stacks that could inject CSS or
 * fetch a resource once a renderer writes them into a style or paint.
 *
 * The check is a denylist rather than a color parser so modern CSS colors
 * (`oklch()`, `color-mix()`, `var()`) keep validating. The spec is walked
 * structurally: only the fields renderers paint are visited, and `data` rows
 * never are.
 */
import { jsonPointer } from '@opendata-ai/openchart-core';
import type { ValidationError } from '../types';
import { checkThemeCssNumbers } from './theme-css-numbers';

type PathSegment = string | number;
type SpecPath = readonly PathSegment[];
type SpecRecord = Record<string, unknown>;

/** How an unsafe value is described, per kind of field. */
interface CssTextRule {
  reason: string;
  suggestion: string;
}

const COLOR_RULE: CssTextRule = {
  reason: 'colors may not contain CSS declarations or resource references',
  suggestion: 'Use a color such as "#1b7fa3", "rgb(27 127 163)" or a named color.',
};

const FONT_RULE: CssTextRule = {
  reason: 'font stacks may not contain CSS declarations or resource references',
  suggestion: 'Use a font stack such as "Inter, system-ui, sans-serif".',
};

/** Characters that end a declaration, open a block, escape, start markup, a comment or an at-rule. */
const UNSAFE_CHARACTERS = /[;{}\\<>@]|\/\*/;

/** CSS functions that load a resource or run script, allowing whitespace before the paren. */
const RESOURCE_FUNCTION =
  /(?:url|src|image|image-set|-webkit-image-set|cross-fade|element|expression)\s*\(/i;

/** Keys whose string values a renderer writes into a fill, stroke or CSS color. */
const PAINT_KEYS = new Set(['fill', 'stroke', 'color', 'background', 'labelColor']);

/** Spec sections whose paint keys are found by walking the whole section. */
const STYLE_SECTIONS = ['mark', 'annotations', 'chrome', 'labels', 'endpointLabels'] as const;

/** Encoding channels whose value, conditions and scale range are colors. */
const COLOR_CHANNELS = new Set(['color', 'nodeColor', 'edgeColor']);

const PREVIEW_LENGTH = 40;

function isRecord(value: unknown): value is SpecRecord {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/**
 * A reference to a gradient, pattern or clip defined in the same document,
 * such as `url(#area-gradient)`. It fetches nothing, and the renderers emit the
 * same form for their own defs, so a spec may name one.
 */
const LOCAL_PAINT_REFERENCE = /url\(\s*(['"]?)#[A-Za-z_][\w-]*\1\s*\)/gi;

/** True when the text could add declarations or fetch a resource inside CSS. */
function containsCssInjection(text: string): boolean {
  const withoutLocalReferences = text.replace(LOCAL_PAINT_REFERENCE, '');
  return (
    UNSAFE_CHARACTERS.test(withoutLocalReferences) || RESOURCE_FUNCTION.test(withoutLocalReferences)
  );
}

/** Dotted field name for messages, e.g. `theme.colors.categorical[0]`. */
function fieldLabel(path: SpecPath): string {
  return path
    .map((segment, index) => {
      if (typeof segment === 'number') return `[${segment}]`;
      return index === 0 ? segment : `.${segment}`;
    })
    .join('');
}

/** Report `value` at `path` when it is a non-empty string the denylist rejects. */
function checkCssText(
  value: unknown,
  path: SpecPath,
  errors: ValidationError[],
  rule: CssTextRule = COLOR_RULE,
): void {
  if (typeof value !== 'string' || value === '' || !containsCssInjection(value)) return;
  const preview = value.length > PREVIEW_LENGTH ? `${value.slice(0, PREVIEW_LENGTH)}...` : value;
  errors.push({
    code: 'INVALID_VALUE',
    path: jsonPointer(...path),
    message: `${fieldLabel(path)} ${JSON.stringify(preview)} is not allowed: ${rule.reason}.`,
    suggestion: rule.suggestion,
  });
}

/** Check every string in a subtree whose values are all colors (palettes, light/dark pairs). */
function checkColorTree(node: unknown, path: SpecPath, errors: ValidationError[]): void {
  if (Array.isArray(node)) {
    for (const [index, item] of node.entries()) checkColorTree(item, [...path, index], errors);
  } else if (isRecord(node)) {
    for (const [key, value] of Object.entries(node)) checkColorTree(value, [...path, key], errors);
  } else {
    checkCssText(node, path, errors);
  }
}

/** Check strings held directly under a paint key anywhere in a style subtree, gradient stops included. */
function checkStyleTree(node: unknown, path: SpecPath, errors: ValidationError[]): void {
  if (Array.isArray(node)) {
    for (const [index, item] of node.entries()) checkStyleTree(item, [...path, index], errors);
    return;
  }
  if (!isRecord(node)) return;
  for (const [key, value] of Object.entries(node)) {
    if (typeof value === 'string') {
      if (PAINT_KEYS.has(key)) checkCssText(value, [...path, key], errors);
    } else {
      checkStyleTree(value, [...path, key], errors);
    }
  }
}

/** Check a color channel's constant value, condition values and scale range. */
function checkColorChannel(channel: SpecRecord, path: SpecPath, errors: ValidationError[]): void {
  checkCssText(channel.value, [...path, 'value'], errors);
  const { condition, scale } = channel;
  if (Array.isArray(condition)) {
    condition.forEach((entry, index) => {
      if (isRecord(entry))
        checkCssText(entry.value, [...path, 'condition', index, 'value'], errors);
    });
  } else if (isRecord(condition)) {
    checkCssText(condition.value, [...path, 'condition', 'value'], errors);
  }
  if (isRecord(scale) && Array.isArray(scale.range)) {
    scale.range.forEach((entry, index) => {
      checkCssText(entry, [...path, 'scale', 'range', index], errors);
    });
  }
}

/** Check one encoding channel: paint keys inside it (axis label colors, gradients), plus color values when it is a color channel. */
function checkChannel(
  name: string,
  channel: unknown,
  path: SpecPath,
  errors: ValidationError[],
): void {
  checkStyleTree(channel, path, errors);
  if (COLOR_CHANNELS.has(name) && isRecord(channel)) checkColorChannel(channel, path, errors);
}

/** Check every channel of an encoding block. */
function checkEncoding(encoding: SpecRecord, path: SpecPath, errors: ValidationError[]): void {
  for (const [name, channel] of Object.entries(encoding))
    checkChannel(name, channel, [...path, name], errors);
}

/** Check theme palettes, chrome and rule colors, and the font stacks pasted into CSS text. */
function checkTheme(theme: SpecRecord, path: SpecPath, errors: ValidationError[]): void {
  const { colors, chrome, rule, fonts } = theme;
  if (isRecord(colors)) {
    for (const [key, value] of Object.entries(colors)) {
      // A ramp name, not a color.
      if (key === 'defaultSequential') continue;
      checkColorTree(value, [...path, 'colors', key], errors);
    }
  } else {
    checkColorTree(colors, [...path, 'colors'], errors);
  }
  if (isRecord(chrome)) {
    for (const [element, style] of Object.entries(chrome)) {
      if (isRecord(style))
        checkColorTree(style.color, [...path, 'chrome', element, 'color'], errors);
    }
  }
  if (isRecord(rule)) checkColorTree(rule.color, [...path, 'rule', 'color'], errors);
  if (isRecord(fonts)) {
    checkCssText(fonts.family, [...path, 'fonts', 'family'], errors, FONT_RULE);
    checkCssText(fonts.mono, [...path, 'fonts', 'mono'], errors, FONT_RULE);
  }
  checkThemeCssNumbers(theme, path, errors);
}

/** Check table column bar, sparkline, heatmap palette and category colors. */
function checkTableColumns(columns: unknown[], path: SpecPath, errors: ValidationError[]): void {
  columns.forEach((column, index) => {
    if (!isRecord(column)) return;
    const columnPath = [...path, index];
    const { bar, sparkline, heatmap, categoryColors } = column;
    if (isRecord(bar)) checkCssText(bar.color, [...columnPath, 'bar', 'color'], errors);
    if (isRecord(sparkline))
      checkCssText(sparkline.color, [...columnPath, 'sparkline', 'color'], errors);
    // A string palette is a ramp name; only an array lists colors.
    if (isRecord(heatmap) && Array.isArray(heatmap.palette))
      checkColorTree(heatmap.palette, [...columnPath, 'heatmap', 'palette'], errors);
    if (isRecord(categoryColors))
      checkColorTree(categoryColors, [...columnPath, 'categoryColors'], errors);
  });
}

/** Check a graph node style override's fill and stroke. */
function checkNodeStyle(style: unknown, path: SpecPath, errors: ValidationError[]): void {
  if (!isRecord(style)) return;
  checkCssText(style.fill, [...path, 'fill'], errors);
  checkCssText(style.stroke, [...path, 'stroke'], errors);
}

/** Check graph per-node overrides and the seed node style. */
function checkGraphStyles(spec: SpecRecord, path: SpecPath, errors: ValidationError[]): void {
  if (isRecord(spec.nodeOverrides)) {
    for (const [id, style] of Object.entries(spec.nodeOverrides))
      checkNodeStyle(style, [...path, 'nodeOverrides', id], errors);
  }
  if (isRecord(spec.seedNode))
    checkNodeStyle(spec.seedNode.style, [...path, 'seedNode', 'style'], errors);
}

/** Check responsive overrides and layer children, which repeat the spec's own color fields. */
function checkNestedSpecs(spec: SpecRecord, path: SpecPath, errors: ValidationError[]): void {
  if (isRecord(spec.overrides)) {
    for (const [breakpoint, override] of Object.entries(spec.overrides)) {
      if (isRecord(override)) checkSpec(override, [...path, 'overrides', breakpoint], errors);
    }
  }
  if (Array.isArray(spec.layer)) {
    spec.layer.forEach((child, index) => {
      if (isRecord(child)) checkSpec(child, [...path, 'layer', index], errors);
    });
  }
}

/** Check every color field of one spec object of any kind. */
function checkSpec(spec: SpecRecord, path: SpecPath, errors: ValidationError[]): void {
  for (const section of STYLE_SECTIONS) checkStyleTree(spec[section], [...path, section], errors);
  if (isRecord(spec.encoding)) checkEncoding(spec.encoding, [...path, 'encoding'], errors);
  if (isRecord(spec.theme)) checkTheme(spec.theme, [...path, 'theme'], errors);
  if (Array.isArray(spec.columns)) checkTableColumns(spec.columns, [...path, 'columns'], errors);
  checkGraphStyles(spec, path, errors);
  // Tile map category colors; no other spec kind has a top-level `colors`.
  if (isRecord(spec.colors)) checkColorTree(spec.colors, [...path, 'colors'], errors);
  // Geo map overlay layers hold their channels inline next to their own data rows.
  if (isRecord(spec.points))
    checkChannel('color', spec.points.color, [...path, 'points', 'color'], errors);
  if (isRecord(spec.lines))
    checkChannel('color', spec.lines.color, [...path, 'lines', 'color'], errors);
  checkNestedSpecs(spec, path, errors);
}

/**
 * Report every spec color (and theme font stack) that could inject CSS or
 * fetch a resource, as an `INVALID_VALUE` error at its JSON Pointer.
 *
 * Covers marks, encodings (constant values, conditions, color scale ranges,
 * axis label colors), annotations, chrome, labels, endpoint labels, theme
 * palettes and fonts, table columns, graph node styles, tile map colors, geo
 * map points and lines, responsive overrides and layer children. Non-string and empty
 * values are left to the type checks.
 */
export function validateColorValues(
  spec: Record<string, unknown>,
  errors: ValidationError[],
): void {
  checkSpec(spec, [], errors);
}
