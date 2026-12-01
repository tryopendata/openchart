import postcss from 'postcss';
import { afterEach, expect, it, vi } from 'vitest';
import { embedFonts, exportSVGWithFonts } from '../export';

function svg(family: string, style = 'normal'): SVGElement {
  const root = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  text.setAttribute('font-family', family);
  text.setAttribute('font-style', style);
  root.appendChild(text);
  return root;
}
function sheet(css: string) {
  const el = document.createElement('style');
  el.textContent = css;
  document.head.appendChild(el);
}
afterEach(() => {
  document.head.replaceChildren();
  vi.unstubAllGlobals();
});

it('embeds explicit bytes in preference to a matching page face', async () => {
  sheet(
    "@font-face { font-family: Brand; src: url(https://example.test/font.woff2) format('woff2'); }",
  );
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  const result = await exportSVGWithFonts(svg('Brand'), {
    fonts: [{ family: 'Brand', data: new Uint8Array([1, 2, 3]) }],
  });
  expect(result).toContain("font-family: 'Brand'; font-weight: 400; font-style: normal");
  expect(result).toContain('data:font/woff2;base64,AQID');
  expect(fetcher).not.toHaveBeenCalled();
});
it('embeds blob and data sources and resolves relative woff URLs', async () => {
  sheet(
    "@font-face { font-family: BlobFont; src: url(blob:https://example.test/id) format('woff2'); } @font-face { font-family: DataFont; src: url(data:font/woff2;base64,AQID) format('woff2'); } @font-face { font-family: Relative; src: url(/fonts/a.woff) format('woff'); }",
  );
  const root = svg('BlobFont');
  for (const family of ['DataFont', 'Relative']) root.appendChild(svg(family).firstChild!);
  const fetcher = vi.fn(async () => new Response(new Uint8Array([4])));
  vi.stubGlobal('fetch', fetcher);
  await embedFonts(root);
  expect(root.textContent).toContain('data:font/woff2;base64,AQID');
  expect(root.textContent).toContain('data:font/woff;base64,BA==');
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher).toHaveBeenCalledWith(new URL('/fonts/a.woff', document.baseURI).href);
});
it('warns once for missing and failed faces', async () => {
  sheet('@font-face { font-family: Broken; src: url(https://example.test/b.woff2); }');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('', { status: 404 })),
  );
  const root = svg('Missing');
  root.appendChild(svg('Missing').firstChild!);
  root.appendChild(svg('Broken').firstChild!);
  const warnings = vi.fn();
  await embedFonts(root, { onFontWarning: warnings });
  expect(warnings.mock.calls.map(([w]) => w)).toEqual(
    expect.arrayContaining([
      { family: 'Missing', weight: '400', style: 'normal', reason: 'no-source' },
      {
        family: 'Broken',
        weight: '400',
        style: 'normal',
        reason: 'fetch-failed',
        url: 'https://example.test/b.woff2',
      },
    ]),
  );
  expect(warnings).toHaveBeenCalledTimes(2);
});
it('escapes hostile family names in one CSS rule', async () => {
  const family = "Brand'; } * { display: none } @font-face { font-family: 'x\\z\nend";
  const root = svg(family);
  await embedFonts(root, { fonts: [{ family, data: new Uint8Array([1]) }] });
  const css = root.querySelector('style')?.textContent ?? '';
  expect(css).toContain(
    "Brand\\'; } * { display: none } @font-face { font-family: \\'x\\\\z\\a end",
  );
  expect(postcss.parse(css).nodes).toHaveLength(1);
});
it('does not embed or warn when disabled', async () => {
  const warn = vi.fn();
  const result = await exportSVGWithFonts(svg('Brand'), {
    embedFonts: false,
    fonts: [{ family: 'Brand', data: new Uint8Array([1]) }],
    onFontWarning: warn,
  });
  expect(result).not.toContain('@font-face');
  expect(warn).not.toHaveBeenCalled();
});

