import { describe, expect, it } from 'vitest';
import { isSafeLogoSource, readLogoSize } from '../logo-source';

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAAoCAYAAABX9yJ4';
const svg = (content: string) => `data:image/svg+xml,${encodeURIComponent(content)}`;

describe('logo data URLs', () => {
  it.each([
    png,
    svg('<svg width="120" height="40"/>'),
    'data:image/svg+xml;charset=utf-8,<svg/>',
    'data:image/svg+xml;charset=UTF-8,<svg/>',
    'data:image/svg+xml,<svg onload="alert(1)"><script>x</script></svg>',
    'data:image/svg+xml,"><img src=x onerror=alert(1)>',
    'data:image/svg+xml;base64,PHN2Zy8+',
    'data:image/svg+xml;charset=utf-8;base64,PHN2Zy8+',
  ])('accepts supported source %s', (src) => {
    expect(isSafeLogoSource(src)).toBe(true);
  });
  it.each([
    'javascript:alert(1)',
    'https://example.com/logo.png',
    'data:text/html,<svg/>',
    'data:image/png;base64,"><script>',
    'data:image/png;base64,',
    'data:image/png;base64,AAAA===',
    'data:image/svg+xml;utf8,<svg/>',
    'DATA:image/svg+xml,<svg/>',
    'data:image/SVG+xml,<svg/>',
    'data:image/svg+xml;BASE64,PHN2Zy8+',
  ])('rejects unsupported source %s', (src) => {
    expect(isSafeLogoSource(src)).toBe(false);
  });
  it.each([
    [png, { width: 120, height: 40 }],
    [svg('<svg width="120px" height="40px" viewBox="0 0 1 1"/>'), { width: 120, height: 40 }],
    [svg('<svg viewBox="0 0 3 1"/>'), { width: 3, height: 1 }],
    ['data:image/svg+xml;base64,PHN2ZyB2aWV3Qm94PSIwIDAgMyAxIi8+', { width: 3, height: 1 }],
    [svg('<!-- <svg width="99" height="1"/> --><svg viewBox="0 0 3 1"/>'), { width: 3, height: 1 }],
    ['data:image/svg+xml;base64,%%%', null],
    [svg('<svg/>'), null],
    [svg('<svg width="100%" height="50%"/>'), null],
    ['data:image/svg+xml,%ZZ', null],
    ['data:image/png;base64,AAAA', null],
  ])('reads dimensions from %s', (src, expected) => {
    expect(readLogoSize(src)).toEqual(expected);
  });
});
