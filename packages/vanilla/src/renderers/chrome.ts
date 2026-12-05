import { createRenderContext, type RenderContext } from '../render-context';
/**
 * Chrome rendering: title, subtitle, source, byline, footer.
 */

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
import { FOCUSABLE_SELECTOR, hasFocusableDescendant } from '../a11y/focusable';
import { applyTextStyle, createSVGElement, setAttrs, XLINK_NS } from './svg-dom';

/** Lift controls in paint order, retaining the SVG context their artwork needs. */
export function liftSVGControls(svg: SVGElement, graphic: SVGElement, ctx: RenderContext): void {
  function lift(layer: Element, parents: Element[]): void {
    const hasControls = hasFocusableDescendant(layer);
    if (
      layer.matches(FOCUSABLE_SELECTOR) ||
      (hasControls && layer.matches('.oc-legend, g[role="list"]'))
    ) {
      let parent = svg;
      for (const ancestor of parents) {
        const className = ['oc-chrome', 'oc-annotations'].find((name) =>
          ancestor.classList.contains(name),
        );
        const transform = ancestor.getAttribute('transform');
        const clip = ancestor.getAttribute('clip-path');
        if (!className && !transform && !clip) continue;
        const wrapper = createSVGElement('g', ctx.factory);
        if (className) wrapper.setAttribute('class', className);
        if (transform) wrapper.setAttribute('transform', transform);
        if (clip) wrapper.setAttribute('clip-path', clip);
        parent.appendChild(wrapper);
        parent = wrapper;
      }
      const panel = parents.find((ancestor) => ancestor.classList.contains('oc-facet-panel'));
      if (
        parent !== svg &&
        layer.matches('.oc-annotation[tabindex]') &&
        (panel ?? graphic).querySelector('.oc-mark-labels text')
      ) {
        // A value label can cover the marker. Draw the same geometry at its
        // original depth and keep the live, hit-testable button in its wrapper.
        // Referencing the button also preserves tween and note-emphasis updates.
        const id = ctx.ids.next('oc-note-paint');
        layer.setAttribute('id', id);
        const paint = createSVGElement('use', ctx.factory);
        setAttrs(paint, {
          href: `#${id}`,
          'aria-hidden': 'true',
          'pointer-events': 'none',
        });
        layer.parentNode?.insertBefore(paint, layer);
        parent.setAttribute('opacity', '0');
      }
      parent.appendChild(layer);
    } else if (hasControls) {
      for (const child of Array.from(layer.children)) lift(child, [...parents, layer]);
    }
  }

  for (const layer of Array.from(graphic.children)) lift(layer, []);
}

/** Return the authored chrome text with its resolved display prefix. */
export function chromeText(element: ResolvedChromeElement): string {
  return (element.prefix ?? '') + element.text;
}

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
  const family = element.style.fontFamily === ctx.bodyFamily ? undefined : element.style.fontFamily;
  const measureChromeText: MeasureTextFn | undefined = measureText
    ? (text, size, weight) => measureText(text, size, weight, family)
    : undefined;

  const lines = wrapText(
    renderedText,
    element.style.fontSize,
    element.style.fontWeight,
    element.maxWidth,
    measureChromeText,
  );

  // Cap wrapped output to maxLines, truncating the last kept line with an
  // ellipsis so it fits maxWidth. Only when the natural wrap exceeds the cap.
  let truncated = false;
  if (element.maxLines != null && lines.length > element.maxLines) {
    truncated = true;
    lines.length = element.maxLines;
    const lastIndex = element.maxLines - 1;
    const measure = measureText
      ? (text: string, fontSize: number, fontWeight?: number) =>
          measureText(text, fontSize, fontWeight, family).width
      : undefined;
    // Content was dropped, so the last kept line always gets an ellipsis.
    // Append it first, then shrink to fit maxWidth if the combined string
    // overflows.
    const withEllipsis = `${lines[lastIndex]}…`;
    lines[lastIndex] = truncateToWidth(
      withEllipsis,
      element.maxWidth,
      element.style.fontSize,
      element.style.fontWeight,
      measure,
    );
  }

  if (lines.length === 1 && !truncated) {
    text.textContent = renderedText;
  } else if (lines.length === 1) {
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

/** Render the editorial rule and eyebrow into the chrome group. */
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
    const family =
      eyebrow.style.fontFamily === ctx.bodyFamily ? undefined : eyebrow.style.fontFamily;
    const text = chromeText(eyebrow).toUpperCase();
    const measure: MeasureTextFn | undefined = measureText
      ? (value, size, weight) => measureText(value, size, weight, family)
      : undefined;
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
  if (chrome.footnotes && chrome.footnotes.length > 0) {
    const fontSize = layout.theme.fonts.sizes.small;
    const pad = layout.theme.spacing.padding;
    const lineHeight = fontSize * FOOTNOTE_LINE_HEIGHT;
    const style = {
      fontFamily: layout.theme.fonts.family,
      fontSize,
      fontWeight: layout.theme.fonts.weights.normal,
      fill: layout.theme.chrome.source.color,
      lineHeight: FOOTNOTE_LINE_HEIGHT,
      textAnchor: 'start' as const,
    };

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
      const el = createSVGElement('text', ctx.factory);
      el.setAttribute('class', 'oc-footnotes');
      el.setAttribute('role', 'listitem');
      if (interactive && !layout.a11y.hidden) el.setAttribute('tabindex', '0');
      el.setAttribute(
        'aria-label',
        `${f.index}. ${f.text.replaceAll('**', '')}${f.subtitle ? `. ${f.subtitle.replaceAll('**', '')}` : ''}`,
      );
      if (f.specIndex !== undefined) el.setAttribute('data-note-spec-index', String(f.specIndex));
      if (f.id !== undefined) el.setAttribute('data-note-id', f.id);
      setAttrs(el, { x: pad, y });
      applyTextStyle(el, style);
      const lines = f.lines ?? [`${f.index}. ${f.text}`];
      lines.forEach((line, index) => {
        const span = createSVGElement('tspan', ctx.factory);
        setAttrs(span, { x: pad, dy: index === 0 ? 0 : lineHeight });
        const runs = f.spans?.[index];
        if (runs) {
          for (const run of runs) {
            const part = createSVGElement('tspan', ctx.factory);
            if (run.bold) part.setAttribute('font-weight', '700');
            part.textContent = run.text;
            span.appendChild(part);
          }
        } else span.textContent = line;
        el.appendChild(span);
      });
      noteLine += f.lines?.length ?? 1;
      list.appendChild(el);
    }
  }

  let summaryLine = noteLine;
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
