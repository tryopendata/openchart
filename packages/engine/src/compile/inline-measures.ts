/** Plan one aggregate transform for the effective encoding. */
/** Called after bins and time units, before histogram normalization. */
export function expandInlineMeasures(
  _spec: Record<string, unknown>,
  _reserved: Set<string>,
): Record<string, unknown> {
  throw new Error('Inline aggregate planning not implemented');
}
