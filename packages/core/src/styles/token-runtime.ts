/**
 * Token lookups for code that runs in a chart: names and stylesheet defaults
 * only, read from the generated token-defaults.generated.ts. Nothing here
 * references the documented catalog, so bundlers can drop it.
 */

import { CSS_TOKEN_DEFAULTS } from './token-defaults.generated';

/** Every public token name in catalog order, without the catalog's documentation. */
export const CSS_TOKEN_NAMES: readonly string[] = /* @__PURE__ */ (() =>
  Array.from(CSS_TOKEN_DEFAULTS.keys()))();

/**
 * The stylesheet default of a public token; a token without a dark value keeps its light one.
 *
 * @throws {Error} When `name` is not a public token.
 */
export function cssTokenDefault(name: string, mode: 'light' | 'dark'): string {
  const values = CSS_TOKEN_DEFAULTS.get(name);
  if (!values) throw new Error(`Unknown CSS token: ${name}`);
  return mode === 'dark' ? (values[1] ?? values[0]) : values[0];
}
