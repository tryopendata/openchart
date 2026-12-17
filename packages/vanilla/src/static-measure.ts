import type { MeasureTextFn } from '@opendata-ai/openchart-core';
import type { Font, Glyph, GlyphPosition } from 'fontkit';

// Use exactly the same features for measuring runs and outlining them.
export function textFeatures(tnum: boolean, spacing: number): Record<string, boolean> {
  return spacing ? { tnum, liga: false, clig: false, dlig: false, hlig: false } : { tnum };
}

export function trackingUnits(codes: readonly number[]): number {
  let units = 0;
  for (const code of codes)
    if (!/\p{Mark}|\p{Join_Control}/u.test(String.fromCodePoint(code))) units++;
  return units;
}

/** Shape script/direction runs in visual order, using the SVG's default LTR paragraph. */
export function shapeStaticText(font: Font, text: string, features?: Record<string, boolean>) {
  const { bidi, getScript } = fontRuntime();
  const embedding = bidi.getEmbeddingLevels(text, 'ltr');
  const indices = bidi.getReorderedIndices(text, embedding);
  const visual = new Map(indices.map((logical, i) => [logical, i]));
  const mirrored = bidi.getMirroredCharactersMap(text, embedding.levels);
  const runs: { text: string; script: string; level: number; visual: number }[] = [];
  let offset = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    const script = getScript(code);
    const previous = runs[runs.length - 1];
    const resolved = ['Common', 'Inherited', 'Unknown'].includes(script)
      ? (previous?.script ?? 'Latin')
      : script;
    const level = embedding.levels[offset];
    const rank = visual.get(offset) ?? offset;
    const value = mirrored.get(offset) ?? char;
    if (previous && previous.script === resolved && previous.level === level) {
      previous.text += value;
      previous.visual = Math.min(previous.visual, rank);
    } else runs.push({ text: value, script: resolved, level, visual: rank });
    offset += char.length;
  }
  const glyphs: Glyph[] = [],
    positions: GlyphPosition[] = [];
  let advanceWidth = 0;
  for (const run of runs.sort((a, b) => a.visual - b.visual)) {
    // Fontkit otherwise assigns numeric-only runs to DFLT rather than Latin.
    const shaped = font.layout(
      run.text,
      features,
      /\p{Letter}/u.test(run.text) ? undefined : 'latn',
      undefined,
      run.level % 2 ? 'rtl' : 'ltr',
    );
    glyphs.push(...shaped.glyphs);
    positions.push(...shaped.positions);
    advanceWidth += shaped.advanceWidth;
  }
  return { glyphs, positions, advanceWidth };
}

/** A font supplied to the DOM-free measurer and PNG renderer. */
export interface StaticFont {
  family: string;
  /** CSS weight, or an inclusive variable-font weight range. Defaults to 400. */
  weight?: number | [number, number];
  /** Defaults to normal. Measurement uses normal faces, or italic if no normal face exists. */
  style?: 'normal' | 'italic';
  /** WOFF2, WOFF, TTF or OTF bytes. No system fonts or network requests are used. */
  data: Uint8Array;
}

/** A supplied face could not be decoded or used. `family` identifies that face. */
export class StaticFontError extends Error {
  override readonly name = 'StaticFontError';
  constructor(
    readonly family: string,
    message: string,
    options?: ErrorOptions,
  ) {
    super(`Font "${family}": ${message}`, options);
  }
}

async function optionalFontPeer<T>(name: string, load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (cause) {
    throw new StaticFontError(
      '(dependencies)',
      `Cannot load optional peer "${name}". Install it with: npm install ${name}.`,
      { cause },
    );
  }
}

// Await ESM peers at module initialization so the public measurer stays sync
// on Node 18 too. A missing peer is reported on use, not on importing the entry.
const runtime = await (async () => {
  try {
    const { Buffer } = await optionalFontPeer('buffer', () => import('buffer'));
    const { default: bidiFactory } = await optionalFontPeer('bidi-js', () => import('bidi-js'));
    const { getScript } = await optionalFontPeer(
      'unicode-properties',
      () => import('unicode-properties'),
    );
    const { create } = await optionalFontPeer('fontkit', () => import('fontkit'));
    return { Buffer, bidi: bidiFactory(), getScript, create };
  } catch (cause) {
    if (cause instanceof StaticFontError) return cause;
    throw cause;
  }
})();

function fontRuntime() {
  if (runtime instanceof StaticFontError) throw runtime;
  return runtime;
}

function familyName(value: string): string {
  return value
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2')
    .toLowerCase();
}

