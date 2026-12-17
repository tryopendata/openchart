/**
 * Entrance keyframes: every @keyframes the generated CSS emits, how JS
 * serializes and evaluates them (GIF export), and when each one's geometry and
 * opacity settle.
 *
 * Entrance timing never imports this module at runtime. It reads the settle
 * shares from `settle-fractions.generated.ts`, which
 * `scripts/generate-motion-css.mjs` derives from these stops with
 * `keyframeSettleFractions`, so ordinary mounts and cleanup timers don't carry
 * the frames, their descriptions or the interpolation helpers.
 */

/** A CSS property an entrance keyframe animates. */
export type KeyframeProperty =
  | 'opacity'
  | 'clip-path'
  | 'transform'
  | 'fill'
  | 'r'
  | 'fill-opacity'
  | 'stroke-dashoffset';

/** One property's value at a keyframe stop, in a form both CSS and JS can read. */
export type KeyframeValue =
  | { type: 'number'; value: number }
  /** clip-path: inset(top right bottom left), each in percent. */
  | { type: 'inset'; top: number; right: number; bottom: number; left: number }
  | { type: 'translateY'; value: number; unit: 'px' | 'em' }
  | { type: 'translate'; x: number; y: number }
  | { type: 'scale'; value: number }
  /** A value JS cannot interpolate (custom properties); switches discretely. */
  | { type: 'css'; css: string };

/** The values a keyframe sets at one offset. */
export interface KeyframeStop {
  /** Offset in [0, 1] (0 = from, 1 = to). */
  offset: number;
  values: Readonly<Partial<Record<KeyframeProperty, KeyframeValue>>>;
}

/** A keyframe's stops and the comment written above it in keyframes.css. */
export interface KeyframeDef {
  comment: string;
  stops: readonly KeyframeStop[];
}

const num = (value: number): KeyframeValue => ({ type: 'number', value });
const inset = (top: number, right: number, bottom: number, left: number): KeyframeValue => ({
  type: 'inset',
  top,
  right,
  bottom,
  left,
});
const translateY = (value: number, unit: 'px' | 'em' = 'px'): KeyframeValue => ({
  type: 'translateY',
  value,
  unit,
});
const translate = (x: number, y: number): KeyframeValue => ({ type: 'translate', x, y });
const scale = (value: number): KeyframeValue => ({ type: 'scale', value });
const css = (value: string): KeyframeValue => ({ type: 'css', css: value });

