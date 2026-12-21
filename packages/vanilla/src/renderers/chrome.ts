/** Draws SVG chrome in the bands reserved by the layout. */

import type {
  ChartLayout,
  MeasureTextFn,
  ResolvedChrome,
  ResolvedChromeElement,
} from '@opendata-ai/openchart-core';
import {
  computeNoteBandHeight,
  estimateTextWidth,
  FOOTNOTE_LINE_HEIGHT,
  isSafeLink,
  textAscent,
  truncateToWidth,
  wrapText,
} from '@opendata-ai/openchart-core';
import { measureChromeRun, noteLineHeight } from '@opendata-ai/openchart-core/internal';
import { createRenderContext, type RenderContext } from '../render-context';
import { resolvedSurface } from '../theme-tokens';
import { renderNoteDisc } from './annotation-note';
import { applyTextStyle, createSVGElement, setAttrs, XLINK_NS } from './svg-dom';

/** Return the authored chrome text with its resolved display prefix. */
export function chromeText(element: ResolvedChromeElement): string {
  return (element.prefix ?? '') + element.text;
}

/**
 * Move one word only when two remain and the final pair fits its existing row.
 * @throws Propagates errors from the supplied text measurer.
 */
function balanceLastLine(
  lines: string[],
  content: string,
  element: ResolvedChromeElement,
  measure: MeasureTextFn,
): void {
  if (lines.length < 2 || element.maxLines != null) return;
  // Only ordinary single spaces are safe to move across a line boundary.
  if (!/^\S+( \S+)*$/u.test(content)) return;
  const last = lines.length - 1;
  if (lines[last].includes(' ')) return;
  const previous = lines[last - 1].split(' ');
  if (previous.length < 3) return;

  const pair = `${previous.pop()} ${lines[last]}`;
  const { fontSize, fontWeight } = element.style;
  if (measure(pair, fontSize, fontWeight).width <= element.maxWidth) {
    lines[last - 1] = previous.join(' ');
    lines[last] = pair;
  }
}

/** Resolve the visible lines without changing the measured element. */
function chromeLines(
  content: string,
  element: ResolvedChromeElement,
  role: string,
  measure?: MeasureTextFn,
): string[] {
  const { maxWidth, maxLines, style } = element;
  const { fontSize, fontWeight } = style;
  const lines = wrapText(content, fontSize, fontWeight, maxWidth, measure);
  if (maxLines != null && lines.length > maxLines) {
    const width = measure
      ? (text: string, size: number, weight?: number) => measure(text, size, weight).width
      : undefined;
    lines.length = maxLines;
    const last = maxLines - 1;
    lines[last] = truncateToWidth(`${lines[last]}…`, maxWidth, fontSize, fontWeight, width);
    return lines;
  }
  // A single untruncated row retains the original whitespace.
  if (lines.length === 1) return [content];
  // Avoid leaving a unit such as (%) on its own without reflowing subtitle prose.
  if (
    measure &&
    (role === 'title' || (role === 'subtitle' && !/[\p{L}\p{N}]/u.test(lines[lines.length - 1])))
  )
    balanceLastLine(lines, content, element, measure);
  return lines;
}

/**
 * Draws one positioned chrome element, respecting authored breaks and line caps.
 * @throws Propagates errors from the supplied text measurer or SVG factory.
 */
