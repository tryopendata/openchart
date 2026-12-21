/**
 * Chrome layout computation.
 *
 * Takes a Chrome spec + resolved theme and produces a ResolvedChrome
 * with computed text positions, styles, and total chrome heights.
 *
 * Supports three chrome modes:
 * - full: all chrome elements rendered at normal size
 * - compact: title only, no subtitle/source/byline/footer
 * - hidden: no chrome at all (maximizes chart area)
 *
 * Font sizes scale down continuously at narrow widths to keep
 * chrome proportional to the container.
 */

import type { ChromeMode } from '../responsive/breakpoints';
import type {
  MeasureTextFn,
  ResolvedChrome,
  ResolvedChromeElement,
  ResolvedChromeRule,
  TextStyle,
} from '../types/layout';
import type { Chrome, ChromeText } from '../types/spec';
import type { ChromeDefaults, ResolvedTheme } from '../types/theme';
import { alignChromeText, chromePrefix } from './chrome-align';
import {
  planBottomLeftLogo,
  planBottomRightLogo,
  planTopLogo,
  resolveChromeLogo,
} from './chrome-logo';
import { measureChromeRun } from './chrome-tracking';
import {
  BRAND_FONT_SIZE,
  BRAND_MIN_WIDTH,
  COMPACT_WIDTH,
  estimateCharWidth,
  estimateTextHeight,
} from './text-measure';
import { wrapText } from './text-wrap';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Whether a chrome link is an absolute http, https or mailto URL. */
export function isSafeLink(href: string): boolean {
  try {
    const { protocol } = new URL(href);
    return protocol === 'http:' || protocol === 'https:' || protocol === 'mailto:';
  } catch (error) {
    if (error instanceof TypeError) return false;
    throw error;
  }
}

/**
 * Normalize a chrome field, preserving only safe links. Empty or
 * whitespace-only text counts as absent so it reserves no space.
 */
function normalizeChromeText(value: string | ChromeText | undefined): ChromeText | null {
  if (value === undefined) return null;
  const text = typeof value === 'string' ? value : value.text;
  if (typeof text !== 'string' || text.trim() === '') return null;
  if (typeof value === 'string') return { text: value };
  return {
    text: value.text,
    style: value.style,
    offset: value.offset,
    ...(value.href && isSafeLink(value.href) ? { href: value.href } : {}),
  };
}

/**
 * Scale a font size based on container width. Only applies to default sizes
 * (not user overrides). Scales from 100% at >= 500px down to 72% at <= 250px.
 */
function scaleFontSize(baseFontSize: number, width: number): number {
  if (width >= 500) return baseFontSize;
  if (width <= 250) return Math.max(Math.round(baseFontSize * 0.72), 10);
  const t = (width - 250) / 250;
  return Math.max(Math.round(baseFontSize * (0.72 + t * 0.28)), 10);
}

/**
 * Extra scale applied to the default compact title font size in the 100-199px
 * cramped height range (see `computeChrome`'s `crampedTitle` param).
 */
const CRAMPED_TITLE_SCALE = 0.65;

/** Build a TextStyle from chrome defaults + optional overrides, with width-based scaling. */
function buildTextStyle(
  defaults: ChromeDefaults,
  fontFamily: string,
  textColor: string,
  width: number,
  overrides?: ChromeText['style'],
  extraScale = 1,
): TextStyle {
  const hasExplicitSize = overrides?.fontSize !== undefined;
  const baseFontSize = overrides?.fontSize ?? defaults.fontSize;
  const fontSize = hasExplicitSize
    ? baseFontSize
    : Math.max(Math.round(scaleFontSize(baseFontSize, width) * extraScale), 10);

  // No dominantBaseline: chrome y positions are top-edge coordinates and
  // renderers convert to the alphabetic baseline via textAscent(). WebKit
  // renders `hanging` from different font metrics than Blink and never
  // inherits it into tspans (bugs 139258/297455), which shifted wrapped
  // titles above the container on iOS Safari.
  return {
    fontFamily:
      typeof overrides?.fontFamily === 'string'
        ? overrides.fontFamily
        : typeof defaults.fontFamily === 'string'
          ? defaults.fontFamily
          : fontFamily,
    fontSize,
    fontWeight: overrides?.fontWeight ?? defaults.fontWeight,
    ...(defaults.letterSpacing === undefined ? {} : { letterSpacing: defaults.letterSpacing }),
    fill: overrides?.color ?? textColor ?? defaults.color,
    lineHeight: defaults.lineHeight,
    textAnchor:
      defaults.align === 'center' ? 'middle' : defaults.align === 'right' ? 'end' : 'start',
  };
}