/** Every @keyframes in styles/keyframes.css, in emission order. */
export const KEYFRAMES = /* @__PURE__ */ (() =>
  ({
    'oc-enter-bar': {
      comment:
        'Bar entrance: clip-path reveal from the baseline (vertical columns), no fade:\na value mark is solid from its first frame. Grows bottom-to-top unless the\nrenderer stamps --oc-bar-from (a negative column grows top-to-bottom).',
      stops: [
        { offset: 0, values: { 'clip-path': css('inset(var(--oc-bar-from, 100% 0 0 0))') } },
        { offset: 1, values: { 'clip-path': inset(0, 0, 0, 0) } },
      ],
    },
    'oc-enter-bar-h': {
      comment:
        'Bar entrance: clip-path reveal from the baseline (horizontal bars), no fade.\nGrows left-to-right unless --oc-bar-from is stamped (negative bars).',
      stops: [
        { offset: 0, values: { 'clip-path': css('inset(var(--oc-bar-from, 0 100% 0 0))') } },
        { offset: 1, values: { 'clip-path': inset(0, 0, 0, 0) } },
      ],
    },
    'oc-enter-stack': {
      comment:
        'Stack entrance: one clip over the whole stack, no fade. Grows bottom-to-top\nfrom --oc-stack-from, which the renderer stamps when the baseline is not the\nbottom edge, so the clip starts collapsed on the baseline and grows both\nways from it.',
      stops: [
        { offset: 0, values: { 'clip-path': css('inset(var(--oc-stack-from, 100% 0 0 0))') } },
        { offset: 1, values: { 'clip-path': inset(0, 0, 0, 0) } },
      ],
    },
    'oc-enter-stack-h': {
      comment:
        'Horizontal stack entrance: grows left-to-right, or both ways from the\nbaseline when --oc-stack-from is stamped.',
      stops: [
        { offset: 0, values: { 'clip-path': css('inset(var(--oc-stack-from, 0 100% 0 0))') } },
        { offset: 1, values: { 'clip-path': inset(0, 0, 0, 0) } },
      ],
    },
    'oc-enter-line': {
      comment:
        'Line/area entrance: clip-path reveal left-to-right + fade in.\nLines draw in following reading direction with a soft lead-in.',
      stops: [
        { offset: 0, values: { 'clip-path': inset(0, 100, 0, 0), opacity: num(0) } },
        { offset: 0.15, values: { opacity: num(1) } },
        { offset: 1, values: { 'clip-path': inset(0, 0, 0, 0), opacity: num(1) } },
      ],
    },
    'oc-enter-point': {
      comment: 'Point/arc entrance: scale up + fade in from center',
      stops: [
        { offset: 0, values: { opacity: num(0), transform: scale(0.3) } },
        { offset: 1, values: { opacity: num(1), transform: scale(1) } },
      ],
    },
    'oc-enter-map-fill': {
      comment:
        'Map feature entrance: fade in while transitioning fill from a neutral base\nto the data-driven color stored in --oc-feature-fill. The target opacity is\n--oc-feature-target-opacity (default 1) so features under a focus dim\nanimate straight to their dimmed rest opacity instead of hitting 1 and then\nsnapping down when the dim is applied post-animation.\nNon-interpolable fills (the url(#pattern) hatch on no-data features) do not\ntransition: the browser holds the neutral and flips to the pattern when the\neased progress passes 50%, so those features fade in rather than\ncross-fade.',
      stops: [
        { offset: 0, values: { fill: css('var(--_oc-secondary)'), opacity: num(0) } },
        {
          offset: 1,
          values: {
            fill: css('var(--oc-feature-fill)'),
            opacity: css('var(--oc-feature-target-opacity, 1)'),
          },
        },
      ],
    },
    'oc-enter-map-line': {
      comment: 'Map flow reveal: draw the mask stroke along the centerline.',
      stops: [
        { offset: 0, values: { 'stroke-dashoffset': num(1) } },
        { offset: 1, values: { 'stroke-dashoffset': num(0) } },
      ],
    },
    'oc-enter-map-point': {
      comment:
        "Map point pop-in: gentle scale from 0.75 + fade. Uses transform-origin to\nscale from the circle's own center (cx/cy) rather than the SVG origin.",
      stops: [
        { offset: 0, values: { opacity: num(0), transform: scale(0.75) } },
        { offset: 1, values: { opacity: num(1), transform: scale(1) } },
      ],
    },
    'oc-enter-pop': {
      comment:
        'Line point pop: fade in while scaling up from 0.4. The renderer stamps an\ninline px transform-origin at the point centre, so it grows in place\n(and in GIF frames, which carry no animation CSS).',
      stops: [
        { offset: 0, values: { opacity: num(0), transform: scale(0.4) } },
        { offset: 1, values: { opacity: num(1), transform: scale(1) } },
      ],
    },
    'oc-enter-cell': {
      comment:
        'Grid cell pop: fade in while scaling up from 0.85 about the cell centre\n(inline px transform-origin stamped by the renderer).',
      stops: [
        { offset: 0, values: { opacity: num(0), transform: scale(0.85) } },
        { offset: 1, values: { opacity: num(1), transform: scale(1) } },
      ],
    },
    'oc-enter-arc': {
      comment:
        "Slice growth: fade in while scaling up from 0.94. The slice path is drawn\naround its group's local origin (the group carries translate(cx, cy)), so\nthe default transform-origin of 0 0 is the pie centre.",
      stops: [
        { offset: 0, values: { opacity: num(0), transform: scale(0.94) } },
        { offset: 1, values: { opacity: num(1), transform: scale(1) } },
      ],
    },
    'oc-enter-fade-only': {
      comment:
        'Pure opacity fade (no transform). Safe for elements with existing transforms\nlike arc groups that use translate() for positioning.',
      stops: [
        { offset: 0, values: { opacity: num(0) } },
        { offset: 1, values: { opacity: num(1) } },
      ],
    },
    'oc-enter-fade': {
      comment: 'Fade + subtle slide up (table chrome)',
      stops: [
        { offset: 0, values: { opacity: num(0), transform: translateY(4) } },
        { offset: 1, values: { opacity: num(1), transform: translateY(0) } },
      ],
    },
    'oc-enter-rise': {
      comment: 'Text rise: 0.6em up to rest. Its opacity runs as a separate quick fade.',
      stops: [
        { offset: 0, values: { transform: translateY(0.6, 'em') } },
        { offset: 1, values: { transform: translateY(0) } },
      ],
    },
    'oc-enter-slide': {
      comment: 'Row slide: 4px up to rest. Its opacity runs as a separate quick fade.',
      stops: [
        { offset: 0, values: { transform: translateY(4) } },
        { offset: 1, values: { transform: translateY(0) } },
      ],
    },
    'oc-table-enter-row': {
      comment:
        'Table row entrance: slide up only, no opacity (cells fade independently\nto avoid opacity compounding between row and cell animations)',
      stops: [
        { offset: 0, values: { transform: translateY(6) } },
        { offset: 1, values: { transform: translateY(0) } },
      ],
    },
    'oc-table-enter-bar-fill': {
      comment:
        'Table bar fill entrance: clip-path grow only, no opacity\n(preserves resting opacity: 0.15 from table.css)',
      stops: [
        { offset: 0, values: { 'clip-path': inset(0, 100, 0, 0) } },
        { offset: 1, values: { 'clip-path': inset(0, 0, 0, 0) } },
      ],
    },
    'oc-pulse': {
      comment:
        'Live-tile pulse: the terminator dot of a sparkline swells once when new\ndata lands, so a glance at a wall of tiles catches which one just moved.\n`r` is animated as a presentation attribute (SVG geometry properties are\nanimatable in CSS); the fallback is simply no swell.',
      stops: [
        { offset: 0, values: { r: css('var(--oc-pulse-r, 4px)'), 'fill-opacity': num(1) } },
        {
          offset: 0.45,
          values: { r: css('calc(var(--oc-pulse-r, 4px) * 1.8)'), 'fill-opacity': num(0.5) },
        },
        { offset: 1, values: { r: css('var(--oc-pulse-r, 4px)'), 'fill-opacity': num(1) } },
      ],
    },
    'oc-tooltip-in': {
      comment: 'Tooltip entrance',
      stops: [
        { offset: 0, values: { opacity: num(0), transform: translateY(2) } },
        { offset: 1, values: { opacity: num(1), transform: translateY(0) } },
      ],
    },
  }) as const satisfies Record<string, KeyframeDef>)();

