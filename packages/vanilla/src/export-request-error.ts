/**
 * The typed refusal every export path throws before drawing anything. Kept free
 * of browser imports so the headless static renderers can throw it too.
 */

/** A field whose authored paint only a page could resolve. */
interface UnresolvedField {
  /** JSON Pointer to the authored field, such as `/labels/color` or `/theme/colors/text`. */
  readonly path: string;
  readonly expression: string;
}

/** A synchronous request error, distinct from a browser encoder failure. */
export class ExportRequestError extends Error {
  override readonly name = 'ExportRequestError';
  /** For `UNRESOLVED_PAINT`, each field that needs page CSS; empty for the other codes. */
  readonly unresolved: readonly UnresolvedField[];

  constructor(
    readonly code: 'NOT_READY' | 'UNKNOWN_FORMAT' | 'UNRESOLVED_PAINT',
    message: string,
    unresolved: readonly UnresolvedField[] = [],
  ) {
    super(message);
    this.unresolved = unresolved.map(({ path, expression }) => ({ path, expression }));
  }
}
