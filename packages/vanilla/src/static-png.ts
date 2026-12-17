import { isLayerSpec, type ResolvedTheme } from '@opendata-ai/openchart-core';
import {
  checkHostDefaults,
  checkThemeOverrides,
  resolveThemeScope,
} from '@opendata-ai/openchart-core/internal';
import { resolveLayerTheme } from '@opendata-ai/openchart-engine';
import { inlineStaticStyles, type StaticRenderOptions } from './static-common';
import {
  GEOMETRY_ATTRIBUTES,
  roundGeometryValue,
  StaticElement,
  StaticText,
  serialize,
} from './static-dom';
import {
  loadStaticFonts,
  type StaticFont,
  StaticFontError,
  shapeStaticText,
} from './static-measure';
import { renderStaticParts, type StaticSpec } from './static-render';
import { buildThemeStyleBlock } from './theme-style-block';

export interface StaticPNGOptions
  extends Omit<StaticRenderOptions, 'width' | 'height' | 'measureText'> {
  width: number;
  /** Output viewport height; tables keep their natural row height inside it. */
  height: number;
  /** Pixels per CSS pixel. Defaults to 2, matching browser PNG export. */
  scale?: number;
  fonts: StaticFont[];
}

/** Invalid PNG viewport or scale. Compiler errors are propagated unchanged. */
export class StaticPNGError extends RangeError {
  override readonly name = 'StaticPNGError';
}

/**
 * Render the static SVG as PNG without a DOM, system fonts or native binaries.
 * Text is shaped and outlined with the same supplied faces used for layout.
 * Output dimensions are rounded width*scale by height*scale, including tables.
 */
export async function renderStaticPNG(
  spec: StaticSpec,
  options: StaticPNGOptions,
): Promise<Uint8Array> {
  for (const [name, value] of Object.entries({
    width: options?.width,
    height: options?.height,
    scale: options?.scale === undefined ? 2 : options.scale,
  }))
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0)
      throw new StaticPNGError(`${name} must be a positive finite number.`);
  const scale = options.scale === undefined ? 2 : options.scale;
  const width = Math.round(options.width * scale),
    height = Math.round(options.height * scale);
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > 32768 ||
    height > 32768 ||
    width * height > 67108864
  )
    throw new StaticPNGError(
      'PNG dimensions must be 1–32768 pixels per side and at most 67,108,864 pixels. Reduce width, height or scale.',
    );
  const { fonts: suppliedFonts, scale: _scale, ...renderOptions } = options;
  const fonts = loadStaticFonts(suppliedFonts);
  let resolvedTheme: ResolvedTheme | undefined;
  const getTheme = () => {
    if (!resolvedTheme) {
      // A measurement without a family can run before a layout exists. The
      // compiler owns diagnostics, so this fallback only reads checked values.
      resolvedTheme = resolveThemeScope({
        specTheme: isLayerSpec(spec) ? resolveLayerTheme(spec) : spec.theme,
        theme: checkThemeOverrides(options.theme, '/options/theme').value,
        hostTheme: checkHostDefaults(options.hostTheme, '/hostTheme').value,
        darkMode: options.darkMode === 'force',
      });
    }
    return resolvedTheme;
  };
  const { svg, theme } = renderStaticParts(spec, {
    ...renderOptions,
    measureText: (text, size, weight, family, numeric) =>
      fonts.measure(text, size, weight, family ?? getTheme().fonts.family, numeric),
  });
  const root = svg as unknown as StaticElement;
  // Maps use the same CSS theme block as browser exports. Resolve its roles
  // to presentation attributes before outlining, as the chart/table path does.
  if (!root.classList.contains('oc-race')) inlineStaticStyles(svg, theme);
  resolveStaticStyles(root, buildThemeStyleBlock(theme));
  // Preserve the SVG's geometry precision before adding font-unit transforms.
  // Rounding a 12/2048 glyph scale to three decimals changes its size by 2.4%.
  const precision = options.precision === undefined ? 3 : options.precision;
  for (const element of [root, ...root.querySelectorAll('*')])
    for (const [name, value] of element.attributes)
      if (GEOMETRY_ATTRIBUTES.has(name))
        element.setAttribute(name, roundGeometryValue(value, precision));
  outlineText(root, fonts);
  // Tables and some auto-growing charts have a natural SVG height. A PNG's
  // explicitly requested viewport clips that geometry, rather than stretching it.
  root.setAttribute('width', String(width));
  root.setAttribute('height', String(height));
  root.setAttribute('viewBox', `0 0 ${options.width} ${options.height}`);
  const { Resvg } = await import('@cf-wasm/resvg/node').catch((cause: unknown) => {
    throw new StaticPNGError(
      'Cannot load optional peer "@cf-wasm/resvg". Install it with: npm install @cf-wasm/resvg.',
      { cause },
    );
  });
  const renderer = await Resvg.async(serialize(root, { precision: null }), {
    font: { loadSystemFonts: false },
  });
  try {
    const rendered = renderer.render();
    try {
      return rendered.asPng().slice();
    } finally {
      rendered.free();
    }
  } finally {
    renderer.free();
  }
}