/** The name of a keyframe in KEYFRAMES. */
export type KeyframeName = keyof typeof KEYFRAMES;

function pct(v: number): string {
  return v === 0 ? '0' : `${v}%`;
}

/** Serialize a keyframe value as CSS. */
export function keyframeValueToCSS(value: KeyframeValue): string {
  switch (value.type) {
    case 'number':
      return String(value.value);
    case 'inset':
      return `inset(${pct(value.top)} ${pct(value.right)} ${pct(value.bottom)} ${pct(value.left)})`;
    case 'translateY':
      return value.value === 0 ? 'translateY(0)' : `translateY(${value.value}${value.unit})`;
    case 'translate':
      return `translate(${value.x}px, ${value.y}px)`;
    case 'scale':
      return `scale(${value.value})`;
    case 'css':
      return value.css;
    default:
      return value satisfies never;
  }
}

function lerp(a: number, b: number, e: number): number {
  return a + (b - a) * e;
}

function interpolateValue(a: KeyframeValue, b: KeyframeValue, e: number): KeyframeValue {
  if (a.type === 'number' && b.type === 'number') return num(lerp(a.value, b.value, e));
  if (a.type === 'inset' && b.type === 'inset') {
    return inset(
      lerp(a.top, b.top, e),
      lerp(a.right, b.right, e),
      lerp(a.bottom, b.bottom, e),
      lerp(a.left, b.left, e),
    );
  }
  if (a.type === 'translateY' && b.type === 'translateY') {
    // A unitless 0 end takes the other end's unit.
    const unit = a.value === 0 ? b.unit : a.unit;
    return translateY(lerp(a.value, b.value, e), unit);
  }
  if (a.type === 'translate' && b.type === 'translate') {
    return translate(lerp(a.x, b.x, e), lerp(a.y, b.y, e));
  }
  if (a.type === 'scale' && b.type === 'scale') return scale(lerp(a.value, b.value, e));
  // Non-interpolable pairs flip at the eased midpoint, as the browser does.
  return e < 0.5 ? a : b;
}

