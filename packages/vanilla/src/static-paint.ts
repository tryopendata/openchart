/**
 * Authored paint for standalone output. A static file has no page CSS, so
 * expressions resolve against the render's own theme before compiling, and a
 * reference only a page could resolve stops the render with its path instead
 * of emitting a file that paints the wrong color.
 */
import { normalizePaint, type UnresolvedPaint } from '@opendata-ai/openchart-engine/internal';
import type { StaticRenderOptions } from './static-common';

const PREVIEW_LENGTH = 40;

/** A static render's inputs with paint resolved, and the fields it could not resolve. */
export interface StaticPaint<S> {
  spec: S;
  options: StaticRenderOptions;
  unresolved: UnresolvedPaint[];
}

/**
 * The spec and options a static render compiles, with paint expressions
 * resolved for its mode. Normalization changes only fields validation accepts,
 * so compiling the copy reports the authored spec's own errors. The inputs are
 * returned as given when nothing resolves.
 */
export function resolveStaticPaint<S>(spec: S, options: StaticRenderOptions): StaticPaint<S> {
  const result = normalizePaint(spec, {
    theme: options.theme,
    hostTheme: options.hostTheme,
    darkMode: options.darkMode === 'force',
  });
  return {
    spec: result.spec,
    options: result.theme === options.theme ? options : { ...options, theme: result.theme },
    unresolved: result.unresolved,
  };
}

/**
 * Stop a static render that still holds paint only a page could resolve.
 *
 * @throws {Error} When a paint names a variable with no fallback or `currentColor`, listing each JSON Pointer.
 */
export function assertStaticPaintResolved(unresolved: readonly UnresolvedPaint[]): void {
  if (!unresolved.length) return;
  const fields = unresolved.map(({ path, expression }) => {
    const preview =
      expression.length > PREVIEW_LENGTH ? `${expression.slice(0, PREVIEW_LENGTH)}...` : expression;
    return `${path} (${JSON.stringify(preview)})`;
  });
  throw new Error(
    `Static rendering cannot resolve ${fields.join(', ')}: a standalone file has no page CSS. ` +
      'Use a concrete color, a fallback such as var(--brand, #1b7fa3), or a theme role such as var(--oc-text).',
  );
}
