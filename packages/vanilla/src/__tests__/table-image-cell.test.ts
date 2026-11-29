import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ImageTableCell } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { renderImageCell } from '../renderers/table-cells';

function imageCell(overrides: Partial<ImageTableCell> = {}): ImageTableCell {
  return {
    cellType: 'image',
    value: 'https://example.test/logo.png',
    formattedValue: 'Acme logo',
    style: {},
    src: 'https://example.test/logo.png',
    imageWidth: 32,
    imageHeight: 24,
    rounded: false,
    ...overrides,
  };
}

describe('renderImageCell', () => {
  it('replaces an image that fails to load with a placeholder of the same size', () => {
    const td = renderImageCell(imageCell());
    td.querySelector('img')?.dispatchEvent(new Event('error'));

    const placeholder = td.querySelector<HTMLElement>('.oc-table-image-placeholder');
    expect(td.querySelector('img')).toBeNull();
    expect(placeholder?.textContent).toBe('Acme logo');
    expect(placeholder?.style.width).toBe('32px');
    expect(placeholder?.style.height).toBe('24px');
  });

  it('keeps an image that loads', () => {
    const td = renderImageCell(imageCell());
    td.querySelector('img')?.dispatchEvent(new Event('load'));

    expect(td.querySelector('img')?.getAttribute('src')).toBe('https://example.test/logo.png');
    expect(td.querySelector('.oc-table-image-placeholder')).toBeNull();
  });

  it('keeps the rounded modifier on the placeholder', () => {
    const td = renderImageCell(imageCell({ rounded: true }));
    td.querySelector('img')?.dispatchEvent(new Event('error'));

    expect(td.querySelector('.oc-table-image-rounded .oc-table-image-placeholder')).not.toBeNull();
  });

  it('draws the placeholder, not an empty img, when the image value is empty', () => {
    const td = renderImageCell(imageCell({ value: '', src: '', formattedValue: '' }));

    expect(td.querySelector('img')).toBeNull();
    expect(td.querySelector('.oc-table-image-placeholder')).not.toBeNull();
  });
});

describe('image placeholder styles', () => {
  const css = readFileSync(resolve(__dirname, '../../../core/src/styles/table.css'), 'utf8');
  const rule = css.match(/^\s*\.oc-table-image-placeholder\s*\{([^}]*)\}/m)?.[1] ?? '';

  it('take the surface and the edge from theme tokens', () => {
    expect(rule).toContain('background: var(--oc-gray-100)');
    expect(rule).toContain('border: 1px solid var(--oc-gridline)');
  });
});
