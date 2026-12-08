/**
 * Rejects table image cell URLs that a browser would load with a non-web
 * scheme. Image cells set `img.src` from the data value of a column with
 * `image` config, so those values are the only data strings checked.
 */
import { jsonPointer } from '@opendata-ai/openchart-core';
import type { ValidationError } from '../types';

/** Base for resolving relative URLs; its host never appears in a result. */
const RELATIVE_BASE = 'https://relative.invalid/';
const RELATIVE_HOST = new URL(RELATIVE_BASE).host;

const WEB_PROTOCOLS = new Set(['http:', 'https:']);

const DATA_IMAGE_PREFIX = /^data:image\//i;

/** An explicit scheme, read after removing the tabs and newlines the URL parser ignores. */
const EXPLICIT_SCHEME = /^[a-z][a-z\d+.-]*:/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/**
 * The scheme that makes an image URL unsafe, or null when the URL is http,
 * https, a data:image URL or a same-origin relative path.
 *
 * @throws Any error from the URL constructor other than its parse `TypeError`.
 */
function unsafeImageScheme(url: string): string | null {
  const trimmed = url.trim();
  if (trimmed.startsWith('//')) return 'protocol-relative //';
  let parsed: URL;
  try {
    // The URL parser strips tabs and newlines, so `java\tscript:` reads as `javascript:`.
    parsed = new URL(trimmed, RELATIVE_BASE);
  } catch (error) {
    if (error instanceof TypeError) return 'unparseable';
    throw error;
  }
  const { protocol } = parsed;
  // Without a scheme the value must stay on the page's own host. `\\host`, `/\\host` and
  // `/<tab>/host` all resolve to another host, as a browser resolves img.src.
  const hasScheme = EXPLICIT_SCHEME.test(trimmed.replace(/[\t\n\r]/g, ''));
  if (!hasScheme && parsed.host !== RELATIVE_HOST) return 'protocol-relative //';
  if (WEB_PROTOCOLS.has(protocol)) return null;
  if (protocol === 'data:' && DATA_IMAGE_PREFIX.test(trimmed)) return null;
  return protocol;
}

/** Field keys of the table columns that render their values as images. */
function imageColumnKeys(columns: unknown[]): string[] {
  return columns
    .filter((column): column is Record<string, unknown> => isRecord(column) && !!column.image)
    .map((column) => column.key)
    .filter((key): key is string => typeof key === 'string');
}

/** Report one row's image URL at `/data/<row>/<field>` when its scheme is not allowed. */
function checkImageUrl(url: unknown, row: number, field: string, errors: ValidationError[]): void {
  if (typeof url !== 'string' || url === '') return;
  const scheme = unsafeImageScheme(url);
  if (scheme === null) return;
  errors.push({
    code: 'INVALID_VALUE',
    path: jsonPointer('data', row, field),
    message: `data[${row}].${field} is not an allowed image URL: image cells accept http, https, data:image or relative URLs.`,
    suggestion: `Replace the ${scheme} URL with an https URL, a data:image URL or a relative path.`,
  });
}

/**
 * Report every table image cell URL whose scheme is not http, https,
 * data:image or relative, as an `INVALID_VALUE` error at `/data/<row>/<field>`.
 * Empty and non-string values are skipped.
 *
 * @throws Any error from the URL constructor other than its parse `TypeError`.
 */
export function validateImageCellUrls(
  spec: Record<string, unknown>,
  errors: ValidationError[],
): void {
  if (!Array.isArray(spec.columns) || !Array.isArray(spec.data)) return;
  const fields = imageColumnKeys(spec.columns);
  if (fields.length === 0) return;
  spec.data.forEach((row, index) => {
    if (!isRecord(row)) return;
    for (const field of fields) checkImageUrl(row[field], index, field, errors);
  });
}
