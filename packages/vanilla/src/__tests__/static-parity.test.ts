import { readFileSync } from 'node:fs';
import path from 'node:path';
import { estimateTextWidth } from '@opendata-ai/openchart-core';
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { SVG_NS } from '../renderers/svg-dom';
import { renderStaticSVG } from '../static';
import { GEOMETRY_ATTRIBUTES, roundGeometryValue } from '../static-dom';
import { renderStaticParts } from '../static-render';
import { staticPlatformSpecs } from './__fixtures__/static-platform-specs';

const optionsFor = (name: string, darkMode: 'off' | 'force') => ({
  darkMode,
  idPrefix: name,
  precision: 3,
  width: name === 'legend-notes' ? 330 : 640,
});

describe('static element tree serialization parity', () => {
  for (const [name, spec] of Object.entries(staticPlatformSpecs))
    for (const darkMode of ['off', 'force'] as const)
      it(`${name} ${darkMode}`, () => {
        const win = new Window();
        try {
          const opts = optionsFor(name, darkMode);
          const { svg } = renderStaticParts(spec, opts, {
            svg: (tag) => win.document.createElementNS(SVG_NS, tag) as unknown as SVGElement,
            html: (tag) => win.document.createElement(tag) as unknown as HTMLElement,
            text: (data) => win.document.createTextNode(data) as unknown as Text,
          });
          for (const el of [svg, ...svg.querySelectorAll('*')])
            for (const attr of Array.from(el.attributes))
              if (GEOMETRY_ATTRIBUTES.has(attr.name))
                el.setAttribute(attr.name, roundGeometryValue(attr.value, 3));
          // R10: happy-dom writes U+00A0 as the non-XML entity `&nbsp;`.
          const viaDom = new win.XMLSerializer()
            .serializeToString(svg as never)
            .replaceAll('&nbsp;', ' ');
          const actual = renderStaticSVG(spec, opts);
          const diff = [...actual].findIndex((value, i) => viaDom[i] !== value);
          if (actual !== viaDom)
            throw new Error(
              `First difference ${diff}: dom=${viaDom.slice(Math.max(0, diff - 80), diff + 180)} actual=${actual.slice(Math.max(0, diff - 80), diff + 180)}`,
            );
          expect(actual).toBe(viaDom);
        } finally {
          win.close();
        }
      });
});

/**
 * Transition proof (RFC §7.1, S1): today's output equals rc.2's happy-dom
 * output once the intended changes in §12 are normalized away.
 *
 * `__fixtures__/legacy-rc2/` holds `renderStaticSVG` output from commit 9f6567fa
 * (9.0.0-rc.2's renderer) for `staticPlatformSpecs` with the options in
 * `optionsFor` minus `precision`, rendered under `TZ=UTC` from a built
 * `git worktree` of that commit. The site fixtures in `static-specs.ts` use
 * marks and options rc.2 does not have (errorbar, barlist, frame, description
 * encodings), so their goldens are the contract instead.
 *
 * Normalizations, each tied to a §12 row:
 * - R1: rc.2's chart `<style>` block is dropped; on elements carrying a theme
 *   role class (and on the root and legend text), the role properties are left
 *   to `static-role-styles.test.ts`, which checks them against the cascade.
 * - R2: `data-theme`, the root `id` and the root id scoping of map style blocks
 *   (which also drops the newline between rules).
 * - R3: `tabindex`, `role="button"`, the notes' "Activate" hint and the root's
 *   `role="group"` (set only when note markers are focusable).
 * - R4: rc.2 geometry rounded to three decimals.
 * - R6: `data-mark`, identity attributes and `<title>` on data marks.
 * - R9: light chart renders use rc.2's light palettes through the `theme` option;
 *   light map blocks take rc.2's accent tokens.
 * - R10: `&nbsp;` written as U+00A0.
 * - R11: per-mark `aria-label`.
 * - R13: the root's `xmlns:xlink` declaration.
 * - R14: the default watermark reads "OpenChart" and links to
 *   openchart.steamfield.io; rc.2 read "OpenData" and linked to tryopendata.ai.
 *   Only the text and link are rewritten here; the position is unchanged.
 * - #172: unwrap the named graphic and restore its semantics to the root.
 * - #167: chrome uses proportional figures.
 * - #263: tile values share their decimals, so rc.2's "4.50" is "4.5".
 */