export function renderChromeElement(
  parent: SVGElement,
  element: ResolvedChromeElement,
  className: string,
  chromeKey: string,
  measureText?: MeasureTextFn,
  uppercase = false,
  ctx: RenderContext = createRenderContext(),
): void {
  const text = createSVGElement('text', ctx.factory);
  // element.y is the TOP of the text box; convert to the alphabetic baseline
  // here instead of relying on dominant-baseline:hanging, which WebKit
  // positions from different font metrics and never inherits into tspans.
  setAttrs(text, { x: element.x, y: element.y + textAscent(element.style.fontSize) });
  applyTextStyle(text, element.style);
  text.setAttribute('class', className);
  text.setAttribute('data-chrome-key', chromeKey);

  // happy-dom doesn't apply CSS text-transform inside SVG measurement, so
  // pre-uppercase the rendered text for elements that style as uppercase.
  // Browsers honor the CSS rule too, so this is double-applied harmlessly.
  const content = chromeText(element);
  const renderedText = uppercase ? content.toUpperCase() : content;
  const measureChromeText = measureChromeRun(
    measureText,
    ctx.bodyFamily,
    chromeKey,
    element.style.letterSpacing,
    element.style.fontFamily,
  );

  const lines = chromeLines(renderedText, element, chromeKey, measureChromeText);
  if (lines.length === 1) {
    text.textContent = lines[0];
  } else {
    const lineHeight = element.style.fontSize * (element.style.lineHeight ?? 1.3);
    for (let i = 0; i < lines.length; i++) {
      const tspan = createSVGElement('tspan', ctx.factory);
      setAttrs(tspan, { x: element.x, dy: i === 0 ? 0 : lineHeight });
      tspan.textContent = lines[i];
      text.appendChild(tspan);
    }
  }

  if (element.href && isSafeLink(element.href)) {
    const link = createSVGElement('a', ctx.factory);
    link.setAttribute('class', 'oc-chrome-link');
    link.setAttribute('href', element.href);
    link.setAttributeNS(XLINK_NS, 'xlink:href', element.href);
    link.setAttribute('target', '_blank');
    link.setAttribute('rel', 'noopener noreferrer');
    link.appendChild(text);
    parent.appendChild(link);
  } else {
    parent.appendChild(text);
  }
}

/**
 * Render the editorial rule and eyebrow into the chrome group.
 * @throws Propagates errors from the supplied text measurer or SVG factory.
 */
export function renderChromeRuleAndEyebrow(
  g: SVGElement,
  chrome: ResolvedChrome,
  measureText?: MeasureTextFn,
  ctx: RenderContext = createRenderContext(),
): void {
  // Editorial rule: a short colored bar above the top chrome block.
  if (chrome.rule) {
    const rule = createSVGElement('rect', ctx.factory);
    rule.setAttribute('class', 'oc-chrome-rule');
    setAttrs(rule, {
      x: chrome.rule.x,
      y: chrome.rule.y,
      width: chrome.rule.width,
      height: chrome.rule.thickness,
    });
    rule.setAttribute('fill', chrome.rule.color);
    rule.setAttribute('shape-rendering', 'crispEdges');
    g.appendChild(rule);
  }

  // Top chrome: render at their stored y positions (already absolute)
  if (chrome.eyebrow && chrome.rule) {
    // The rule already carries the accent above the block; a dot as well is
    // two pieces of furniture saying the same thing.
    renderChromeElement(g, chrome.eyebrow, 'oc-eyebrow', 'eyebrow', measureText, true, ctx);
  } else if (chrome.eyebrow) {
    // Leading accent dot — matches the editorial design system mock.
    // eyebrow.y is the top of the text box. Visual center is roughly
    // y + fontSize * 0.55 (cap height).
    const eyebrow = chrome.eyebrow;
    const dotR = 3;
    const dotGap = 8;
    const text = chromeText(eyebrow).toUpperCase();
    const measure = measureChromeRun(
      measureText,
      ctx.bodyFamily,
      'eyebrow',
      eyebrow.style.letterSpacing,
      eyebrow.style.fontFamily,
    );
    const lines = wrapText(
      text,
      eyebrow.style.fontSize,
      eyebrow.style.fontWeight,
      eyebrow.maxWidth,
      measure,
    );
    const firstWidth =
      measure?.(lines[0], eyebrow.style.fontSize, eyebrow.style.fontWeight).width ??
      estimateTextWidth(lines[0], eyebrow.style.fontSize, eyebrow.style.fontWeight);
    const start =
      eyebrow.style.textAnchor === 'middle'
        ? eyebrow.x - firstWidth / 2
        : eyebrow.style.textAnchor === 'end'
          ? eyebrow.x - firstWidth
          : eyebrow.x;
    const dotX =
      eyebrow.style.textAnchor === 'middle' || eyebrow.style.textAnchor === 'end'
        ? start - dotGap - dotR
        : eyebrow.x + dotR;
    const dotY = eyebrow.y + eyebrow.style.fontSize * 0.42;
    const dot = createSVGElement('circle', ctx.factory);
    dot.setAttribute('class', 'oc-eyebrow-dot');
    setAttrs(dot, { cx: dotX, cy: dotY, r: dotR });
    dot.setAttribute('fill', eyebrow.style.fill ?? 'currentColor');
    g.appendChild(dot);

    const shifted: ResolvedChromeElement = {
      ...eyebrow,
      x:
        eyebrow.style.textAnchor === 'middle' || eyebrow.style.textAnchor === 'end'
          ? eyebrow.x
          : eyebrow.x + dotR * 2 + dotGap,
    };
    renderChromeElement(g, shifted, 'oc-eyebrow', 'eyebrow', measureText, true, ctx);
  }
}

