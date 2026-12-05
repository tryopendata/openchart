/**
 * Read Date objects, epoch milliseconds, and date text.
 *
 * Offset-less ISO forms (YYYY, YYYY-MM, YYYY-MM-DD, and
 * YYYY-MM-DDTHH:mm[:ss[.fraction]]) are interpreted in UTC. Explicit Z or
 * timezone offsets retain their instant. Other text falls through to
 * new Date(text), which reads offset-less date/time text in local time.
 * Unreadable values return null.
 */
export function readUtcDate(value: unknown): Date | null {
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value : null;
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  let input = value;
  if (typeof input === 'string') {
    // Date-only ISO forms already parse as UTC; datetime forms need an offset.
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(input)) {
      input += 'Z';
    }
  }
  const date = new Date(input);
  return Number.isFinite(date.getTime()) ? date : null;
}