const RC2_LIGHT_PALETTES = {
  categorical: ['#06b6d4', '#e29e47', '#4170cb', '#b2417f', '#3ca368', '#a584dc'],
  categoricalFill: ['#51bccc', '#dda96b', '#587fc8', '#bf6291', '#62ab7d', '#ae96da'],
};
const ROLE_PROPERTIES = [
  'fill',
  'stroke',
  'font-family',
  'font-size',
  'font-weight',
  'letter-spacing',
];
const ROLE_STYLE_PROPERTIES = ['text-transform', 'font-variant-numeric'];
const ROLE_CLASSES = new Set([
  'oc-chrome',
  'oc-eyebrow',
  'oc-title',
  'oc-subtitle',
  'oc-source',
  'oc-byline',
  'oc-footer',
  'oc-brand',
  'oc-watermark',
  'oc-footnotes',
  'oc-series-summary',
  'oc-eyebrow-dot',
  'oc-metrics',
  'oc-metric-label',
  'oc-metric-value',
  'oc-metric-delta-up',
  'oc-metric-delta-down',
  'oc-metric-secondary',
  'oc-axis-tick-inline',
  'oc-endpoint-labels',
  'oc-endpoint-label',
  'oc-endpoint-value',
  'oc-endpoint-leader',
  'oc-annotation-subtitle',
  'oc-legend',
]);
const styleDeclarations = (el: Element) =>
  (el.getAttribute('style') ?? '')
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean);
function carriesRole(el: Element, root: Element): boolean {
  if (el === root) return true;
  if (el.tagName === 'text' && el.closest('.oc-legend')) return true;
  return (el.getAttribute('class') ?? '').split(/\s+/).some((name) => ROLE_CLASSES.has(name));
}
function normalizeLegacy(root: Element, chart: boolean, name: string): void {
  if (name === 'pie') {
    // #151: recover the leader endpoint from the legacy left label's box edge.
    // The renderer already applied text-anchor=end, duplicating this width shift.
    for (const label of root.querySelectorAll('.oc-mark-arc text[text-anchor="end"]')) {
      const width = estimateTextWidth(label.textContent ?? '', 11, 500);
      label.setAttribute('x', String(Number(label.getAttribute('x')) + width));
    }
  }
  if (chart) root.querySelector('defs > style')?.remove(); // R1
  if (root.getAttribute('role') === 'group') root.setAttribute('role', 'img'); // R3
  for (const link of Array.from(root.querySelectorAll('a[href="https://tryopendata.ai"]'))) {
    link.setAttribute('href', 'https://openchart.steamfield.io'); // R14
    link.setAttribute('xlink:href', 'https://openchart.steamfield.io'); // R14
  }
  for (const mark of Array.from(root.querySelectorAll('.oc-watermark')))
    mark.textContent = 'OpenChart'; // R14
  for (const el of [root, ...root.querySelectorAll('*')]) {
    for (const attr of Array.from(el.attributes))
      if (GEOMETRY_ATTRIBUTES.has(attr.name))
        el.setAttribute(attr.name, roundGeometryValue(attr.value, 3)); // R4
    el.removeAttribute('tabindex'); // R3
    if (el.getAttribute('role') === 'button') el.removeAttribute('role'); // R3
    const label = el.getAttribute('aria-label');
    if (label?.endsWith('. Activate to read the note.'))
      el.setAttribute('aria-label', label.slice(0, -'. Activate to read the note.'.length)); // R3
    if (el.classList.contains('oc-mark')) el.removeAttribute('aria-label'); // R11
  }
}
function normalizeActual(root: Element, legacyRoot: Element, name: string): void {
  const graphic = Array.from(root.children).find((el) => el.classList.contains('oc-graphic'));
  if (graphic) {
    const defs = Array.from(root.children).find((el) => el.localName === 'defs');
    root.setAttribute('role', graphic.getAttribute('role')!);
    root.setAttribute('aria-label', graphic.getAttribute('aria-label')!);
    // The old renderer wrote class after aria-label.
    const className = root.getAttribute('class')!;
    root.removeAttribute('class');
    root.setAttribute('class', className);
    const description = graphic.getAttribute('aria-describedby');
    if (description) root.setAttribute('aria-describedby', description);
    graphic.replaceWith(...graphic.childNodes);
    // The map inventory followed the brand link before links were hoisted.
    const inventory = root.querySelector(':scope > desc[data-geo-label-inventory]');
    if (inventory) root.appendChild(inventory);
    // In the legacy tree the clip definitions immediately followed the backdrop.
    const backdrop = Array.from(root.children).find((el) => el.localName === 'rect');
    if (defs && backdrop) root.insertBefore(defs, backdrop.nextSibling);
  }
  root.removeAttribute('data-theme'); // R2
  root.removeAttribute('id'); // R2
  root.removeAttribute('xmlns:xlink'); // R13
  // R2: scoping rewrites each selector list and drops the newline between rules.
  for (const style of [root, legacyRoot].map((svg) => svg.querySelector('defs > style')))
    if (style?.textContent) style.textContent = style.textContent.replace(/\s*\}\s*/g, '}\n');
  const style = root.querySelector('defs > style');
  if (style?.textContent)
    style.textContent = style.textContent.replace(
      new RegExp(`#${name}-oc-root(?: (?!\\{))?`, 'g'),
      '',
    ); // R2
  if (style?.textContent) {
    // The race selector has no effect on the map fixtures.
    style.textContent = style.textContent
      .replace(', svg.oc-race {', ' {')
      .replace(/svg\.oc-race \{[^}]*\}\n/, '')
      .replace(/^\.oc-eyebrow, \.oc-title, [^{]+\{ font-variant-numeric: normal;\}\n/m, '');
  }
  // The contrast treatment changes boundary paint and can reuse the same
  // geometry twice. Keep the original path comparison and inventory binding.
  if (name === 'map') {
    const outline = root.querySelector('.oc-map-border-outline')!;
    const prior = legacyRoot.querySelector('.oc-map-border-outline')!;
    const path = outline.querySelector('path') ?? outline;
    expect(path.getAttribute('d')).toBe(prior.getAttribute('d'));
    outline.replaceWith(prior.cloneNode(true));
    // A two-ink border consumes an id before the label clip.
    const clip = root.querySelector('[id*="oc-map-label-clip"]')!;
    const labels = root.querySelector('[clip-path*="oc-map-label-clip"]')!;
    expect(labels.getAttribute('clip-path')).toBe(`url(#${clip.id})`);
    clip.id = legacyRoot.querySelector('[id*="oc-map-label-clip"]')!.id;
    labels.setAttribute('clip-path', `url(#${clip.id})`);
    const desc = root.querySelector('desc[data-geo-label-inventory]');
    if (desc) {
      expect(root.getAttribute('aria-describedby')).toBe(desc.id);
      desc.id = legacyRoot.querySelector('desc[data-geo-label-inventory]')!.id;
      root.setAttribute('aria-describedby', desc.id);
    }
  }
  const legacyNodes = [legacyRoot, ...legacyRoot.querySelectorAll('*')];
  [root, ...root.querySelectorAll('*')].forEach((el, i) => {
    const legacy = legacyNodes[i];
    if (!legacy || legacy.tagName !== el.tagName) return; // the structural comparison reports it
    // Tile ink, no-data fill and boundary contrast are pinned in both mode goldens.
    if (name === 'tilemap' && el.localName === 'rect') {
      for (const key of ['stroke', 'fill']) {
        if (el.hasAttribute(key) && legacy.hasAttribute(key))
          el.setAttribute(key, legacy.getAttribute(key)!);
      }
    }
    if (name === 'tilemap') {
      const trim = (text: string) => text.replace(/(\d\.\d)0\b/g, '$1'); // #263
      if (legacy.hasAttribute('aria-label'))
        legacy.setAttribute('aria-label', trim(legacy.getAttribute('aria-label')!));
      if (el.localName === 'text') legacy.textContent = trim(legacy.textContent ?? '');
    }
    if (name === 'tilemap' && el.localName === 'text') {
      const fill = /fill:[^;]+/.exec(legacy.getAttribute('style') ?? '')?.[0];
      if (fill && el.hasAttribute('style'))
        el.setAttribute('style', el.getAttribute('style')!.replace(/fill:[^;]+/, fill));
    }
    if (el.hasAttribute('data-mark')) {
      for (const attr of Array.from(el.attributes))
        if (attr.name.startsWith('data-') && !legacy.hasAttribute(attr.name))
          el.removeAttribute(attr.name); // R6
      for (const child of Array.from(el.children)) if (child.tagName === 'title') child.remove(); // R6
    }
    if (!carriesRole(el, root)) return;
    for (const property of ROLE_PROPERTIES) {
      const value = legacy.getAttribute(property);
      if (value === null) el.removeAttribute(property);
      else el.setAttribute(property, value); // R1
    }
    const legacyStyle = styleDeclarations(legacy);
    const kept = styleDeclarations(el).filter(
      (declaration) =>
        legacyStyle.includes(declaration) ||
        !ROLE_STYLE_PROPERTIES.includes(declaration.split(':')[0].trim()),
    );
    if (kept.length) el.setAttribute('style', `${kept.join('; ')};`);
    else el.removeAttribute('style'); // R1
  });
}
// #154 changes categorical y geometry; the complete output stays pinned by static goldens.
const RC2_GEOMETRY_CHANGED = new Set(['bar', 'legend-notes']);

