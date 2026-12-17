/**
 * Resolves authored paint expressions that only a page can settle (publisher
 * variables, `currentColor`, mixes and modern colors built on them) to
 * concrete sRGB, with one hidden probe element below the mount's host per
 * distinct expression. Nothing on the host is written, every probe is removed
 * before returning, and results are cached for the one action that created
 * the probe.
 */
import type { PaintExpressionResolver } from '@opendata-ai/openchart-engine/internal';
import { formatConcreteColor, parseComputedColor } from './color';

/** Theme validation's cap on authored color text; anything longer is not probed. */
const MAX_EXPRESSION_LENGTH = 512;

/** Distinct expressions one action may probe. The rest fall back as in a standalone file. */
const MAX_PROBES = 64;

/**
 * Non-inherited color properties with different initial values (transparent
 * and white). A declaration that turns invalid once its variables substitute
 * computes to each property's initial value, so the two disagree; a real
 * color computes to the same value in both, transparent included.
 */
const PROBED_PROPERTIES = ['background-color', 'lighting-color'] as const;

/** Each `var()` name in an expression, fallbacks included. */
const VARIABLE_NAME = /var\(\s*(--[^\s,()]+)/gi;

/** A per-action resolver and what it answered. */
export interface PaintProbe {
  /** Pass to `normalizePaint` as `resolveExpression`. */
  readonly resolve: PaintExpressionResolver;
  /**
   * Every expression asked about, in order, with its concrete paint or
   * undefined. Publisher changes that alter no theme role still change this.
   */
  readonly results: ReadonlyMap<string, string | undefined>;
}

/** The scope one probe resolves in. */
interface ProbeScope {
  readonly host: HTMLElement;
  readonly view: Window;
  readonly hostStyle: CSSStyleDeclaration;
  readonly darkMode: boolean;
}

/**
 * Pin the context a page rule on descendants could otherwise change: the
 * text color `currentColor` reads, the color scheme `light-dark()` reads, and
 * each variable the expression names. A variable the host lacks is pinned to
 * `initial`, so its `var()` fallback applies instead of a descendant rule.
 */
function pinScope(cell: HTMLElement, expression: string, scope: ProbeScope): void {
  const pin = (property: string, value: string) =>
    cell.style.setProperty(property, value, 'important');
  pin('display', 'none');
  pin('color', scope.hostStyle.color);
  pin('color-scheme', scope.darkMode ? 'dark' : 'light');
  for (const [, name] of expression.matchAll(VARIABLE_NAME))
    pin(name, scope.hostStyle.getPropertyValue(name).trim() || 'initial');
}

/** The concrete sRGB paint for one expression below the host, or undefined. */
function probeExpression(expression: string, scope: ProbeScope): string | undefined {
  const cell = scope.host.ownerDocument.createElement('span');
  cell.setAttribute('aria-hidden', 'true');
  pinScope(cell, expression, scope);
  // Mixing into sRGB makes the browser convert oklch(), lab() and nested mixes.
  const value = `color-mix(in srgb, ${expression} 100%, transparent)`;
  for (const property of PROBED_PROPERTIES) {
    cell.style.setProperty(property, value, 'important');
    // The browser drops a declaration it cannot parse.
    if (cell.style.getPropertyValue(property) === '') return undefined;
  }
  scope.host.append(cell);
  try {
    const style = scope.view.getComputedStyle(cell);
    const [first, second] = PROBED_PROPERTIES.map((property) =>
      parseComputedColor(style.getPropertyValue(property)),
    ).map((color) => (color ? formatConcreteColor(color) : undefined));
    return first === second ? first : undefined;
  } finally {
    cell.remove();
  }
}

/**
 * A resolver for one action against `host`'s style context. A detached host,
 * an expression over the length cap, an action past the probe cap and a value
 * the browser cannot compute all answer undefined, which leaves the engine's
 * `var()` fallback or an unresolved path.
 *
 * @param darkMode - The mode the mount renders in; `light-dark()` follows it.
 */
export function createPaintProbe(host: HTMLElement, darkMode: boolean): PaintProbe {
  const results = new Map<string, string | undefined>();
  const view = host.ownerDocument.defaultView;
  let scope: ProbeScope | undefined;
  const resolve: PaintExpressionResolver = (expression) => {
    if (results.has(expression)) return results.get(expression);
    if (results.size >= MAX_PROBES || expression.length > MAX_EXPRESSION_LENGTH) return undefined;
    let paint: string | undefined;
    // A detached host computes no styles, so its probes decline on their own.
    if (view) {
      scope ??= { host, view, hostStyle: view.getComputedStyle(host), darkMode };
      paint = probeExpression(expression, scope);
    }
    results.set(expression, paint);
    return paint;
  };
  return { resolve, results };
}