it('embeds another page family while preferring supplied bytes', async () => {
  sheet(
    '@font-face { font-family: Brand; src: url(https://example.test/brand.woff2); } @font-face { font-family: Other; src: url(https://example.test/other.woff2); }',
  );
  const fetcher = vi.fn(async () => new Response(new Uint8Array([2])));
  vi.stubGlobal('fetch', fetcher);
  const root = svg('Brand');
  root.appendChild(svg('Other').firstChild!);
  await embedFonts(root, { fonts: [{ family: 'Brand', data: new Uint8Array([1]) }] });
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher).toHaveBeenCalledWith('https://example.test/other.woff2');
  expect(root.textContent).toContain('base64,AQ==');
  expect(root.textContent).toContain('base64,Ag==');
});
it('reports loaded FontFace API fonts as unsupported', async () => {
  vi.stubGlobal('document', document);
  const original = document.fonts;
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: [{ family: 'Brand', status: 'loaded' }],
  });
  try {
    const warn = vi.fn();
    await embedFonts(svg('Brand'), { onFontWarning: warn });
    expect(warn).toHaveBeenCalledWith({
      family: 'Brand',
      weight: '400',
      style: 'normal',
      reason: 'unsupported-source',
    });
  } finally {
    Object.defineProperty(document, 'fonts', { configurable: true, value: original });
  }
});

it('resolves relative font URLs against their stylesheet', async () => {
  sheet('@font-face { font-family: Relative; src: url(fonts/a.woff2); }');
  Object.defineProperty(document.styleSheets[0], 'href', {
    configurable: true,
    value: 'https://example.test/css/site.css',
  });
  const fetcher = vi.fn(async () => new Response(new Uint8Array([1])));
  vi.stubGlobal('fetch', fetcher);
  await embedFonts(svg('Relative'));
  expect(fetcher).toHaveBeenCalledWith('https://example.test/css/fonts/a.woff2');
});

it('drops control characters other than newline from family names', async () => {
  const family = `Brand${String.fromCharCode(1, 127, 128, 159)}Name`;
  const root = svg(family);
  await embedFonts(root, { fonts: [{ family, data: new Uint8Array([1]) }] });
  expect(root.querySelector('style')?.textContent).toContain("font-family: 'BrandName'");
});

it('embeds an unhinted woff2 data URL without fetching', async () => {
  sheet('@font-face { font-family: Brand; src: url(data:font/woff2;base64,AQID); }');
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  const root = svg('Brand');
  const warn = vi.fn();
  await embedFonts(root, { onFontWarning: warn });
  expect(root.textContent).toContain('data:font/woff2;base64,AQID');
  expect(fetcher).not.toHaveBeenCalled();
  expect(warn).not.toHaveBeenCalled();
});

it('accepts a woff2 extension even with an alternative format hint', async () => {
  sheet(
    "@font-face { font-family: Brand; src: url(https://example.test/a.woff2) format('woff2-variations'); }",
  );
  const fetcher = vi.fn(async () => new Response(new Uint8Array([1])));
  vi.stubGlobal('fetch', fetcher);
  const root = svg('Brand');
  await embedFonts(root);
  expect(root.textContent).toContain('data:font/woff2;base64,AQ==');
});

it('matches weight ranges without treating them as weight 400', async () => {
  sheet(
    '@font-face { font-family: Brand; font-weight: 500 900; src: url(https://example.test/heavy.woff2); } @font-face { font-family: Brand; font-weight: 400; src: url(https://example.test/regular.woff2); }',
  );
  // happy-dom drops valid variable-font weight ranges from CSSOM.
  const rule = document.styleSheets[0].cssRules[0];
  if (!(rule instanceof CSSFontFaceRule)) throw new Error('Expected a font-face rule');
  const getProperty = rule.style.getPropertyValue.bind(rule.style);
  vi.spyOn(rule.style, 'getPropertyValue').mockImplementation((name) =>
    name === 'font-weight' ? '500 900' : getProperty(name),
  );
  const fetcher = vi.fn(async () => new Response(new Uint8Array([1])));
  vi.stubGlobal('fetch', fetcher);
  await embedFonts(svg('Brand'));
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual(['https://example.test/regular.woff2']);
});

it('embeds all character subsets for a used face', async () => {
  sheet(
    '@font-face { font-family: Brand; src: url(https://example.test/latin.woff2); unicode-range: U+0000-00FF; } @font-face { font-family: Brand; src: url(https://example.test/greek.woff2); unicode-range: U+0370-03FF; }',
  );
  const fetcher = vi.fn(
    async (url: string) => new Response(new Uint8Array([url.includes('latin') ? 1 : 2])),
  );
  vi.stubGlobal('fetch', fetcher);
  const root = svg('Brand');
  await embedFonts(root);
  expect(root.textContent).toContain('base64,AQ==');
  expect(root.textContent).toContain('base64,Ag==');
  expect(root.textContent).toContain('unicode-range: U+0000-00FF');
  expect(root.textContent).toContain('unicode-range: U+0370-03FF');
});
it('quotes a page data URL so a quote in it cannot break the src rule', async () => {
  sheet(
    `@font-face { font-family: Quote; src: url("data:font/woff2;name=a'b;base64,AQID") format('woff2'); }`,
  );
  const root = svg('Quote');
  await embedFonts(root);
  expect(root.querySelector('defs > style')?.textContent).toBe(
    "@font-face { font-family: 'Quote'; font-weight: 400; font-style: normal; src: url('data:font/woff2;name=a\\'b;base64,AQID') format('woff2'); }",
  );
});