function inherited(el: StaticElement, property: string, fallback: string): string {
  for (let node: StaticElement | null = el; node; node = node.parentNode) {
    const value = node.style.getPropertyValue(property) || node.getAttribute(property);
    if (value) return value;
  }
  return fallback;
}

/** Resolve the generated static styles and CSS variables that resvg cannot read. */
function resolveStaticStyles(root: StaticElement, defaults: string): void {
  const elements = [root, ...root.querySelectorAll('*')];
  const styles = root.querySelectorAll('style');
  const variables = new Map<string, string>();
  for (const match of defaults.matchAll(/(--[\w-]+):\s*([^;{}]+);/g))
    variables.set(match[1], match[2]);
  for (const style of styles) {
    for (const rule of style.textContent.matchAll(/([^{}]+)\{([^}]+)\}/g)) {
      // The per-call root prefix only scopes rules to this already isolated tree.
      const selectors = rule[1].replaceAll(`#${root.id.replaceAll('.', '\\.')}`, '').trim();
      const declarations = rule[2].split(';').flatMap((part) => {
        const colon = part.indexOf(':');
        return colon < 0 ? [] : [[part.slice(0, colon).trim(), part.slice(colon + 1).trim()]];
      });
      for (const el of elements)
        if (selectors && el.matches(selectors))
          for (const [property, value] of declarations) {
            if (property.startsWith('--')) el.style.setProperty(property, value);
            else if (!el.style.getPropertyValue(property)) el.setAttribute(property, value);
          }
    }
    style.remove();
  }
  for (const el of elements)
    for (const [name, original] of el.attributes) {
      let value = original;
      // Generated paint variables have literal fallbacks or nested var() values.
      // Resolve inside out, with a bound for cycles in authored custom properties.
      for (let i = 0; i < 16 && value.includes('var('); i++) {
        const next = value.replace(
          /var\((--[\w-]+)(?:,\s*([^()]*))?\)/g,
          (_match, property: string, fallback: string | undefined) =>
            inherited(el, property, variables.get(property) ?? fallback ?? ''),
        );
        if (next === value) break;
        value = next;
      }
      if (value !== original) el.setAttribute(name, value);
    }
}

function length(value: string | null, size: number): number {
  if (!value || value === 'normal') return 0;
  return parseFloat(value) * (value.endsWith('em') ? size : 1);
}

/** SVG's default whitespace processing spans text nodes, including rich tspans. */
function normalizeWhitespace(text: StaticElement): void {
  const nodes: { node: StaticText; preserve: boolean }[] = [];
  const collect = (el: StaticElement) => {
    const preserve =
      inherited(el, 'xml:space', 'default') === 'preserve' ||
      /^(pre|break-spaces)/.test(inherited(el, 'white-space', 'normal'));
    for (const node of el.childNodes) {
      if (node instanceof StaticText) nodes.push({ node, preserve });
      else if (['tspan', 'a'].includes(node.tagName)) collect(node);
    }
  };
  collect(text);
  let previousSpace = true;
  for (const { node, preserve } of nodes) {
    let value = node.data.replace(/[\t\r\n]/g, ' ');
    if (!preserve) {
      value = value.replace(/ +/g, ' ');
      if (previousSpace) value = value.replace(/^ /, '');
    }
    node.data = value;
    if (value) previousSpace = value.endsWith(' ');
  }
  for (let i = nodes.length - 1; i >= 0; i--) {
    const { node, preserve } = nodes[i];
    if (node.data) {
      if (!preserve) node.data = node.data.replace(/ $/, '');
      break;
    }
  }
}

