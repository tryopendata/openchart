import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ImageTableCell } from '@opendata-ai/openchart-core';
import { compileTable } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { renderImageCell } from '../renderers/table-cells';

const LOGO_URL = 'https://example.test/logo.png';

/** Compile a one-row image column the way a mounted table does and return its cell. */
function compiledImageCell(url: string, width = 32, height = 24): ImageTableCell {
  const layout = compileTable(
    {
      type: 'table',
      data: [{ logo: url }],
      columns: [{ key: 'logo', image: { width, height } }],
    },
    { width: 400, height: 300 },
  );
  return layout.rows[0].cells[0] as ImageTableCell;
}

describe('renderImageCell', () => {
  it('replaces an image that fails to load with a placeholder of the same size', () => {
    const td = renderImageCell(compiledImageCell(LOGO_URL));
    td.querySelector('img')?.dispatchEvent(new Event('error'));

    const placeholder = td.querySelector<HTMLElement>('.oc-table-image-placeholder');
    expect(td.querySelector('img')).toBeNull();
    expect(placeholder?.textContent).toBe('');
    expect(placeholder?.style.width).toBe('32px');
    expect(placeholder?.style.height).toBe('24px');
  });

  it('keeps an image that loads', () => {
    const td = renderImageCell(compiledImageCell(LOGO_URL));
    td.querySelector('img')?.dispatchEvent(new Event('load'));

    expect(td.querySelector('img')?.getAttribute('src')).toBe('https://example.test/logo.png');
    expect(td.querySelector('.oc-table-image-placeholder')).toBeNull();
  });

  it('holds text only when the cell text differs from the image link', () => {
    const cell = { ...compiledImageCell(LOGO_URL), formattedValue: 'Acme logo' };
    const td = renderImageCell(cell);
    td.querySelector('img')?.dispatchEvent(new Event('error'));

    expect(td.querySelector('.oc-table-image-placeholder')?.textContent).toBe('Acme logo');
  });

  it('keeps the rounded modifier on the placeholder', () => {
    const td = renderImageCell({ ...compiledImageCell(LOGO_URL), rounded: true });
    td.querySelector('img')?.dispatchEvent(new Event('error'));

    expect(td.querySelector('.oc-table-image-rounded .oc-table-image-placeholder')).not.toBeNull();
  });

  it('draws the placeholder, not an empty img, when the image value is empty', () => {
    const td = renderImageCell(compiledImageCell(''));

    expect(td.querySelector('img')).toBeNull();
    expect(td.querySelector('.oc-table-image-placeholder')).not.toBeNull();
  });
});

describe('image placeholder styles', () => {
  const css = readFileSync(resolve(__dirname, '../../../core/src/styles/table.css'), 'utf8');
  const rule = css.match(/^\s*\.oc-table-image-placeholder\s*\{([^}]*)\}/m)?.[1] ?? '';

  it('take the surface and the edge from theme tokens', () => {
    expect(rule).toContain('background: var(--_oc-gray-100)');
    expect(rule).toContain('border: 1px solid var(--_oc-gridline)');
  });
});
