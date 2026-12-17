/**
 * Checks the review palette and typography against the built public compilers.
 * @throws {AssertionError} When a role, series assignment or contrast check fails.
 */
import assert from 'node:assert/strict';
import { lab, rgb } from 'd3-color';
import {
  adaptTheme,
  CATEGORICAL_EXTENDED_PALETTE,
  contrastRatio,
  cssTokenDefault,
  resolveTheme,
  simulateColorBlindness,
} from '../../../packages/core/dist/index.js';
import { compileChart } from '../../../packages/engine/dist/index.js';
import { publicationTheme } from './publication.mjs';

const references = {
  light: {
    strokes: '0066a7 9b6d1d 0b4c39 83628d 4d5c1d 6e1957',
    fills: '2278ae b08652 06593f 987e9c 5a6725 6c345b',
    blue: 'e2eff5 b7d8ea 84bbd9 509bc5 2176a9 08456e',
    extension: ['#6e9b82', '#3c1982', '#cd8219', '#8769e6', '#372d05', '#d71e5f'],
    neutrals: ['#44444d', '#6a6a73', '#93939c'],
    eyebrow: '#0e7490',
  },
  dark: {
    strokes: '75c2f2 fecf7e 1f9a7c f8d6fa 9bb272 af639d',
    fills: '67b6e7 fcc48e 449171 eacff5 9aa35d a16691',
    blue: 'd4e9f5 afd6ee 84bbdb 5095be 367da9 1d6591',
    extension: ['#9bd2b4', '#644bb9', '#cd7d0f', '#af7dff', '#736437', '#c896af'],
    neutrals: ['#bcbcc5', '#888891', '#5e5e67'],
    eyebrow: '#06b6d4',
  },
};

function composite(ink, surface) {
  const foreground = rgb(ink);
  const background = rgb(surface);
  const channels = ['r', 'g', 'b'].map((key) =>
    Math.round(foreground[key] * foreground.opacity + background[key] * (1 - foreground.opacity)),
  );
  return rgb(...channels).formatHex();
}

function contrast(ink, surface) {
  return contrastRatio(composite(ink, surface), surface);
}

/** Nearest CIE76 separation after Machado simulation, retaining the colliding slot numbers. */
function nearest(colors, vision) {
  const samples = colors.map((color) =>
    lab(vision === 'normal' ? color : simulateColorBlindness(color, vision)),
  );
  let distance = Infinity;
  let pair;
  for (const [i, first] of samples.entries()) {
    for (let j = i + 1; j < samples.length; j++) {
      const second = samples[j];
      const delta = Math.hypot(first.l - second.l, first.a - second.a, first.b - second.b);
      if (delta >= distance) continue;
      distance = delta;
      pair = [i + 1, j + 1];
    }
  }
  return { distance, pair };
}

function screen(label, colors, surface, enforce = true) {
  const ratios = colors.map((ink) => contrast(ink, surface));
  const minimum = Math.min(...ratios);
  const distances = {};
  for (const vision of ['normal', 'protanopia', 'deuteranopia', 'tritanopia', 'achromatopsia']) {
    const { distance, pair } = nearest(colors, vision);
    distances[vision] = `${distance.toFixed(2)} (${pair.join('/')})`;
    if (enforce && vision !== 'achromatopsia') {
      assert.ok(
        distance >= 15,
        `${label} ${vision} slots ${pair.join('/')} separated by ${distance}`,
      );
    }
  }
  if (enforce) assert.ok(minimum >= 3, `${label} minimum contrast ${minimum} on ${surface}`);
  console.log(label, { minimum: minimum.toFixed(2), ...distances });
}

/** Exercise the actual assignment, including category names, non-color cues and the key. */
function assignment(options, mark, expected, color = {}) {
  const warnings = [];
  const series = Array.from('ABCDEFGHIJKLM'.slice(0, expected.length));
  const spec = {
    mark,
    data: series.map((name, index) => ({ group: 'All', series: name, value: index + 1 })),
    encoding: {
      x: { field: 'group', type: 'nominal' },
      y: { field: 'value', type: 'quantitative', stack: null },
      color: { field: 'series', type: 'nominal', ...color },
    },
  };
  const layout = compileChart(spec, { ...options, onWarn: (message) => warnings.push(message) });
  const key = series.map((name, i) => [name, expected[i]]);
  assert.deepEqual(
    layout.legend.entries.map(({ label, color }) => [label, color]),
    key,
  );
  assert.deepEqual(
    layout.marks.map(({ seriesKey, fill }) => [seriesKey, fill]),
    key,
  );
  assert.deepEqual(
    layout.marks.map((item) => item.aria.label),
    series.map((name, i) =>
      mark === 'bar'
        ? `All, ${name}: ${i + 1}`
        : `Data point: group=All, value=${i + 1}, series=${name}`,
    ),
  );
  return warnings;
}

