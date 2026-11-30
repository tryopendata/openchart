/** Preserve authored color slots, then append observed categories in first-seen string order. */
export function completeColorDomain(
  authored: readonly unknown[],
  observed: readonly unknown[],
): string[] {
  return [...new Set([...authored, ...observed].map(String))];
}
