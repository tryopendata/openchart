/**
 * Pieces every static render shares: the options, their validation and id
 * scope, the root attributes standalone XML needs, and inlined role styles.
 * Kept apart from the chart dispatcher so a table export can draw without
 * importing every chart compiler.
 */

import type {
  CompileOptions,
  DarkMode,
  ResolvedTheme,
  SortState,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import { checkHostDefaults, checkThemeOverrides } from '@opendata-ai/openchart-core/internal';
import { createIdScope, createRenderContext, type RenderContext } from './render-context';
import { applyRoleStyle, type ElementFactory, SVG_NS, XLINK_NS } from './renderers/svg-dom';
import { StaticElement } from './static-dom';

/** Options for `renderStaticSVG` and the static renders behind it. */
export interface StaticRenderOptions {
  /** Stable XML-safe prefix, unique for figures sharing one document. Defaults to `ocs-<hash of spec and options>`. */
  idPrefix?: string;
  width?: number;
  /** Ignored for tables, whose height follows their rows. */
  height?: number;
  theme?: ThemeConfig;
  /** Concrete publisher defaults for the selected mode. */
  hostTheme?: CompileOptions['hostTheme'];
  /** Receive structured warnings with a viewport and a field path. */
  onDiagnostic?: CompileOptions['onDiagnostic'];
  /** Receives warning messages when a structured listener is absent. */
  onWarn?: CompileOptions['onWarn'];
  /** `auto` resolves to light without a browser. */
  darkMode?: DarkMode;
  renderer?: 'auto' | 'svg' | 'canvas';
  watermark?: boolean;
  measureText?: CompileOptions['measureText'];
  /**
   * Geometry decimal places. Default 3. Null preserves full renderer precision.
   * Race SVG marks share the live renderer's two-decimal coordinates.
   */
  precision?: number | null;
  /**
   * Charts with `encoding.time`: the continuous period index to draw (0 is the first
   * period). Defaults to the final period. Ignored for other specs.
   */
  t?: number;
  /** Tables: the state to draw. Defaults to the spec's sort, no search, page 0. */
  table?: { sort?: SortState | null; search?: string; page?: number };
}
const XMLNS_NS = 'http://www.w3.org/2000/xmlns/';

/**
 * The geometry precision `options` asks for, after checking `idPrefix` and `precision`.
 * @throws Error when `idPrefix` is not XML-safe or `precision` is not an integer from 0 to 15 or null.
 */
export function readStaticPrecision(options: StaticRenderOptions): number | null {
  if (options.idPrefix !== undefined && !/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(options.idPrefix))
    throw new Error(
      'idPrefix must start with a letter or underscore and contain only letters, digits, underscores, periods or hyphens.',
    );
  const precision = options.precision === undefined ? 3 : options.precision;
  if (precision !== null && (!Number.isInteger(precision) || precision < 0 || precision > 15))
    throw new Error('precision must be an integer between 0 and 15, or null.');
  return precision;
}

/** The sequence API preserves the original serialization cause in its report. */
export class StaticIdError extends Error {}

/** A non-interactive render context with the call's id scope and precision. */
export function staticRenderContext(
  spec: unknown,
  options: StaticRenderOptions,
  factory: ElementFactory,
  precision: number | null,
): RenderContext {
  // Wait until the renderer asks for an ID. Hashing before compilation would
  // report a serialization failure instead of the path to a cyclic option.
  let ids: RenderContext['ids'] | undefined;
  const scope = () => (ids ??= createIdScope(options.idPrefix ?? defaultIdPrefix(spec, options)));
  return createRenderContext({
    factory,
    ids: {
      get prefix() {
        return scope().prefix;
      },
      next: (kind) => scope().next(kind),
    },
    interactive: false,
    precision,
  });
}

/**
 * Unprefixed renders still need ids that differ from the live page scope
 * (`oc-clip-0`) and from other figures. Hashing the inputs keeps identical
 * calls byte-identical while separating different figures.
 */
function defaultIdPrefix(spec: unknown, options: StaticRenderOptions): string {
  let input: string;
  try {
    // The compiler already reported invalid overrides. Never let a discarded
    // leaf (for example a cyclic value) fail standalone ID generation.
    input = JSON.stringify([
      spec,
      {
        ...options,
        measureText: undefined,
        onDiagnostic: undefined,
        onWarn: undefined,
        theme: checkThemeOverrides(options.theme, '/options/theme').value,
        hostTheme: checkHostDefaults(options.hostTheme, '/hostTheme').value,
      },
    ]);
  } catch (cause) {
    if (!(cause instanceof TypeError)) throw cause;
    throw new StaticIdError(
      'Cannot derive SVG IDs from these inputs. Supply a unique idPrefix or use JSON-serializable data.',
      { cause },
    );
  }
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) hash = Math.imul(hash ^ input.charCodeAt(i), 0x01000193);
  return `ocs-${(hash >>> 0).toString(36)}`;
}
/** Sets the namespaces, theme marker and root id that a standalone SVG file needs. */
export function finishStaticRoot(
  svg: SVGElement,
  theme: ResolvedTheme,
  options: StaticRenderOptions,
): void {
  // Standalone XML must declare the prefix the brand link's xlink:href uses.
  if ([svg, ...svg.querySelectorAll('*')].some((el) => el.hasAttribute('xlink:href'))) {
    // Declared in this order, XMLSerializer writes `xmlns` then `xmlns:xlink`.
    if (!svg.hasAttribute('xmlns')) svg.setAttributeNS(XMLNS_NS, 'xmlns', SVG_NS);
    svg.setAttributeNS(XMLNS_NS, 'xmlns:xlink', XLINK_NS);
  }
  svg.setAttribute('data-theme', theme.isDark ? 'dark' : 'light');
  if (options.idPrefix) svg.setAttribute('id', `${options.idPrefix}-oc-root`);
}

/** Writes each element's role styles onto it, so the SVG needs no stylesheet. */
export function inlineStaticStyles(svg: SVGElement, theme: ResolvedTheme): void {
  const roleContext = { theme };
  const roleAttributes = new Map<string, string[]>();
  // A class rule beats a presentation attribute and loses to inline style, so a
  // role replaces renderer-set attributes (e.g. a leader's series stroke) unless
  // the element declares the property inline.
  const applyRule = (el: SVGElement, role: string) => {
    let names = roleAttributes.get(role);
    if (!names) {
      const probe = new StaticElement('g');
      applyRoleStyle(roleContext, probe as unknown as SVGElement, role);
      names = [...probe.attributes.keys()];
      roleAttributes.set(role, names);
    }
    for (const name of names)
      if (name !== 'style' && !el.style.getPropertyValue(name)) el.removeAttribute(name);
    applyRoleStyle(roleContext, el, role);
  };
  svg.setAttribute('font-family', theme.fonts.family);
  svg.style.setProperty('font-variant-numeric', 'tabular-nums');
  for (const el of [svg, ...svg.querySelectorAll('*')]) {
    for (const role of (el.getAttribute('class') ?? '').split(/\s+/))
      applyRule(el as SVGElement, role);
    if (el.tagName.toLowerCase() === 'text' && el.closest('.oc-legend'))
      applyRule(el as SVGElement, 'oc-legend-text');
  }
}