/**
 * Estimate how many lines text will wrap to, given a max width.
 * Uses character-count word-wrapping that matches the SVG renderer's
 * wrapText behavior (word-boundary breaks, same charWidth heuristic).
 * Returns at least 1.
 */
function estimateLineCount(
  text: string,
  style: TextStyle,
  maxWidth: number,
  measureText?: MeasureTextFn,
  maxLines?: number,
): number {
  if (maxWidth <= 0) return 1;

  // Split on explicit newlines first, then estimate wrapping per segment
  const segments = text.split('\n');
  if (segments.length > 1) {
    const count = segments.reduce((total, segment) => {
      return (
        total +
        (segment.length === 0 ? 1 : estimateLineCount(segment, style, maxWidth, measureText))
      );
    }, 0);
    return maxLines != null ? Math.min(count, maxLines) : count;
  }

  // Use real text measurement when available, fall back to heuristic
  if (measureText) {
    const textWidth = measureText(text, style.fontSize, style.fontWeight, style.fontFamily).width;
    if (textWidth <= maxWidth) return 1;

    const words = text.split(' ');
    let lines = 1;
    let current = '';

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      const candidateWidth = measureText(
        candidate,
        style.fontSize,
        style.fontWeight,
        style.fontFamily,
      ).width;
      if (candidateWidth > maxWidth && current) {
        lines++;
        current = word;
      } else {
        current = candidate;
      }
    }

    return maxLines != null ? Math.min(lines, maxLines) : lines;
  }

  const charWidth = estimateCharWidth(style.fontSize, style.fontWeight);
  const maxChars = Math.floor(maxWidth / charWidth);

  if (text.length <= maxChars) return 1;

  const words = text.split(' ');
  let lines = 1;
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length > maxChars && current) {
      lines++;
      current = word;
    } else {
      current = candidate;
    }
  }

  return maxLines != null ? Math.min(lines, maxLines) : lines;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Line-height multiplier for the auto-thinning footnote list.
 *
 * Exported because the chrome renderer steps each footnote line down by it
 * while the band height below is computed from it -- the two have to agree, or
 * the last line drifts outside the band that was reserved for it.
 */
export const FOOTNOTE_LINE_HEIGHT = 1.3;
/** Gap below the footnote list, separating it from the source row. */
const FOOTNOTE_BAND_GAP = 4;

/** Internal compiler arithmetic and compatibility fallback for hand-built layouts. */
export function computeNoteBandHeight(
  input: number | Pick<ResolvedChrome, 'noteBandHeight' | 'footnotes' | 'seriesSummary'>,
  theme: ResolvedTheme,
): number {
  if (typeof input !== 'number' && input.noteBandHeight !== undefined) return input.noteBandHeight;
  if (typeof input === 'number') return measureNoteBand(input, 0, theme);
  const notes = input.footnotes?.reduce((sum, note) => sum + (note.lines?.length ?? 1), 0) ?? 0;
  const summary = input.seriesSummary?.reduce((sum, entry) => sum + entry.lines.length, 0) ?? 0;
  return measureNoteBand(notes, summary, theme);
}

/** Leave two pixels between consecutive 16px numbered discs. */
export function noteLineHeight(size: number): number {
  return Math.max(18, size * FOOTNOTE_LINE_HEIGHT);
}

