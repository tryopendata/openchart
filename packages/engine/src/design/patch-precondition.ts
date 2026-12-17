/** A diagnostic can still advise when bigint data or a cycle prevents a JSON patch. */
export function patchPrecondition(spec: unknown): string | undefined {
  try {
    return JSON.stringify(spec);
  } catch (error) {
    if (error instanceof TypeError) return undefined;
    throw error;
  }
}