function weightedSVG(weights: number[], style = 'normal'): SVGElement {
  const root = svg('Brand', style);
  root.replaceChildren();
  for (const weight of weights) {
    const text = svg('Brand', style).firstChild!;
    if (!(text instanceof SVGElement)) throw new Error('Expected SVG text');
    text.setAttribute('font-weight', String(weight));
    text.textContent = `Weight ${weight}`;
    root.appendChild(text);
  }
  return root;
}

it('embeds a supplied variable face once for all used weights in its range', async () => {
  const root = weightedSVG([100, 400, 700, 900]);
  const warnings: unknown[] = [];
  await embedFonts(root, {
    fonts: [{ family: 'Brand', weight: '100 900', data: new Uint8Array([1, 2, 3]) }],
    onFontWarning: (warning) => warnings.push(warning),
  });
  expect(root.querySelector('defs > style')?.textContent).toBe(
    "@font-face { font-family: 'Brand'; font-weight: 100 900; font-style: normal; src: url('data:font/woff2;base64,AQID') format('woff2'); }",
  );
  expect(warnings).toEqual([]);
});

it.each([
  { fonts: [{ family: 'Brand', weight: 400, data: new Uint8Array([1]) }] },
  { fonts: [{ family: 'Brand', weight: '100 600', data: new Uint8Array([2]) }] },
])('warns when supplied fonts do not cover the used face (%j)', async ({ fonts }) => {
  const root = weightedSVG([700]);
  const warnings: unknown[] = [];
  await embedFonts(root, {
    fonts,
    onFontWarning: (warning) => warnings.push(warning),
  });
  expect(root.querySelector('defs')).toBeNull();
  expect(warnings).toEqual([
    { family: 'Brand', weight: '700', style: 'normal', reason: 'no-source' },
  ]);
});

it.each([
  false,
  true,
])('prefers a single weight over a range regardless of order (%s)', async (reverse) => {
  const root = weightedSVG([700]);
  const fonts = [
    { family: 'Brand', weight: 700, data: new Uint8Array([7]) },
    { family: 'Brand', weight: '100 900', data: new Uint8Array([1]) },
  ];
  const warnings: unknown[] = [];
  await embedFonts(root, {
    fonts: reverse ? fonts.reverse() : fonts,
    onFontWarning: (warning) => warnings.push(warning),
  });
  expect(root.querySelector('defs > style')?.textContent).toBe(
    "@font-face { font-family: 'Brand'; font-weight: 700; font-style: normal; src: url('data:font/woff2;base64,Bw==') format('woff2'); }",
  );
  expect(warnings).toEqual([]);
});

it.each([
  'bold-ish',
  '900 100',
  '',
  '100 900 extra',
])('treats invalid supplied weight %j as 400', async (weight) => {
  const root = weightedSVG([400, 700]);
  const warnings: unknown[] = [];
  await embedFonts(root, {
    fonts: [{ family: 'Brand', weight, data: new Uint8Array([1]) }],
    onFontWarning: (warning) => warnings.push(warning),
  });
  expect(root.querySelector('defs > style')?.textContent).toBe(
    "@font-face { font-family: 'Brand'; font-weight: 400; font-style: normal; src: url('data:font/woff2;base64,AQ==') format('woff2'); }",
  );
  expect(warnings).toEqual([
    { family: 'Brand', weight: '700', style: 'normal', reason: 'no-source' },
  ]);
});