/** Only numbered notes require disc clearance. Summary lines use normal leading. */
export function measureNoteBand(
  notes: number,
  summary: number,
  theme: ResolvedTheme,
  fixed = false,
): number {
  if (notes + summary <= 0) return 0;
  const size = theme.fonts.sizes.small;
  // Fixed frames reserve all source lines before placement, including inline notes.
  // Keep the existing plot budget. The list uses any unused lines for disc clearance.
  if (fixed) return (notes + summary) * size * FOOTNOTE_LINE_HEIGHT + FOOTNOTE_BAND_GAP;
  return notes * noteLineHeight(size) + summary * size * FOOTNOTE_LINE_HEIGHT + FOOTNOTE_BAND_GAP;
}

function measuredWatermark(
  theme: ResolvedTheme,
  width: number,
  pad: number,
  y: number,
  measureText?: MeasureTextFn,
): ResolvedChromeElement | undefined {
  if (width < BRAND_MIN_WIDTH) return undefined;
  const style: TextStyle = {
    fontFamily: theme.fonts.family,
    fontSize: BRAND_FONT_SIZE,
    fontWeight: 600,
    fill: theme.colors.axis,
    textAnchor: 'end',
    lineHeight: 1.3,
  };
  return {
    text: 'OpenChart',
    x: width - pad,
    y,
    maxWidth:
      measureText?.('OpenChart', BRAND_FONT_SIZE, 600, style.fontFamily).width ??
      'OpenChart'.length * estimateCharWidth(BRAND_FONT_SIZE, 600),
    style,
  };
}

/**
 * Compute resolved chrome layout from a Chrome spec and resolved theme.
 *
 * Produces positioned text elements and total chrome heights (top and bottom).
 * Top chrome: title, subtitle. Bottom chrome: source, byline, footer.
 *
 * @param chrome - The Chrome spec from the user's VizSpec.
 * @param theme - The fully resolved theme.
 * @param width - Total available width in pixels.
 * @param measureTextFn - Optional real text measurement function from the adapter.
 * @param chromeMode - Chrome display mode: full, compact (title only), or hidden.
 * @param padding - Override padding (for scaled padding from dimensions).
 * @param watermark - Whether the brand watermark renders (affects bottom space).
 * @param bottomLegendHeight - Reserved height for a bottom-positioned legend
 *   (legend bounds height + gap). When > 0, source/byline/footer y positions
 *   are shifted down by this amount so the chrome stacks BELOW the legend
 *   rather than colliding with it. The returned `bottomHeight` includes this
 *   reservation, so callers should not double-reserve it in margin math.
 * @param crampedTitle - Shrinks the default (non-explicit) title font size by
 *   `CRAMPED_TITLE_SCALE` on top of the width-based scaling. Set by callers for the
 *   100-199px cramped height range: at that height a full-size compact title
 *   can push `chrome.topHeight` past the min-chart-height guardrail, which
 *   would strip the title back out via the hidden-chrome fallback.
 * @throws Propagates errors from the supplied text measurer.
 */