describe('static output equals rc.2 after the intended changes', () => {
  for (const [name, spec] of Object.entries(staticPlatformSpecs).filter(
    ([name]) => !RC2_GEOMETRY_CHANGED.has(name),
  ))
    for (const darkMode of ['off', 'force'] as const)
      it(`${name} ${darkMode}`, () => {
        const chart = name !== 'map' && name !== 'tilemap';
        const parse = (svg: string) =>
          new DOMParser().parseFromString(svg.replaceAll('&nbsp;', ' '), 'image/svg+xml')
            .documentElement; // R10
        const legacy = parse(
          readFileSync(
            path.join(import.meta.dirname, '__fixtures__/legacy-rc2', `${name}-${darkMode}.svg`),
            'utf8',
          ),
        );
        // The automatic tick fit now recovers intermediate quarters. Ask for
        // the two original years here so the entire legacy SVG remains comparable.
        const historical =
          name === 'line' || name === 'chrome'
            ? {
                ...staticPlatformSpecs[name],
                encoding: {
                  ...staticPlatformSpecs[name].encoding,
                  x: {
                    field: 'date',
                    type: 'temporal' as const,
                    axis: { values: [Date.UTC(2020, 0, 1), Date.UTC(2021, 0, 1)] },
                  },
                },
              }
            : spec;
        const actual = parse(
          renderStaticSVG(historical, {
            ...optionsFor(name, darkMode),
            // Keep the historical theme explicit so a change to the defaults
            // cannot hide an unrelated serialization or geometry regression.
            theme: {
              fonts: {
                sizes: { axisTick: 12, subtitle: 14 },
                family:
                  '"Inter Variable", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
              },
              chrome: { title: { fontWeight: 600 }, eyebrow: { color: '#06b6d4' } },
              colors: {
                ...(darkMode === 'off'
                  ? RC2_LIGHT_PALETTES
                  : {
                      categorical: [
                        '#22d3ee',
                        '#f9be78',
                        '#6591e1',
                        '#d771a4',
                        '#6ebf8c',
                        '#bca1ed',
                      ],
                      categoricalFill: [
                        '#72cedc',
                        '#f3c898',
                        '#7698d6',
                        '#d281a8',
                        '#82ba95',
                        '#c2afe7',
                      ],
                    }),
                sequential: {
                  blue: ['#deebf7', '#c6dbef', '#9ecae1', '#6baed6', '#3182bd', '#08519c'],
                },
              },
            },
          }),
        );
        if (!chart) {
          // Only these explicit migration declarations are new on the SVG root.
          const accents = darkMode === 'off' ? ['#06b6d4', '#048398'] : ['#22d3ee', '#0facc4'];
          expect(actual.getAttribute('style')).toBe(
            '--oc-font-family: "Inter Variable", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; ' +
              '--oc-title-weight: 600; --oc-subtitle-size: 14px; ' +
              `--oc-accent: ${accents[0]}; --oc-accent-strong: ${accents[1]};`,
          );
          actual.removeAttribute('style');
        }
        normalizeLegacy(legacy, chart, name);
        normalizeActual(actual, legacy, name);
        if ((name === 'chrome' || name === 'line') && darkMode === 'off') {
          // Only the two series names change ink to reach 4.5 on off-white.
          // Keep every swatch, line, marker and position in the exact comparison.
          const names = legacy.querySelectorAll<SVGElement>('.oc-endpoint-label');
          expect(Array.from(names, (el) => el.style.fill)).toEqual(['#048398', '#cc8020']);
          names[0].style.setProperty('fill', '#047f94');
          names[1].style.setProperty('fill', '#a26619');
        }
        if (!chart && darkMode === 'off') {
          // R9: the map block's accent tokens follow the retuned first palette color.
          const [style, legacyStyle] = [actual, legacy].map(
            (svg) => svg.querySelector('defs > style')!,
          );
          for (const token of ['--oc-accent', '--oc-accent-strong']) {
            const pattern = new RegExp(`${token}: [^;]+;`);
            const value = pattern.exec(legacyStyle.textContent ?? '')?.[0];
            if (value) style.textContent = (style.textContent ?? '').replace(pattern, value);
          }
        }
        const serializer = new XMLSerializer();
        expect(serializer.serializeToString(actual)).toBe(serializer.serializeToString(legacy));
      });
});

it('serializes a theme logo with an escaped data href and title', () => {
  const src =
    'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%222%22%20height%3D%221%22%2F%3E';
  const svg = renderStaticSVG(
    {
      ...staticPlatformSpecs.line,
      theme: { logo: { src, width: 20, height: 10, alt: 'Publisher' } },
    },
    { width: 640, height: 400 },
  );
  const doc = new Window().DOMParser;
  const parsed = new doc().parseFromString(svg, 'image/svg+xml');
  const images = [...parsed.querySelectorAll('image.oc-chrome-logo')];
  expect(
    images.map((image) => [
      image.getAttribute('href'),
      image.getAttribute('width'),
      image.getAttribute('height'),
      image.querySelector('title')?.textContent,
    ]),
  ).toEqual([[src, '20', '10', 'Publisher']]);
});