/** Outline the text vocabulary emitted by OpenChart (including nested rich tspans). */
function outlineText(root: StaticElement, fonts: ReturnType<typeof loadStaticFonts>): void {
  for (const text of root.querySelectorAll('text')) {
    normalizeWhitespace(text);
    const group = new StaticElement('g');
    for (const [name, value] of text.attributes) group.setAttribute(name, value);
    let x = 0,
      y = 0;
    const chunks: { group: StaticElement; advance: number; anchor: string }[] = [];
    let chunk: (typeof chunks)[number];
    const visit = (el: StaticElement, target: StaticElement) => {
      const size = parseFloat(inherited(el, 'font-size', '16'));
      if (el === text || el.hasAttribute('x') || el.hasAttribute('y')) {
        if (el.hasAttribute('x')) x = length(el.getAttribute('x'), size);
        if (el.hasAttribute('y')) y = length(el.getAttribute('y'), size);
        chunk = {
          group: new StaticElement('g'),
          advance: 0,
          anchor: inherited(el, 'text-anchor', 'start'),
        };
        chunks.push(chunk);
        target.appendChild(chunk.group);
      }
      const dx = length(el.getAttribute('dx'), size);
      if (el !== text && !el.hasAttribute('x') && !el.hasAttribute('y') && chunk.advance)
        chunk.advance += dx;
      x += dx;
      y += length(el.getAttribute('dy'), size);
      const fontFamily = inherited(el, 'font-family', '');
      const rawWeight = inherited(el, 'font-weight', '400');
      const font = fonts.select(
        fontFamily,
        rawWeight === 'bold' ? 700 : parseFloat(rawWeight),
        inherited(el, 'font-style', 'normal'),
        size,
      );
      const factor = size / font.unitsPerEm;
      for (const node of el.childNodes) {
        if (node instanceof StaticText) {
          try {
            const spacing = length(inherited(el, 'letter-spacing', '0'), size);
            const features = {
              tnum: inherited(el, 'font-variant-numeric', 'normal').includes('tabular-nums'),
              ...(spacing ? { liga: false, clig: false, dlig: false, hlig: false } : {}),
            };
            const run = shapeStaticText(font, node.data, features);
            const baseline = inherited(el, 'dominant-baseline', 'auto');
            const shift =
              baseline === 'middle'
                ? (font.xHeight * factor) / 2
                : baseline === 'central'
                  ? (Math.round(font.ascent * factor) - Math.round(-font.descent * factor)) / 2
                  : baseline === 'hanging'
                    ? font.ascent * factor * 0.8
                    : baseline === 'text-after-edge'
                      ? -Math.round(-font.descent * factor)
                      : baseline === 'text-before-edge'
                        ? font.ascent * factor
                        : 0;
            let clusterUnits = 0;
            for (let i = 0; i < run.glyphs.length; i++) {
              const position = run.positions[i];
              const path = new StaticElement('path');
              // Each fragment carries the rich tspan's paint and opacity.
              for (const property of ['fill', 'fill-opacity', 'stroke', 'stroke-width']) {
                const value = inherited(
                  el,
                  property,
                  property === 'fill' ? 'black' : property === 'stroke' ? 'none' : '1',
                );
                path.setAttribute(property, value);
              }
              // Opacity is composited, unlike inherited fill-opacity. The text
              // group already owns its opacity; only nested spans add another.
              let opacity = 1;
              for (let span = el; span !== text && span.parentNode; span = span.parentNode)
                opacity *= Number(
                  span.style.getPropertyValue('opacity') || span.getAttribute('opacity') || 1,
                );
              path.setAttribute('opacity', String(opacity));
              // Stroke widths are SVG user units, while the path is in font
              // units. Keep halos the same width, including at non-1x scale.
              path.setAttribute(
                'stroke-width',
                String(length(inherited(el, 'stroke-width', '1'), size) / factor),
              );
              path.setAttribute('d', run.glyphs[i].path.toSVG());
              path.setAttribute(
                'transform',
                `translate(${x + position.xOffset * factor} ${y - position.yOffset * factor + shift}) scale(${factor} ${-factor})`,
              );
              chunk.group.appendChild(path);
              clusterUnits += run.glyphs[i].codePoints.filter(
                (code) => !/\p{Mark}|\p{Join_Control}/u.test(String.fromCodePoint(code)),
              ).length;
              const nextIsMark = run.glyphs[i + 1]?.codePoints.every((code) =>
                /\p{Mark}|\p{Join_Control}/u.test(String.fromCodePoint(code)),
              );
              const tracking = nextIsMark ? 0 : spacing * clusterUnits;
              if (!nextIsMark) clusterUnits = 0;
              const advance = position.xAdvance * factor + tracking;
              x += advance;
              y -= position.yAdvance * factor;
              chunk.advance += advance;
            }
          } catch (cause) {
            throw new StaticFontError(fontFamily, 'cannot outline text with the supplied font.', {
              cause,
            });
          }
        } else if (['tspan', 'a'].includes(node.tagName)) visit(node, target);
      }
    };
    visit(text, group);
    for (const { group: child, advance, anchor } of chunks)
      if (anchor !== 'start')
        child.setAttribute(
          'transform',
          `translate(${anchor === 'middle' ? -advance / 2 : -advance} 0)`,
        );
    text.parentNode?.insertBefore(group, text);
    text.remove();
  }
}
