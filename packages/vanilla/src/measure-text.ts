/**
 * Canvas-backed text measurement factory.
 *
 * Shared by the live mounts so browser-measured widths replace heuristic
 * estimates and late-loading fonts trigger a fresh layout.
 *
 * The font family is passed in (resolved from the container's --oc-font-family
 * or the spec theme) rather than hardcoded, so measurement matches what the SVG
 * text actually renders with. This matters on real devices where the primary
 * webfont (e.g. Inter) loads late: measuring against the wrong font produces
 * wrong widths and mangles layout.
 */

import type { MeasureTextFn, ResolvedChrome } from '@opendata-ai/openchart-core';
import { estimateTextWidth } from '@opendata-ai/openchart-core';

const DEFAULT_FONT_FAMILY = 'Inter, sans-serif';
const BODY_WEIGHT = 400;
// A ready promise may settle without its identity or the number of faces changing.
const faceGenerations = /* @__PURE__ */ new WeakMap<FontFaceSet, number>();

/** Measure numeric variants and tracking that canvas can't reproduce. */
function createShapedWidth(doc: Document) {
  const ns = 'http://www.w3.org/2000/svg';
  let svg: SVGSVGElement | undefined;

  return (text: string, font: string, numeric: string, spacing: number) => {
    const run = doc.createElementNS(ns, 'text');
    if (!doc.body || typeof run.getComputedTextLength !== 'function') return undefined;

    // Attaching an SVG per label forces layout across the page. Share it for
    // this synchronous layout pass, even when the caller has no mount to destroy.
    if (!svg?.isConnected) {
      // A chart can mount on the body. Readers and exports must never find
      // the measuring SVG when they look up the chart in that container.
      const host = doc.createElement('span');
      // Leave whitespace at its initial value so SVG collapses it as it does in chart labels.
      host.style.cssText = 'all:initial;position:fixed;contain:strict;visibility:hidden';
      svg = host.attachShadow({ mode: 'closed' }).appendChild(doc.createElementNS(ns, 'svg'));
      doc.body.append(host);
      queueMicrotask(() => {
        host.remove();
        svg = undefined;
      });
    }
    run.style.font = font;
    run.style.fontVariantNumeric = numeric;
    run.style.letterSpacing = spacing ? `${spacing}px` : 'normal';
    run.textContent = text;
    svg.replaceChildren(run);
    const width = run.getComputedTextLength();
    return width > 0 ? width : undefined;
  };
}

/** Cache measurements for one mount and face generation, with a bounded working set. */
export function createMeasureText(
  fontFamily: string = DEFAULT_FONT_FAMILY,
  doc: Document | undefined = typeof document === 'undefined' ? undefined : document,
): MeasureTextFn {
  let ctx: CanvasRenderingContext2D | null | undefined;
  const shapedWidth = doc && createShapedWidth(doc);
  const widths = new Map<string, number>();
  let faces: Promise<FontFaceSet> | undefined;
  let count: number | undefined;
  let generation: number | undefined;

  return (text, size, weight = BODY_WEIGHT, override, numeric, tracking) => {
    const spacing = tracking !== undefined && Number.isFinite(tracking) ? tracking : 0;
    const font = `${weight} ${size}px ${override ?? fontFamily}`;
    const fonts = doc?.fonts;
    const current = fonts && faceGenerations.get(fonts);
    if (generation !== current || faces !== fonts?.ready || count !== fonts?.size) {
      generation = current;
      widths.clear();
      faces = fonts?.ready;
      count = fonts?.size;
    }
    const key = JSON.stringify([font, numeric, spacing, text]);
    let width = widths.get(key);
    if (width === undefined) {
      if (shapedWidth && (spacing || (numeric !== undefined && /\d/.test(text)))) {
        width = shapedWidth(text, font, numeric ?? 'normal', spacing);
      }
      if (width === undefined) {
        if (ctx === undefined) ctx = doc?.createElement('canvas').getContext('2d') ?? null;
        if (ctx) ctx.font = font;
        width = ctx ? ctx.measureText(text).width : estimateTextWidth(text, size, weight);
        if (spacing)
          width += spacing * Array.from(text.replace(/[\p{Mark}\p{Join_Control}]/gu, '')).length;
      }
      if (widths.size >= 1024) widths.clear();
      widths.set(key, width);
    }
    return { width, height: size * 1.2 };
  };
}

/**
 * Resolve the font family a container's SVG text will actually render with.
 *
 * Reads the --oc-font-family custom property (set by tokens.css once .oc-root
 * is applied, or overridden per-spec by the theme resolver), falling back to
 * the container's computed fontFamily, then to the default Inter stack. Returns
 * the previous hardcoded stack when there is no DOM (SSR) or no computed style.
 */
export function resolveFontFamily(container: HTMLElement): string {
  if (typeof window === 'undefined' || typeof getComputedStyle !== 'function') {
    return DEFAULT_FONT_FAMILY;
  }
  try {
    const style = getComputedStyle(container);
    const custom = style.getPropertyValue('--oc-font-family').trim();
    if (custom) return custom;
    const effective = style.getPropertyValue('--_oc-font-family').trim();
    if (effective) return effective;
    const computed = style.fontFamily?.trim();
    if (computed) return computed;
  } catch {
    // getComputedStyle can throw on detached nodes in some engines; fall through.
  }
  return DEFAULT_FONT_FAMILY;
}

/**
 * The first family in a CSS font stack, with surrounding quotes stripped, e.g.
 * `'"Inter Variable", Inter, sans-serif'` -> `Inter Variable`. Used to build a
 * representative check string for document.fonts.check().
 */
