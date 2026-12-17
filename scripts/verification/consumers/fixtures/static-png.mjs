/**
 * A consumer with the static PNG peers installed renders a chart to PNG bytes
 * with a supplied font, and reports the PNG signature and IHDR dimensions.
 */
import { readFileSync } from 'node:fs';
import { renderStaticPNG } from '@opendata-ai/openchart-vanilla/static-png';

const spec = {
  mark: 'bar',
  chrome: { title: 'Packed PNG' },
  data: [
    { region: 'North', value: 3 },
    { region: 'South', value: 5 },
  ],
  encoding: { x: { field: 'region', type: 'nominal' }, y: { field: 'value', type: 'quantitative' } },
};

/** @param fontPath - A TTF, WOFF or WOFF2 file to lay out and draw text with. */
export default async function staticPng(fontPath) {
  const font = new Uint8Array(readFileSync(fontPath));
  const png = await renderStaticPNG(spec, { width: 300, height: 200, scale: 2, fonts: [{ family: 'Inter', data: font }] });
  const header = new DataView(png.buffer, png.byteOffset, png.byteLength);
  return {
    signature: Buffer.from(png.subarray(0, 8)).toString('hex'),
    chunk: Buffer.from(png.subarray(12, 16)).toString('latin1'),
    width: header.getUint32(16),
    height: header.getUint32(20),
  };
}
