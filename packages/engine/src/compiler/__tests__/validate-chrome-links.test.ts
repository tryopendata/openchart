import { describe, expect, it } from 'vitest';
import { validateSpec } from '../validate';

const chart = {
  mark: 'point',
  data: [{ x: 1, y: 2 }],
  encoding: { x: { field: 'x', type: 'quantitative' }, y: { field: 'y', type: 'quantitative' } },
};
const keys = ['eyebrow', 'title', 'subtitle', 'source', 'byline', 'footer', 'brand'];

describe('chrome links', () => {
  it.each([
    'javascript:alert(1)',
    'data:text/html,x',
    'ftp://x',
    '/relative',
    'https://',
    42,
    null,
  ])('rejects unsafe href %j at the authored key', (href) => {
    const errors = validateSpec({ ...chart, chrome: { source: { text: 'Source', href } } }).errors;
    expect(errors).toEqual([
      expect.objectContaining({
        code: 'INVALID_VALUE',
        path: '/chrome/source/href',
        message: 'chrome.source.href must be an http, https or mailto link.',
      }),
    ]);
  });

  it.each([
    'http://example.com',
    'https://example.com/data',
    'mailto:source@example.com',
  ])('accepts %s on every chrome key', (href) => {
    expect(
      validateSpec({
        ...chart,
        chrome: Object.fromEntries(keys.map((key) => [key, { text: key, href }])),
      }).errors,
    ).toEqual([]);
  });

  it.each([
    'table',
    'map',
    'graph',
    'sankey',
    'tilemap',
    'barlist',
    'race',
  ])('checks href on %s specs', (type) => {
    const errors = validateSpec({
      type,
      chrome: { title: { text: 'Title', href: '/bad' } },
    }).errors;
    expect(errors.filter((e) => e.path === '/chrome/title/href')).toEqual([
      expect.objectContaining({
        code: 'INVALID_VALUE',
        message: 'chrome.title.href must be an http, https or mailto link.',
      }),
    ]);
  });

  it('checks root and leaf chrome on layered specs', () => {
    const errors = validateSpec({
      chrome: { source: { text: 'Root', href: '/bad' } },
      layer: [{ ...chart, chrome: { title: { text: 'Leaf', href: 'javascript:x' } } }],
    }).errors;
    expect(errors.filter((e) => e.path.endsWith('/href')).map((e) => e.path)).toEqual([
      '/chrome/source/href',
      '/layer/0/chrome/title/href',
    ]);
  });
});