export function primaryFontName(fontFamily: string): string {
  const first = fontFamily.split(',')[0]?.trim() ?? '';
  return first.replace(/^["']|["']$/g, '').trim();
}

/**
 * True when the primary font of the resolved stack is not yet loaded and a
 * later document.fonts.ready may change text metrics. False when fonts are
 * ready, unavailable (SSR / no FontFaceSet), or the primary is a generic family.
 * The check is made at `weight`, since a family's regular face can be loaded
 * while its bold face is not.
 */
export function fontsPending(
  fontFamily: string,
  weight: number = BODY_WEIGHT,
  doc: Document | undefined = globalThis.document,
): boolean {
  const fonts = doc?.fonts;
  if (!fonts || typeof fonts.check !== 'function') return false;
  const name = primaryFontName(fontFamily);
  if (!name) return false;
  const generics = new Set([
    'sans-serif',
    'serif',
    'monospace',
    'system-ui',
    'cursive',
    'fantasy',
    'ui-sans-serif',
    'ui-serif',
    'ui-monospace',
  ]);
  if (generics.has(name.toLowerCase())) return false;
  try {
    return !fonts.check(`${weight === BODY_WEIGHT ? '' : `${weight} `}12px "${name}"`);
  } catch {
    return false;
  }
}

/** A font stack with the weight and size it is drawn at, so its face can be requested exactly. */
export interface FontRequest {
  family: string;
  weight: number;
  size: number;
}

const BODY_SIZE = 16;

/**
 * Return the body stack and drawn chrome stacks with the weight and size each
 * is drawn at, once per primary family and weight.
 */
export function layoutFontFamilies(bodyFamily: string, chrome: ResolvedChrome): FontRequest[] {
  const requests: FontRequest[] = [{ family: bodyFamily, weight: BODY_WEIGHT, size: BODY_SIZE }];
  const seen = new Set([`${primaryFontName(bodyFamily)}|${BODY_WEIGHT}`]);
  for (const element of [
    chrome.eyebrow,
    chrome.title,
    chrome.subtitle,
    chrome.source,
    chrome.byline,
    chrome.footer,
  ]) {
    const family = element?.style.fontFamily;
    if (!family) continue;
    const weight = element.style.fontWeight ?? BODY_WEIGHT;
    const key = `${primaryFontName(family)}|${weight}`;
    if (seen.has(key)) continue;
    seen.add(key);
    requests.push({ family, weight, size: element.style.fontSize ?? BODY_SIZE });
  }
  return requests;
}

function toRequest(font: string | FontRequest): FontRequest {
  return typeof font === 'string' ? { family: font, weight: BODY_WEIGHT, size: BODY_SIZE } : font;
}

/**
 * Run `onReady` exactly once after webfonts finish loading if any listed
 * family's primary font was pending at call time. `isAlive` is checked before invoking so a destroyed
 * chart is never re-rendered. Returns the initial pending state so callers can
 * set their `ocFontsState` dataset flag. No-op (returns false) under SSR or
 * when every listed family's primary font is already loaded.
 *
 * Each pending face is requested with `document.fonts.load` at its drawn weight.
 * Waiting on `fonts.ready` alone is not enough: the watch runs before any style
 * recalc has asked the browser for a chrome-only face, so `ready` may already be
 * resolved while the face is still unrequested. Without `fonts.load` (a minimal
 * FontFaceSet) it falls back to `fonts.ready`.
 */
export function scheduleFontReload(
  fontFamily: string | readonly (string | FontRequest)[],
  isAlive: () => boolean,
  onReady: () => void,
  doc: Document | undefined = globalThis.document,
): boolean {
  const requests = (typeof fontFamily === 'string' ? [fontFamily] : fontFamily).map(toRequest);
  const pendingByFace = new Map<string, boolean>();
  const pending = requests.filter(({ family, weight, size }) => {
    const face = `${primaryFontName(family)}|${weight}|${size}`;
    if (!pendingByFace.has(face)) pendingByFace.set(face, fontsPending(family, weight, doc));
    return pendingByFace.get(face);
  });
  if (pending.length === 0) return false;
  const fonts = doc?.fonts;
  if (!fonts) return false;
  const descriptors = pending.map(
    ({ family, weight, size }) => `${weight} ${size}px "${primaryFontName(family)}"`,
  );
  const settled =
    typeof fonts.load === 'function'
      ? Promise.allSettled(descriptors.map((descriptor) => fonts.load(descriptor)))
      : fonts.ready;
  if (!settled) return false;
  settled.then((results) => {
    if (Array.isArray(results)) {
      results.forEach((result, i) => {
        if (result.status === 'rejected') {
          console.warn(
            `[openchart] Font "${descriptors[i]}" failed to load; laying out with the fallback face.`,
            result.reason,
          );
        }
      });
    }
    if (isAlive()) {
      faceGenerations.set(fonts, (faceGenerations.get(fonts) ?? 0) + 1);
      onReady();
    }
  });
  return true;
}

/** Watch the current families once, ignoring a superseded or destroyed mount. */
export function createFontWatch(
  container: HTMLElement,
  isAlive: () => boolean,
  onReady: () => void,
) {
  let previous: readonly string[] | undefined;
  let generation = 0;
  const key = (font: string | FontRequest) =>
    typeof font === 'string' ? font : `${font.family}|${font.weight}|${font.size}`;
  return (families: readonly (string | FontRequest)[]): void => {
    const keys = families.map(key);
    if (
      previous &&
      previous.length === keys.length &&
      previous.every((entry, i) => entry === keys[i])
    )
      return;
    previous = keys;
    const current = ++generation;
    const pending = scheduleFontReload(
      families,
      () => isAlive() && current === generation,
      onReady,
      container.ownerDocument,
    );
    container.dataset.ocFontsState = pending ? 'pending' : 'ready';
  };
}