/**
 * Draws top and bottom chrome around a compiled chart.
 * @throws Propagates errors from the layout measurer or SVG factory.
 */
export function renderChrome(
  parent: SVGElement,
  layout: ChartLayout,
  interactive = true,
  ctx: RenderContext = createRenderContext(),
): void {
  const g = createSVGElement('g', ctx.factory);
  g.setAttribute('class', 'oc-chrome');

  const { chrome, measureText } = layout;
  ctx.bodyFamily = layout.theme.fonts.family;
  renderChromeRuleAndEyebrow(g, chrome, measureText, ctx);
  if (chrome.title) {
    renderChromeElement(g, chrome.title, 'oc-title', 'title', measureText, undefined, ctx);
  }
  if (chrome.subtitle) {
    renderChromeElement(g, chrome.subtitle, 'oc-subtitle', 'subtitle', measureText, undefined, ctx);
  }

  const bottomOffset = layout.chrome.bottomAnchorY ?? layout.area.y + layout.area.height;

  // Footnotes from auto-thinned annotations, rendered above source/byline.
  // Each footnote gets its own line to avoid horizontal overflow.
  const bandHeight =
    layout.chrome.noteBandHeight ?? computeNoteBandHeight(layout.chrome, layout.theme);
  let noteLine = 0;
  const small = layout.theme.fonts.sizes.small;
  const lines = chrome.footnotes?.reduce((n, f) => n + (f.lines?.length ?? 1), 0) ?? 0;
  const summaries = chrome.seriesSummary?.reduce((n, f) => n + f.lines.length, 0) ?? 0;
  const space = bandHeight - summaries * small * FOOTNOTE_LINE_HEIGHT - 4;
  const lineHeight = lines
    ? Math.min(noteLineHeight(small), Math.max(small * FOOTNOTE_LINE_HEIGHT, space / lines))
    : 0;
  if (chrome.footnotes && chrome.footnotes.length > 0) {
    const fontSize = layout.theme.fonts.sizes.small;
    const pad = layout.theme.spacing.padding;

    const style = {
      fontFamily: layout.theme.fonts.family,
      fontSize,
      fontWeight: layout.theme.fonts.weights.normal,
      fill: layout.theme.chrome.source.color,
      lineHeight: FOOTNOTE_LINE_HEIGHT,
      textAnchor: 'start' as const,
    };

    const notes = layout.facet?.panels.flatMap((panel) => panel.annotations) ?? layout.annotations;
    const ink = new Map(
      notes
        .filter((note) => note.footnoteIndex !== undefined)
        .map((note) => [note.footnoteIndex, note.label?.style.fill]),
    );
    const list = createSVGElement('g', ctx.factory);
    list.setAttribute('role', 'list');
    list.setAttribute('aria-label', 'Annotation notes, in source order');
    g.appendChild(list);
    for (let i = 0; i < chrome.footnotes.length; i++) {
      const f = chrome.footnotes[i];
      const y =
        bottomOffset +
        layout.theme.spacing.chartToFooter +
        textAscent(fontSize) +
        noteLine * lineHeight;
      const el = createSVGElement('g', ctx.factory);
      el.setAttribute('class', 'oc-footnotes');
      el.setAttribute('role', 'listitem');
      if (interactive && !layout.a11y.hidden) el.setAttribute('tabindex', '0');
      el.setAttribute(
        'aria-label',
        `${f.index}. ${f.text.replaceAll('**', '')}${f.subtitle ? `. ${f.subtitle.replaceAll('**', '')}` : ''}`,
      );
      if (f.specIndex !== undefined) el.setAttribute('data-note-spec-index', String(f.specIndex));
      if (f.id !== undefined) el.setAttribute('data-note-id', f.id);
      renderNoteDisc(
        el,
        { x: pad + 8, y: y - fontSize * 0.35 },
        f.index,
        ink.get(f.index) ?? layout.theme.colors.annotationLabel,
        resolvedSurface(layout.theme),
        style.fontFamily,
        ctx,
        false,
        Math.min(8, (lineHeight - Math.min(2, lineHeight / 2)) / 2),
      );
      const body = createSVGElement('text', ctx.factory);
      const x = pad + 22;
      setAttrs(body, { class: 'oc-footnote-body', x, y });
      applyTextStyle(body, style);
      el.appendChild(body);
      const prefix = `${f.index}. `;
      const bodyText = (text: string) =>
        text.startsWith(prefix) ? text.slice(prefix.length) : text;
      const lines = f.lines ?? [`${f.index}. ${f.text}`];
      lines.forEach((line, index) => {
        const span = createSVGElement('tspan', ctx.factory);
        setAttrs(span, { x, dy: index === 0 ? 0 : lineHeight });
        const runs = f.spans?.[index];
        if (runs) {
          for (const run of runs) {
            const part = createSVGElement('tspan', ctx.factory);
            if (run.bold) part.setAttribute('font-weight', '700');
            part.textContent = index === 0 && run === runs[0] ? bodyText(run.text) : run.text;
            span.appendChild(part);
          }
        } else span.textContent = index === 0 ? bodyText(line) : line;
        body.appendChild(span);
      });
      noteLine += f.lines?.length ?? 1;
      list.appendChild(el);
    }
  }

  let summaryLine = 0;
  for (const entry of chrome.seriesSummary ?? []) {
    const size = layout.theme.fonts.sizes.small;
    const el = createSVGElement('text', ctx.factory);
    el.setAttribute('class', 'oc-series-summary');
    el.setAttribute('data-series', entry.key);
    setAttrs(el, {
      x: layout.theme.spacing.padding,
      y:
        bottomOffset +
        layout.theme.spacing.chartToFooter +
        textAscent(size) +
        noteLine * lineHeight +
        summaryLine * size * FOOTNOTE_LINE_HEIGHT,
    });
    applyTextStyle(el, {
      fontFamily: layout.theme.fonts.family,
      fontSize: size,
      fontWeight: 500,
      lineHeight: FOOTNOTE_LINE_HEIGHT,
      fill: entry.color,
    });
    entry.lines.forEach((line, index) => {
      const span = createSVGElement('tspan', ctx.factory);
      setAttrs(span, {
        x: layout.theme.spacing.padding,
        dy: index === 0 ? 0 : size * FOOTNOTE_LINE_HEIGHT,
      });
      span.textContent = line;
      el.appendChild(span);
    });
    summaryLine += entry.lines.length;
    g.appendChild(el);
  }

  if (chrome.source) {
    renderChromeElement(
      g,
      { ...chrome.source, y: bottomOffset + chrome.source.y + bandHeight },
      'oc-source',
      'source',
      measureText,
      undefined,
      ctx,
    );
  }
  if (chrome.byline) {
    renderChromeElement(
      g,
      { ...chrome.byline, y: bottomOffset + chrome.byline.y + bandHeight },
      'oc-byline',
      'byline',
      measureText,
      undefined,
      ctx,
    );
  }
  if (chrome.footer) {
    renderChromeElement(
      g,
      { ...chrome.footer, y: bottomOffset + chrome.footer.y + bandHeight },
      'oc-footer',
      'footer',
      measureText,
      undefined,
      ctx,
    );
  }
  if (chrome.brand) {
    const brandY = bottomOffset + chrome.brand.y + bandHeight;
    renderChromeElement(
      g,
      { ...chrome.brand, y: brandY },
      'oc-brand',
      'brand',
      measureText,
      undefined,
      ctx,
    );
  }

  parent.appendChild(g);
}