it('places a matching single face after an embedded range even when bold text comes first', async () => {
  const root = weightedSVG([700, 400]);
  const warnings: unknown[] = [];
  await embedFonts(root, {
    fonts: [
      { family: 'Brand', weight: 700, data: new Uint8Array([7]) },
      { family: 'Brand', weight: '100 900', data: new Uint8Array([1]) },
    ],
    onFontWarning: (warning) => warnings.push(warning),
  });
  expect(root.querySelector('defs > style')?.textContent).toBe(
    "@font-face { font-family: 'Brand'; font-weight: 100 900; font-style: normal; src: url('data:font/woff2;base64,AQ==') format('woff2'); }\n" +
      "@font-face { font-family: 'Brand'; font-weight: 700; font-style: normal; src: url('data:font/woff2;base64,Bw==') format('woff2'); }",
  );
  expect(warnings).toEqual([]);
});

it.each([
  { weight: '1 99', weights: [1, 99] },
  { weight: '900 1000', weights: [900, 1000] },
  { weight: '450.5 550.5', weights: [450.5, 550.5] },
])('matches CSS numeric weight boundaries for range $weight', async ({ weight, weights }) => {
  const root = weightedSVG(weights);
  const warnings: unknown[] = [];
  await embedFonts(root, {
    fonts: [{ family: 'Brand', weight, data: new Uint8Array([1]) }],
    onFontWarning: (warning) => warnings.push(warning),
  });
  expect(root.querySelector('defs > style')?.textContent).toBe(
    `@font-face { font-family: 'Brand'; font-weight: ${weight}; font-style: normal; src: url('data:font/woff2;base64,AQ==') format('woff2'); }`,
  );
  expect(warnings).toEqual([]);
});

it.each([
  { weights: [400, 700], narrowFirst: false },
  { weights: [700, 400], narrowFirst: false },
  { weights: [400, 700], narrowFirst: true },
  { weights: [700, 400], narrowFirst: true },
])('selects and emits the narrower overlapping face consistently ($weights, narrow first: $narrowFirst)', async ({
  weights,
  narrowFirst,
}) => {
  const root = weightedSVG(weights);
  const fonts = [
    { family: 'Brand', weight: '100 900', data: new Uint8Array([1]) },
    { family: 'Brand', weight: '500 800', data: new Uint8Array([2]) },
  ];
  const warnings: unknown[] = [];
  await embedFonts(root, {
    fonts: narrowFirst ? fonts.reverse() : fonts,
    onFontWarning: (warning) => warnings.push(warning),
  });
  expect(root.querySelector('defs > style')?.textContent).toBe(
    "@font-face { font-family: 'Brand'; font-weight: 100 900; font-style: normal; src: url('data:font/woff2;base64,AQ==') format('woff2'); }\n" +
      "@font-face { font-family: 'Brand'; font-weight: 500 800; font-style: normal; src: url('data:font/woff2;base64,Ag==') format('woff2'); }",
  );
  expect(warnings).toEqual([]);
});

it('treats a range on used text as weight 400', async () => {
  const root = weightedSVG([400]);
  root.querySelector('text')!.setAttribute('font-weight', '100 900');
  const warnings: unknown[] = [];
  await embedFonts(root, {
    fonts: [
      { family: 'Brand', weight: 400, data: new Uint8Array([1]) },
      { family: 'Brand', weight: '100 900', data: new Uint8Array([2]) },
    ],
    onFontWarning: (warning) => warnings.push(warning),
  });
  expect(root.querySelector('defs > style')?.textContent).toBe(
    "@font-face { font-family: 'Brand'; font-weight: 400; font-style: normal; src: url('data:font/woff2;base64,AQ==') format('woff2'); }",
  );
  expect(warnings).toEqual([]);
});

it.each([
  { weights: [400, 600] },
  { weights: [600, 400] },
])('keeps equal-span range selection and CSS order consistent ($weights)', async ({ weights }) => {
  const root = weightedSVG(weights);
  const warnings: unknown[] = [];
  await embedFonts(root, {
    fonts: [
      { family: 'Brand', weight: '100 500', data: new Uint8Array([1]) },
      { family: 'Brand', weight: '300 700', data: new Uint8Array([2]) },
    ],
    onFontWarning: (warning) => warnings.push(warning),
  });
  expect(root.querySelector('defs > style')?.textContent).toBe(
    "@font-face { font-family: 'Brand'; font-weight: 300 700; font-style: normal; src: url('data:font/woff2;base64,Ag==') format('woff2'); }\n" +
      "@font-face { font-family: 'Brand'; font-weight: 100 500; font-style: normal; src: url('data:font/woff2;base64,AQ==') format('woff2'); }",
  );
  expect(warnings).toEqual([]);
});
