/**
 * The complete shape of an authored `ThemeConfig`, as checks over unknown
 * input. Every leaf the type declares is listed here with its kind and
 * bounds, so a source can be checked before it is merged with any other.
 *
 * The checks are built on first use: core ships as one internal bundle, and
 * module-level construction would survive in every consumer of it.
 */

import { isSafeLogoSource } from '../../layout/logo-source';
import type { Bounds } from './bounds';
import { FONT_SIZE, FONT_WEIGHT, LINE_HEIGHT, LOGO_SIZE, SPACE } from './bounds';
import { type Check, isRecord, leaf, list, nullable, REJECT, record, recordOf } from './shape';
import { authoredColorProblem, authoredFontProblem, numberProblem } from './values';

const COLOR_HINT = 'Use a color such as "#1b7fa3", "rgb(27 127 163)" or var(--brand, #1b7fa3).';

/** Color leaves of the `colors` object that hold one TokenValue each. */
const COLOR_FIELDS = [
  'hairline',
  'background',
  'text',
  'gridline',
  'gridlineZero',
  'axis',
  'muted',
  'annotationFill',
  'annotationText',
  'annotationLabel',
  'annotationMuted',
  'annotationLeader',
  'annotationRule',
  'annotationRangeFill',
  'annotationMarkerFill',
  'annotationPlate',
  'mapNoDataFill',
  'mapNoDataHatch',
  'mapInteriorBorder',
  'mapOutlineBorder',
  'positive',
  'negative',
];
const FONT_SIZE_FIELDS = [
  'title',
  'subtitle',
  'body',
  'small',
  'axisTick',
  'metricLabel',
  'metricValue',
  'endpointLabel',
  'endpointValue',
];
const FONT_WEIGHT_FIELDS = ['normal', 'medium', 'semibold', 'bold'];
const SPACING_FIELDS = [
  'padding',
  'chromeGap',
  'chromeToChart',
  'chartToFooter',
  'axisMargin',
  'xAxisHeight',
  'xAxisLabelPadding',
  'endpointEntryGap',
  'endpointValueGap',
  'endpointColumnGap',
];
const CHROME_ELEMENTS = ['eyebrow', 'title', 'subtitle', 'source', 'byline', 'footer'];

const text = /* @__PURE__ */ leaf(
  (value) => (typeof value === 'string' ? undefined : 'must be a string'),
  'Use a string.',
);

function number(bounds: Bounds, hint: string): Check {
  return leaf((value) => numberProblem(value, bounds), hint);
}

function oneOf(...options: string[]): Check {
  return leaf(
    (value) =>
      typeof value === 'string' && options.includes(value)
        ? undefined
        : `must be ${options.join(', ')}`,
    `Use ${options.join(', ')}, or omit it.`,
  );
}

function fieldsOf(keys: readonly string[], check: Check): Record<string, Check> {
  return Object.fromEntries(keys.map((key) => [key, check]));
}

/** Accept a check's result only when it reported nothing, so a pair is replaced whole or not at all. */
function atomic(check: Check): Check {
  return (value, at, context) => {
    const before = context.issues.length;
    const checked = check(value, at, context);
    return context.issues.length > before ? REJECT : checked;
  };
}

/** A plain color or a `{ light, dark }` pair of colors. */
function tokenValueCheck(): Check {
  const color = leaf(authoredColorProblem, COLOR_HINT);
  const pair = atomic(record({ light: color, dark: color }, ['light', 'dark']));
  const neither = leaf(
    () => 'must be a color string or a { light, dark } pair',
    COLOR_HINT,
    'INVALID_TYPE',
  );
  return (value, at, context) => {
    if (typeof value === 'string') return color(value, at, context);
    return isRecord(value) ? pair(value, at, context) : neither(value, at, context);
  };
}

/** `colors`: the categorical shorthand array or the full object. */
function colorsCheck(tokenValue: Check): Check {
  const palette = list(tokenValue);
  const object = record({
    categorical: palette,
    categoricalFill: palette,
    sequential: recordOf(palette),
    diverging: recordOf(palette),
    defaultSequential: text,
    ...fieldsOf(COLOR_FIELDS, tokenValue),
  });
  return (value, at, context) =>
    Array.isArray(value) ? palette(value, at, context) : object(value, at, context);
}

function logoCheck(): Check {
  const size = number(LOGO_SIZE, 'Use a number of pixels greater than zero.');
  const src = leaf(
    (value) =>
      typeof value === 'string' && isSafeLogoSource(value)
        ? undefined
        : 'must be a PNG or SVG data URL',
    'Use a data:image/png;base64 or data:image/svg+xml URL.',
  );
  const position = oneOf('top-left', 'top-right', 'bottom-left', 'bottom-right');
  return record({ src, height: size, width: size, position, alt: text }, ['src', 'height']);
}

function buildThemeCheck(): Check {
  const tokenValue = tokenValueCheck();
  const font = leaf(
    authoredFontProblem,
    'Use a font stack such as "Inter, system-ui, sans-serif".',
  );
  const pixels = number(FONT_SIZE, 'Use a font size in pixels from 1 to 512.');
  const weight = number(FONT_WEIGHT, 'Use a font weight such as 400 or 600.');
  const space = number(SPACE, 'Use a non-negative number of pixels, such as 0 or 12.');
  const chromeStyle = record({
    fontFamily: font,
    align: oneOf('left', 'center', 'right'),
    prefix: text,
    color: tokenValue,
    fontSize: pixels,
    fontWeight: weight,
    lineHeight: number(LINE_HEIGHT, 'Use a line height multiplier such as 1.2.'),
  });
  return record({
    logo: nullable(logoCheck()),
    locale: text,
    colors: colorsCheck(tokenValue),
    fonts: record({
      family: font,
      mono: font,
      sizes: record(fieldsOf(FONT_SIZE_FIELDS, pixels)),
      weights: record(fieldsOf(FONT_WEIGHT_FIELDS, weight)),
    }),
    spacing: record(fieldsOf(SPACING_FIELDS, space)),
    borderRadius: space,
    chrome: record(fieldsOf(CHROME_ELEMENTS, chromeStyle)),
    rule: nullable(record({ color: tokenValue, width: space, thickness: space })),
    seriesStrategy: oneOf('palette', 'accent-neutral'),
  });
}

let themeCheck: Check | undefined;

/** The check for one authored theme object, built once on first use. */
export function themeConfigCheck(): Check {
  themeCheck ??= buildThemeCheck();
  return themeCheck;
}
