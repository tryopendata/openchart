/** Merge channel patches identically during authored validation and layout. */
const NESTED_CHANNEL_KEYS = ['axis', 'scale'];

export function mergeEncoding<T extends object>(
  base: T,
  bpEnc: Record<string, object | undefined>,
): T {
  const mergedEncoding = { ...base } as Record<string, Record<string, unknown> | undefined>;
  for (const channel of Object.keys(bpEnc)) {
    const baseCh = mergedEncoding[channel];
    const bpCh = bpEnc[channel] as Record<string, unknown> | undefined;
    if (
      !baseCh ||
      typeof baseCh !== 'object' ||
      Array.isArray(baseCh) ||
      !bpCh ||
      typeof bpCh !== 'object' ||
      Array.isArray(bpCh)
    ) {
      continue;
    }
    const merged: Record<string, unknown> = { ...baseCh, ...bpCh };
    for (const key of NESTED_CHANNEL_KEYS) {
      const baseNested = baseCh[key];
      const bpNested = bpCh[key];
      if (
        baseNested &&
        bpNested &&
        typeof baseNested === 'object' &&
        typeof bpNested === 'object' &&
        !Array.isArray(baseNested) &&
        !Array.isArray(bpNested)
      ) {
        merged[key] = { ...baseNested, ...bpNested };
      }
    }
    mergedEncoding[channel] = merged;
  }
  return mergedEncoding as T;
}