/** Internal shared font selection/shaping, kept out of the main entry. */
export function loadStaticFonts(fonts: StaticFont[]) {
  if (!Array.isArray(fonts) || !fonts.length)
    throw new StaticFontError('(fonts)', 'supply at least one font.');
  const { Buffer, create } = fontRuntime();
  const faces = fonts.map((input) => {
    const family = typeof input?.family === 'string' ? input.family.trim() : '';
    try {
      if (!family) throw new Error('supply a nonempty family name.');
      if (!(input.data instanceof Uint8Array) || !input.data.length)
        throw new Error('supply nonempty WOFF2, WOFF, TTF or OTF bytes.');
      const weight = input.weight === undefined ? 400 : input.weight;
      const range = Array.isArray(weight) ? weight : [weight, weight];
      if (
        range.length !== 2 ||
        Array.from(range).some((w) => !Number.isFinite(w) || w < 1 || w > 1000) ||
        range[0] > range[1]
      )
        throw new Error('weight must be 1–1000 or an ordered [min, max] range.');
      if (input.style !== undefined && input.style !== 'normal' && input.style !== 'italic')
        throw new Error('style must be normal or italic.');
      const decoded = create(Buffer.from(input.data));
      if (!('layout' in decoded))
        throw new Error('font collections are unsupported; supply one face.');
      // Fontkit decodes tables lazily. Read metrics and an outline now so bad
      // bytes fail at this boundary, with the caller's family and original cause.
      if (!(decoded.unitsPerEm > 0) || !Number.isFinite(decoded.ascent - decoded.descent))
        throw new Error('invalid font metrics.');
      decoded.layout('M').glyphs[0]?.path.toSVG();
      const axes = decoded.variationAxes;
      if (Array.isArray(weight) && !axes.wght)
        throw new Error('a weight range requires a font with a wght axis.');
      return {
        family,
        key: familyName(family),
        range,
        style: input.style ?? 'normal',
        font: decoded,
        axes,
        variations: new Map<string, Font>(),
      };
    } catch (cause) {
      throw new StaticFontError(
        family || '(unnamed)',
        'cannot load supplied font; check its bytes and descriptors.',
        { cause },
      );
    }
  });

  function select(family: string | undefined, weight = 400, style = 'normal', size = 14): Font {
    const names =
      typeof family === 'string'
        ? (family.match(/"[^"]*"|'[^']*'|[^,]+/g) ?? []).map(familyName)
        : [];
    const key = names.find((name) => faces.some((face) => face.key === name)) ?? faces[0].key;
    let candidates = faces.filter((face) => face.key === key);
    const styled = candidates.filter((face) => face.style === style);
    if (styled.length) candidates = styled;
    const requested = Number.isFinite(weight) ? Math.min(1000, Math.max(1, weight)) : 400;
    // CSS Fonts weight matching: 400..500 searches upward to 500 first,
    // then downward, then above 500. Other weights prefer their nearer side.
    const rank = (range: number[]) => {
      const w = Math.max(range[0], Math.min(range[1], requested));
      if (w === requested) return 0;
      if (requested >= 400 && requested <= 500)
        return w >= requested && w <= 500
          ? w - requested
          : w < requested
            ? 1000 + requested - w
            : 2000 + w;
      return requested < 400
        ? w < requested
          ? requested - w
          : 1000 + w
        : w > requested
          ? w - requested
          : 1000 + requested - w;
    };
    candidates.sort(
      (a, b) =>
        rank(a.range) - rank(b.range) || a.range[1] - a.range[0] - (b.range[1] - b.range[0]),
    );
    const face = candidates[0];
    const axis = face.axes.wght;
    const optical = face.axes.opsz;
    if (!axis && !optical) return face.font;
    const settings: Record<string, number> = {};
    if (axis)
      settings.wght = Math.max(
        axis.min,
        face.range[0],
        Math.min(axis.max, face.range[1], requested),
      );
    // CSS font-optical-sizing defaults to auto: browsers use the CSS font size.
    if (optical) settings.opsz = Math.max(optical.min, Math.min(optical.max, size));
    const variationKey = JSON.stringify(settings);
    let variation = face.variations.get(variationKey);
    if (!variation) {
      try {
        variation = face.font.getVariation(settings);
      } catch (cause) {
        throw new StaticFontError(face.family, 'cannot instantiate the supplied variable font.', {
          cause,
        });
      }
      face.variations.set(variationKey, variation);
    }
    return variation;
  }

  const measure: MeasureTextFn = (text, fontSize, weight, family, numeric, trackingPx) => {
    if (typeof text !== 'string' || !Number.isFinite(fontSize) || fontSize <= 0)
      throw new StaticFontError(
        '(measurement)',
        'text must be a string and fontSize must be positive and finite.',
      );
    try {
      const font = select(family, weight, 'normal', fontSize);
      const lines = text.split('\n');
      const spacing =
        typeof trackingPx === 'number' && Number.isFinite(trackingPx) ? trackingPx : 0;
      const features = textFeatures(numeric === 'tabular-nums', spacing);
      const advance = (line: string) => {
        const run = shapeStaticText(font, line, features);
        const width = (run.advanceWidth * fontSize) / font.unitsPerEm;
        if (!spacing) return width;
        return (
          width +
          spacing * run.glyphs.reduce((sum, glyph) => sum + trackingUnits(glyph.codePoints), 0)
        );
      };
      return {
        width: Math.max(...lines.map(advance)),
        height:
          (((font.ascent - font.descent + font.lineGap) * fontSize) / font.unitsPerEm) *
          lines.length,
      };
    } catch (cause) {
      throw new StaticFontError(
        family ?? faces[0].family,
        'cannot shape text with the supplied font.',
        { cause },
      );
    }
  };
  return { select, measure };
}

/**
 * Measure shaped advance widths in supplied fonts, including variable wght.
 * Uses the first supplied family in the CSS stack, else the first font's family.
 * Pass `tabular-nums` as the fifth argument for tabular figures and optional letter spacing in px as the sixth.
 * Missing glyphs retain the font's .notdef advance rather than reporting zero.
 * @throws StaticFontError for empty fonts, invalid descriptors or corrupt bytes.
 */
export function createFontMeasure(fonts: StaticFont[]): MeasureTextFn {
  return loadStaticFonts(fonts).measure;
}