function checkAssignments(options, mark, palette, colors, mode) {
  const { extension, neutrals } = references[mode];
  const surface = colors.neutral.surface;
  const label = `${mode} ${mark}`;
  screen(label, palette, surface);
  assert.deepEqual(assignment(options, mark, palette), []);
  const extended = [...palette, ...CATEGORICAL_EXTENDED_PALETTE];
  screen(`${label} current overflow`, extended, surface, false);
  assert.equal(new Set(extended).size, extended.length, `${label} repeats a slot before cycling`);
  const warnings = assignment(options, mark, [...extended, extended[6]]);
  assert.match(warnings.join('\n'), /13 categories.*extended ramp.*direct-label/);

  // The engine owns the overflow and accent-neutral ramps. Trial them as explicit
  // ranges so the six-slot theme still exercises the real overflow warning.
  const neutral =
    mode === 'dark' ? ['#a1a1aa', '#71717a', '#52525b'] : ['#52525b', '#71717a', '#a1a1aa'];
  const low = { ...options, theme: { ...options.theme, seriesStrategy: 'accent-neutral' } };
  assert.deepEqual(assignment(low, mark, [palette[0], ...neutral]), []);
  screen(`${label} current neutrals`, [palette[0], ...neutral], surface, false);
  for (const range of [
    [...palette, ...extension],
    [palette[0], ...neutrals],
  ]) {
    screen(`${label} proposed ${range.length}`, range, surface);
    assert.deepEqual(assignment(low, mark, range, { scale: { range } }), []);
  }
  const muted = [colors.muted, palette[1], colors.muted];
  assert.deepEqual(assignment(options, mark, muted, { highlight: ['B'] }), []);
  screen(`${label} muted`, [...palette, colors.muted], surface, false);
  screen(`${label} muted at 3:1`, [...palette, neutrals[2]], surface, false);
}

function checkTypography(theme, mode) {
  const { fonts, chrome, spacing } = theme;
  const body =
    '"Inter Variable", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  assert.equal(fonts.family, body);
  assert.equal(
    chrome.title.fontFamily,
    `"Schibsted Grotesk Variable", "Schibsted Grotesk", ${body}`,
  );
  assert.equal(chrome.title.letterSpacing, undefined);
  assert.equal(cssTokenDefault('--oc-title-tracking', mode), '-0.022em');
  assert.deepEqual(
    [chrome.title.fontSize, chrome.title.fontWeight, chrome.title.lineHeight],
    [26, 700, 1.15],
  );
  assert.deepEqual(
    [chrome.subtitle.fontSize, chrome.subtitle.fontWeight, chrome.subtitle.lineHeight],
    [15, 400, 1.45],
  );
  assert.deepEqual([fonts.sizes.axisTick, chrome.source.fontSize], [13, 12]);
  assert.deepEqual(
    [spacing.padding, spacing.chromeGap, spacing.chromeToChart, spacing.chartToFooter],
    [20, 6, 16, 12],
  );
}

function checkInk({ colors, chrome }, mode) {
  const surface = colors.neutral.surface;
  assert.ok(contrast(cssTokenDefault('--oc-focus', mode), surface) >= 3);
  const body = [colors.text, colors.axis, colors.positive, colors.negative, colors.neutral.secondary];
  body.push(colors.annotationLabel, colors.annotationText, colors.annotationMuted);
  body.push(chrome.eyebrow.color, chrome.subtitle.color, chrome.source.color);
  for (const color of body) assert.ok(contrast(color, surface) >= 4.5, `${color} on ${surface}`);
  for (const color of [colors.annotationLeader, colors.annotationRule, colors.categorical[0]]) {
    assert.ok(contrast(color, surface) >= 3, `${color} on ${surface}`);
  }
  assert.equal(chrome.eyebrow.color, references[mode].eyebrow);
}

function reportSurfaces({ colors, chrome }, mode) {
  const token = (name) => cssTokenDefault(`--oc-${name}`, mode);
  const surface = colors.neutral.surface;
  const fills = colors.categoricalFill;
  const focus = token('focus');
  screen(`${mode} sign`, [colors.positive, colors.negative], surface, false);
  const roles = { ...colors, focus, accent: token('accent'), eyebrow: chrome.eyebrow.color };
  const ratios = Object.entries(roles).filter(
    ([name, ink]) =>
      name !== 'defaultSequential' && typeof ink === 'string' && rgb(ink).displayable(),
  );
  const tooltip = fills.map((ink) =>
    contrast(token('tooltip-text'), composite(token('tooltip-bg'), ink)),
  );
  assert.ok(Math.min(...tooltip) >= 4.5, `${mode} tooltip over data`);
  console.log(mode, 'tooltip minimum', Math.min(...tooltip).toFixed(2));
  console.log(
    mode,
    'on canvas',
    Object.fromEntries(ratios.map(([role, ink]) => [role, contrast(ink, surface).toFixed(2)])),
  );
  console.log(
    mode,
    'focus on fills',
    fills.map((fill) => contrast(focus, fill).toFixed(2)),
  );
}

function checkMode(mode) {
  const darkMode = mode === 'dark';
  const theme = publicationTheme(darkMode);
  assert.equal(theme.spacing?.chromeToChart, undefined, 'leave the gap available to automatic line guides');
  const resolved = darkMode ? adaptTheme(resolveTheme(theme)) : resolveTheme(theme);
  const { colors } = resolved;
  const reference = references[mode];
  const options = { width: 960, height: 480, darkMode, theme };
  checkTypography(resolved, mode);
  checkAssignments(options, 'point', colors.categorical, colors, mode);
  checkAssignments(options, 'bar', colors.categoricalFill, colors, mode);
  const hexes = (slots) => slots.split(' ').map((hex) => `#${hex}`);
  assert.deepEqual(colors.categorical, hexes(reference.strokes));
  assert.deepEqual(colors.categoricalFill, hexes(reference.fills));
  assert.equal(colors.defaultSequential, 'blue');
  const ramp = colors.sequential.blue;
  assert.deepEqual(ramp, hexes(reference.blue));
  const luminanceOrder = ramp.map((color) => contrast(color, '#ffffff'));
  assert.deepEqual(
    luminanceOrder,
    [...luminanceOrder].sort((a, b) => a - b),
  );
  assert.ok(contrast(ramp.at(-1), colors.neutral.surface) >= 3);
  console.log(
    mode,
    'blue on canvas',
    ramp.map((ink) => contrast(ink, colors.neutral.surface).toFixed(2)),
  );
  checkInk(resolved, mode);
  reportSurfaces(resolved, mode);
}

checkMode('light');
checkMode('dark');
