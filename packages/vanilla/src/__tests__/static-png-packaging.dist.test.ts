import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { barSpec } from '../__test-fixtures__/specs';
import { renderStaticSVG } from '../static';

const run = promisify(execFile);
const loader = new URL('../__test-fixtures__/static-png/missing-peer-loader.mjs', import.meta.url)
  .href;
const svgEntry = new URL('../../dist/static.js', import.meta.url).href;
const pngEntry = new URL('../../dist/static-png-entry.js', import.meta.url).href;
const fontFile = new URL('../__test-fixtures__/static-png/Inter-Regular.ttf', import.meta.url).href;
const size = { width: 320, height: 200, idPrefix: 'packaging' };

async function isolated(missing: string, source: string) {
  const { stdout, stderr } = await run(
    process.execPath,
    ['--no-warnings', '--experimental-loader', loader, '--input-type=module', '--eval', source],
    {
      env: { ...process.env, OPENCHART_MISSING_PEER: missing },
      maxBuffer: 1024 * 1024,
    },
  );
  expect(stderr).toBe('');
  return JSON.parse(stdout);
}

describe('published static subpaths with optional PNG peers unavailable', () => {
  it('renders SVG with no PNG exports or optional-peer imports', async () => {
    const actual = await isolated(
      'all',
      `
      const api = await import(${JSON.stringify(svgEntry)});
      const svg = api.renderStaticSVG(${JSON.stringify(barSpec)}, ${JSON.stringify(size)});
      console.log(JSON.stringify({ exports: Object.keys(api).sort(), svg }));
    `,
    );
    expect(actual).toEqual({
      exports: ['renderRaceStaticSVG', 'renderSequenceStepSVG', 'renderStaticSVG'],
      svg: renderStaticSVG(barSpec, size),
    });
  });

  it.each([
    'buffer',
    'bidi-js',
    'unicode-properties',
    'fontkit',
    '@cf-wasm/resvg',
  ])('reports how to install missing optional peer %s', async (peer) => {
    const actual = await isolated(
      peer,
      `
      const api = await import(${JSON.stringify(pngEntry)});
      const { readFile } = await import('node:fs/promises');
      const fonts = [{ family: 'Fixture', data: await readFile(new URL(${JSON.stringify(fontFile)})) }];
      let error;
      try {
        if (${JSON.stringify(peer)} === '@cf-wasm/resvg') await api.renderStaticPNG(${JSON.stringify(barSpec)}, { ...${JSON.stringify(size)}, fonts });
        else api.createFontMeasure(fonts);
      } catch (cause) { error = cause; }
      if (!error) throw new Error('Missing optional peer was accepted');
      console.log(JSON.stringify({ name: error.name, message: error.message, family: error.family ?? null, cause: error.cause?.code, typed: error instanceof api.StaticFontError || error instanceof api.StaticPNGError }));
    `,
    );
    const message = `Cannot load optional peer "${peer}". Install it with: npm install ${peer}.`;
    expect(actual).toEqual({
      name: peer === '@cf-wasm/resvg' ? 'StaticPNGError' : 'StaticFontError',
      message: peer === '@cf-wasm/resvg' ? message : `Font "(dependencies)": ${message}`,
      family: peer === '@cf-wasm/resvg' ? null : '(dependencies)',
      cause: 'ERR_MODULE_NOT_FOUND',
      typed: true,
    });
  });
});