/**
 * Evaluate a keyframe at time progress t in [0, 1], CSS-style: each property
 * interpolates between the stops that specify it, and `ease` is applied within
 * each such segment (the animation-timing-function applies per keyframe
 * segment, not across the whole animation).
 */
export function evalKeyframes(
  name: KeyframeName,
  t: number,
  ease: (progress: number) => number,
): Partial<Record<KeyframeProperty, KeyframeValue>> {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  const stops: readonly KeyframeStop[] = KEYFRAMES[name].stops;
  const out: Partial<Record<KeyframeProperty, KeyframeValue>> = {};
  for (const prop of keyframeProperties(name)) {
    const own = stops.filter((s) => s.values[prop] !== undefined);
    let i = 0;
    while (i < own.length - 2 && own[i + 1].offset <= x) i++;
    const a = own[i];
    const b = own[i + 1] ?? a;
    const span = b.offset - a.offset;
    const local = span > 0 ? Math.min(1, Math.max(0, (x - a.offset) / span)) : 1;
    out[prop] = interpolateValue(a.values[prop]!, b.values[prop]!, ease(local));
  }
  return out;
}

/** Properties a keyframe animates, in first-seen order. */
export function keyframeProperties(name: KeyframeName): KeyframeProperty[] {
  const seen: KeyframeProperty[] = [];
  for (const stop of KEYFRAMES[name].stops as readonly KeyframeStop[]) {
    for (const prop of Object.keys(stop.values) as KeyframeProperty[]) {
      if (!seen.includes(prop)) seen.push(prop);
    }
  }
  return seen;
}

const NON_OPACITY: KeyframeProperty[] = [
  'clip-path',
  'transform',
  'fill',
  'r',
  'fill-opacity',
  'stroke-dashoffset',
];

/**
 * Offset at which the given properties stop changing (0 when none animate).
 * oc-enter-line's opacity settles at 0.15; its clip-path at 1.
 */
function settleOffset(name: KeyframeName, props: KeyframeProperty[]): number {
  let end = 0;
  const stops: readonly KeyframeStop[] = KEYFRAMES[name].stops;
  for (const prop of props) {
    const own = stops.filter((s) => s.values[prop] !== undefined);
    for (let i = 1; i < own.length; i++) {
      const changed =
        keyframeValueToCSS(own[i].values[prop]!) !== keyframeValueToCSS(own[i - 1].values[prop]!);
      if (changed) end = Math.max(end, own[i].offset);
    }
  }
  return end;
}

/** Shares of a keyframe's duration after which its geometry and its opacity stop changing. */
export interface KeyframeSettle {
  /** Share over which non-opacity properties move (0 if none). */
  geometryFraction: number;
  /** Share after which the keyframe's own opacity has settled (0 if none). */
  opacityFraction: number;
}

/**
 * When a keyframe's geometry and opacity settle, read from its stops. The motion
 * generator writes these into `settle-fractions.generated.ts` for entrance timing.
 */
export function keyframeSettleFractions(name: KeyframeName): KeyframeSettle {
  return {
    geometryFraction: settleOffset(name, NON_OPACITY),
    opacityFraction: settleOffset(name, ['opacity']),
  };
}