export function computeChrome(
  chrome: Chrome | undefined,
  theme: ResolvedTheme,
  width: number,
  measureTextFn?: MeasureTextFn,
  chromeMode: ChromeMode = 'full',
  padding?: number,
  watermark: boolean = true,
  bottomLegendHeight: number = 0,
  crampedTitle: boolean = false,
): ResolvedChrome {
  const measureText = measureChromeRun(measureTextFn, theme.fonts.family);
  const logo =
    chromeMode === 'full' &&
    width >= BRAND_MIN_WIDTH &&
    (chrome?.logo === undefined || chrome.logo === true)
      ? resolveChromeLogo(theme.logo, width, padding ?? theme.spacing.padding)
      : undefined;
  if ((!chrome && !logo) || chromeMode === 'hidden') {
    // `watermark` is still true here in two cases: the user explicitly opted
    // in at a cramped height (the compiler suppresses the default there), or
    // the chromeEatsPlot/min-dims fallback hid chrome at a normal height where
    // the default watermark was never suppressed. Reserve the brand band for
    // both so the brand doesn't paint over the plot's bottom edge.
    if (watermark && width >= BRAND_MIN_WIDTH) {
      const hiddenPad = padding ?? theme.spacing.padding;
      const brandHeight = estimateTextHeight(BRAND_FONT_SIZE, 1);
      return {
        topHeight: 0,
        bottomHeight: theme.spacing.chartToFooter + brandHeight + hiddenPad + bottomLegendHeight,
        watermark: measuredWatermark(
          theme,
          width,
          hiddenPad,
          theme.spacing.chartToFooter + bottomLegendHeight,
          measureText,
        ),
      };
    }
    if (bottomLegendHeight > 0) {
      // No brand band, but a bottom legend was reserved upstream. Surface the
      // reservation through bottomHeight so margin math stays additive, same
      // as the compact branch below.
      return { topHeight: 0, bottomHeight: bottomLegendHeight };
    }
    return { topHeight: 0, bottomHeight: 0 };
  }

  chrome ??= {};
  const pad = padding ?? theme.spacing.padding;
  const chromeGap = theme.spacing.chromeGap;
  // Subtract a small buffer beyond padding so the heuristic char-width
  // estimate triggers word-wrap before the real font overflows the container.
  const WRAP_SAFETY_BUFFER = 5;
  const maxWidth = width - pad * 2 - WRAP_SAFETY_BUFFER;
  const topLogo = planTopLogo(logo, pad, chromeGap, maxWidth);
  const topWidth = width - topLogo.beside;
  const topMaxWidth = topLogo.beside > 0 ? topWidth - pad * 2 - WRAP_SAFETY_BUFFER : maxWidth;
  const fontFamily = theme.fonts.family;

  // Track vertical cursor for top elements
  let topY = pad + topLogo.before;
  const topElements: Partial<Pick<ResolvedChrome, 'eyebrow' | 'title' | 'subtitle'>> = {};

  // Eyebrow (hidden in compact mode — same rule as subtitle, keeps the
  // title alone at narrow viewports).
  const eyebrowNorm = chromeMode === 'compact' ? null : normalizeChromeText(chrome.eyebrow);
  const titleNormPeek = normalizeChromeText(chrome.title);
  const subtitleNormPeek = chromeMode === 'compact' ? null : normalizeChromeText(chrome.subtitle);

  // Editorial rule (theme.rule): a short colored bar above the block. Only
  // drawn when there is top chrome for it to sit above; it reserves its own
  // thickness plus one chromeGap, exactly like a text element.
  let ruleElement: ResolvedChromeRule | undefined;
  if (theme.rule && (eyebrowNorm || titleNormPeek || subtitleNormPeek)) {
    const { x, textAnchor } = alignChromeText(
      theme.chrome.title.align,
      topWidth,
      pad,
      theme.chrome.title.align ? titleNormPeek?.offset?.dx : 0,
    );
    ruleElement = {
      x:
        x -
        (textAnchor === 'middle'
          ? theme.rule.width / 2
          : textAnchor === 'end'
            ? theme.rule.width
            : 0),
      y: topY,
      width: theme.rule.width,
      thickness: theme.rule.thickness,
      color: theme.rule.color,
    };
    topY += theme.rule.thickness + chromeGap;
  }

  if (eyebrowNorm) {
    const style = buildTextStyle(
      theme.chrome.eyebrow,
      fontFamily,
      theme.chrome.eyebrow.color,
      width,
      eyebrowNorm.style,
    );
    const maxLines = eyebrowNorm.style?.maxLines;
    const prefix = chromePrefix(eyebrowNorm.text, theme.chrome.eyebrow.prefix);
    const lineCount = estimateLineCount(
      ((prefix.prefix ?? '') + eyebrowNorm.text).toUpperCase(),
      style,
      topMaxWidth,
      measureChromeRun(measureTextFn, theme.fonts.family, 'eyebrow', style.letterSpacing),
      maxLines,
    );
    const element: ResolvedChromeElement = {
      text: eyebrowNorm.text,
      ...prefix,
      ...(eyebrowNorm.href ? { href: eyebrowNorm.href } : {}),
      x: alignChromeText(theme.chrome.eyebrow.align, topWidth, pad, eyebrowNorm.offset?.dx).x,
      y: topY + (eyebrowNorm.offset?.dy ?? 0),
      maxWidth: topMaxWidth,
      ...(maxLines != null ? { maxLines } : {}),
      style,
    };
    topElements.eyebrow = element;
    topY += estimateTextHeight(style.fontSize, lineCount, style.lineHeight) + chromeGap;
  }

  // Title
  const titleNorm = titleNormPeek;
  if (titleNorm) {
    const style = buildTextStyle(
      theme.chrome.title,
      fontFamily,
      theme.chrome.title.color,
      width,
      titleNorm.style,
      crampedTitle ? CRAMPED_TITLE_SCALE : 1,
    );
    const maxLines = titleNorm.style?.maxLines;
    const prefix = chromePrefix(titleNorm.text, theme.chrome.title.prefix);
    const content = (prefix.prefix ?? '') + titleNorm.text;
    const measureTitle = measureChromeRun(
      measureTextFn,
      fontFamily,
      'title',
      style.letterSpacing,
      style.fontFamily,
    );
    // A trailing space can reserve an empty row that wrapText omits from the SVG.
    const rows = / (?:\n|$)/.test(content)
      ? estimateLineCount(content, style, topMaxWidth, measureTitle)
      : wrapText(content, style.fontSize, style.fontWeight, topMaxWidth, measureTitle).length;
    const lineCount = Math.min(rows, maxLines ?? Infinity);
    const element: ResolvedChromeElement = {
      text: titleNorm.text,
      ...prefix,
      ...(titleNorm.href ? { href: titleNorm.href } : {}),
      x: alignChromeText(theme.chrome.title.align, topWidth, pad, titleNorm.offset?.dx).x,
      y: topY + (titleNorm.offset?.dy ?? 0),
      maxWidth: topMaxWidth,
      ...(maxLines != null ? { maxLines } : {}),
      style,
    };
    topElements.title = element;
    topY += estimateTextHeight(style.fontSize, lineCount, style.lineHeight) + chromeGap;
  }

  // Subtitle (hidden in compact mode)
  const subtitleNorm = subtitleNormPeek;
  if (subtitleNorm) {
    const style = buildTextStyle(
      theme.chrome.subtitle,
      fontFamily,
      theme.chrome.subtitle.color,
      width,
      subtitleNorm.style,
    );
    const maxLines = subtitleNorm.style?.maxLines;
    const prefix = chromePrefix(subtitleNorm.text, theme.chrome.subtitle.prefix);
    const lineCount = estimateLineCount(
      (prefix.prefix ?? '') + subtitleNorm.text,
      style,
      topMaxWidth,
      measureChromeRun(measureTextFn, theme.fonts.family, 'subtitle', style.letterSpacing),
      maxLines,
    );
    const element: ResolvedChromeElement = {
      text: subtitleNorm.text,
      ...prefix,
      ...(subtitleNorm.href ? { href: subtitleNorm.href } : {}),
      x: alignChromeText(theme.chrome.subtitle.align, topWidth, pad, subtitleNorm.offset?.dx).x,
      y: topY + (subtitleNorm.offset?.dy ?? 0),
      maxWidth: topMaxWidth,
      ...(maxLines != null ? { maxLines } : {}),
      style,
    };
    topElements.subtitle = element;
    topY += estimateTextHeight(style.fontSize, lineCount, style.lineHeight) + chromeGap;
  }

  // Add chromeToChart gap if there are any top elements. Tighten on narrow
  // viewports so the subtitle doesn't float far above a legend or chart area.
  const hasTopChrome = eyebrowNorm || titleNorm || subtitleNorm;
  const chromeToChart =
    width < COMPACT_WIDTH ? Math.min(theme.spacing.chromeToChart, 2) : theme.spacing.chromeToChart;
  const textTopHeight = hasTopChrome ? topY - pad + chromeToChart - chromeGap : 0;
  const topHeight = topLogo.logo
    ? Math.max(textTopHeight, topLogo.height + chromeToChart)
    : textTopHeight;

  // Bottom chrome text hidden in compact mode, but brand watermark still
  // renders for wide-enough charts. Reserve space so it doesn't overflow.
  if (chromeMode === 'compact') {
    let compactBottom = 0;
    if (watermark && width >= BRAND_MIN_WIDTH) {
      const brandHeight = estimateTextHeight(BRAND_FONT_SIZE, 1);
      compactBottom = theme.spacing.chartToFooter + brandHeight + pad + bottomLegendHeight;
    } else if (bottomLegendHeight > 0) {
      // No bottom chrome content but a bottom legend was reserved upstream.
      // Surface the reservation through bottomHeight so margin math stays
      // additive and consistent with full mode.
      compactBottom = bottomLegendHeight;
    }
    return {
      topHeight,
      bottomHeight: compactBottom,
      ...(watermark
        ? {
            watermark: measuredWatermark(
              theme,
              width,
              pad,
              theme.spacing.chartToFooter + bottomLegendHeight,
              measureText,
            ),
          }
        : {}),
      ...(ruleElement ? { rule: ruleElement } : {}),
      ...topElements,
    };
  }

  // Attribution is measured as a unit. Compare inline versus stacked using
  // the same wrapping model as painted text; ties favor inline. Never reduce
  // an authored font size or remeasure in response to interaction state.
  const startY = theme.spacing.chartToFooter + bottomLegendHeight;
  const brandNorm = normalizeChromeText(chrome.brand);
  const watermarkElement =
    watermark && !brandNorm ? measuredWatermark(theme, width, pad, startY, measureText) : undefined;
  let brandElement: ResolvedChromeElement | undefined;
  if (brandNorm && width >= BRAND_MIN_WIDTH) {
    const style = buildTextStyle(
      theme.chrome.footer,
      fontFamily,
      theme.chrome.footer.color,
      width,
      brandNorm.style,
    );
    style.textAnchor = 'end';
    const measureBrand = measureChromeRun(
      measureTextFn,
      theme.fonts.family,
      'brand',
      style.letterSpacing,
    );
    const naturalWidth = Math.max(
      ...brandNorm.text
        .split('\n')
        .map(
          (line) =>
            measureBrand?.(line, style.fontSize, style.fontWeight, style.fontFamily).width ??
            line.length * estimateCharWidth(style.fontSize, style.fontWeight),
        ),
    );
    brandElement = {
      text: brandNorm.text,
      ...(brandNorm.href ? { href: brandNorm.href } : {}),
      x: width - pad + (brandNorm.offset?.dx ?? 0),
      y: startY + (brandNorm.offset?.dy ?? 0),
      maxWidth: Math.max(1, Math.min(maxWidth, naturalWidth)),
      ...(brandNorm.style?.maxLines != null ? { maxLines: brandNorm.style.maxLines } : {}),
      style,
    };
  }
  const brand = brandElement ?? watermarkElement;
  const gap = Math.max(12, chromeGap);
  const brandHeight = brand
    ? estimateTextHeight(
        brand.style.fontSize,
        estimateLineCount(
          brand.text,
          brand.style,
          brand.maxWidth,
          measureChromeRun(measureTextFn, theme.fonts.family, 'brand', brand.style.letterSpacing),
          brand.maxLines,
        ),
        brand.style.lineHeight,
      )
    : 0;
  const rightLogo = planBottomRightLogo(
    logo,
    brand?.maxWidth ?? 0,
    brandHeight,
    width - pad * 2,
    gap,
    startY,
  );
  if (brand) brand.x -= rightLogo.brandShift;
  const items = (['source', 'byline', 'footer'] as const).flatMap((key) => {
    const norm = normalizeChromeText(chrome[key]);
    return norm
      ? [
          {
            key,
            norm,
            style: buildTextStyle(
              theme.chrome[key],
              fontFamily,
              theme.chrome[key].color,
              width,
              norm.style,
            ),
          },
        ]
      : [];
  });
  // Account for authored horizontal movement when deciding fit. Explicit
  // offsets still win; the planner doesn't silently rewrite their intent.
  const inlineWidth = brand
    ? Math.max(0, brand.x - brand.maxWidth - gap - pad)
    : rightLogo.reservedWidth > 0
      ? Math.max(0, width - pad * 2 - rightLogo.reservedWidth)
      : maxWidth;
  function resolveItems(availableWidth: number) {
    const elements: Partial<Pick<ResolvedChrome, 'source' | 'byline' | 'footer'>> = {};
    let y = startY;
    let extent = startY;
    for (const { key, norm, style } of items) {
      const available = Math.max(1, availableWidth - Math.max(0, norm.offset?.dx ?? 0));
      const prefix = chromePrefix(norm.text, theme.chrome[key].prefix);
      const count = estimateLineCount(
        (prefix.prefix ?? '') + norm.text,
        style,
        available,
        measureChromeRun(measureTextFn, theme.fonts.family, key, style.letterSpacing),
        norm.style?.maxLines,
      );
      const height = estimateTextHeight(style.fontSize, count, style.lineHeight);
      const itemY = y + (norm.offset?.dy ?? 0);
      elements[key] = {
        text: norm.text,
        ...prefix,
        ...(norm.href ? { href: norm.href } : {}),
        x: alignChromeText(theme.chrome[key].align, width, pad, norm.offset?.dx).x,
        y: itemY,
        maxWidth: available,
        ...(norm.style?.maxLines != null ? { maxLines: norm.style.maxLines } : {}),
        style,
      };
      extent = Math.max(extent, itemY + height);
      y += height + chromeGap;
    }
    return {
      elements,
      extent,
      height: items.length ? Math.max(y - chromeGap, extent) - startY : 0,
    };
  }
  const full = resolveItems(maxWidth);
  const inline = resolveItems(inlineWidth);
  const rowHeight = rightLogo.height;
  const inlineHeight = Math.max(inline.height, (brand?.y ?? startY) - startY + rowHeight);
  const stackedHeight =
    full.height +
    (items.length ? chromeGap : 0) +
    rowHeight +
    Math.max(0, brandNorm?.offset?.dy ?? 0);
  const allLeft = items.every(
    ({ key }) => !theme.chrome[key].align || theme.chrome[key].align === 'left',
  );
  const hasAttribution = !!brand || !!rightLogo.logo;
  const stacked =
    items.length > 0 &&
    (!allLeft ||
      rightLogo.ownRow ||
      (hasAttribution && (inlineWidth < 40 || stackedHeight < inlineHeight)));
  const bottomElements = stacked ? full.elements : inline.elements;
  if (stacked && brand) brand.y += full.height + chromeGap;
  let contentHeight = stacked ? (hasAttribution ? stackedHeight : full.height) : inlineHeight;
  const bottomLeftLogo = planBottomLeftLogo(
    logo,
    startY + contentHeight,
    chromeGap,
    !!(items.length || brand),
  );
  contentHeight += bottomLeftLogo.height;
  const positionedLogo =
    topLogo.logo ??
    planBottomRightLogo(
      logo,
      brand?.maxWidth ?? 0,
      brandHeight,
      width - pad * 2,
      gap,
      startY + (stacked ? full.height + chromeGap : 0),
    ).logo ??
    bottomLeftLogo.logo;
  const hasBottom = items.length || brand || logo?.position.startsWith('bottom');
  const bottomHeight = hasBottom ? startY + contentHeight + pad : bottomLegendHeight;

  return {
    topHeight,
    bottomHeight,
    ...(ruleElement ? { rule: ruleElement } : {}),
    ...topElements,
    ...bottomElements,
    ...(brandElement ? { brand: brandElement } : {}),
    ...(watermarkElement ? { watermark: watermarkElement } : {}),
    ...(hasBottom ? { attributionLayout: stacked ? 'stacked' : 'inline' } : {}),
    ...(positionedLogo ? { logo: positionedLogo } : {}),
  };
}
