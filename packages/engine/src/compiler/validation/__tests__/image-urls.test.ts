/**
 * Table image cells set `img.src` from data values, so validateSpec accepts only
 * web, data-image and relative URLs in a column with `image` config.
 */
import { describe, expect, it } from 'vitest';
import { validateSpec } from '../../validate';

function imageTable(urls: unknown[]) {
  return {
    type: 'table',
    data: urls.map((logo, index) => ({ name: `Row ${index}`, logo })),
    columns: [{ key: 'name' }, { key: 'logo', image: { width: 24, height: 24 } }],
  };
}

describe('table image cell URLs', () => {
  it.each([
    'https://example.com/a.png',
    'http://example.com/a.png',
    'data:image/png;base64,AA==',
    '/flags/us.png',
    'flags/us.png',
  ])('accepts %s', (url) => {
    expect(validateSpec(imageTable([url])).errors).toEqual([]);
  });

  it.each([
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    'vbscript:x',
    'data:text/html,<script>x</script>',
    '//evil.example/x.png',
    ' javascript:alert(1)',
    'java\tscript:alert(1)',
    '\\\\evil.example/a.png',
    '/\\evil.example/a.png',
    '/\t/evil.example/a.png',
  ])('rejects %s at the row and field pointer', (url) => {
    expect(validateSpec(imageTable(['https://example.com/ok.png', url])).errors).toEqual([
      expect.objectContaining({ code: 'INVALID_VALUE', path: '/data/1/logo' }),
    ]);
  });

  it('ignores empty and non-string values', () => {
    expect(validateSpec(imageTable(['', null, 42])).errors).toEqual([]);
  });

  it('leaves the same URL alone in a column without image config', () => {
    const spec = {
      type: 'table',
      data: [{ name: 'A', logo: 'javascript:alert(1)' }],
      columns: [{ key: 'name' }, { key: 'logo' }],
    };
    expect(validateSpec(spec).errors).toEqual([]);
  });
});
