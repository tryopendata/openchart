/**
 * Public CSS token API. The documented catalog lives in token-catalog.ts;
 * cssTokenDefault reads the generated runtime defaults, so code that only
 * looks values up never bundles the catalog's documentation.
 */

export type { CssTokenDef } from './token-catalog';
export { CSS_TOKEN_ROOT_SELECTORS, CSS_TOKENS } from './token-catalog';
export { cssTokenDefault } from './token-runtime';
