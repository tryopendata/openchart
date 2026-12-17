/** Captures the complete publication frame and verifies its visible content. */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { sha256 } from './controls.mjs';
import { onPage } from './replay.mjs';

const headline = '.oc-title, .oc-table-title';
const layers = {
  graph: ['canvas'],
  table: ['table[role="grid"] tbody'],
  sankey: ['.oc-sankey-link path', '.oc-sankey-node rect'],
  race: ['.oc-race-rows rect'],
  barlist: ['.oc-barlist-bar'],
  tilemap: ['.oc-tilemap-tile rect'],
  map: ['.oc-map-feature'],
  bar: ['.oc-mark-rect :is(rect, path)'],
  rect: ['.oc-mark-rect rect'],
  line: ['.oc-mark-line path'],
  point: ['circle.oc-mark-point'],
};

/**
 * Checks fixture identity and resolved appearance independently of the mount call.
 * @throws {AssertionError} When the wrong chart, dimensions, theme or race frame is visible.
 */
export function verify(fixture, observed, mode) {
  const { id, spec, width } = fixture;
  const { heading, bounds, host } = observed;
  assert.equal(heading.title, spec.chrome.title, id);
  assert.equal(host.width, width, `${id} host width`);
  assert.equal(bounds.width, width, `${id} surface width`);
  assert.ok(bounds.height > 0, `${id} has an empty surface`);
  assert.equal(heading.mode, mode, `${id} expected ${mode} headline, got ${heading.ink}`);
  assert.equal(observed.theme, mode, `${id} surface theme`);
  if (spec.type === 'race') {
    assert.equal(observed.period, '2024');
    assert.equal(observed.playback.period.value, 2024);
    assert.equal(observed.playback.playing, false);
  }
}

/**
 * Asks Chromium which faces supplied the actual glyphs, including system fallbacks.
 * @throws {Error} When the heading cannot be inspected.
 */
async function renderedFonts(page) {
  const session = await page.context().newCDPSession(page);
  await session.send('DOM.enable');
  await session.send('CSS.enable');
  try {
    return await headlineFaces(session);
  } catch (error) {
    // An initial resize can detach the heading between CDP calls. Chromium
    // either loses the node id or reports zero glyphs for the detached text.
    if (!error.message.includes('Could not find node with given id') &&
        error.message !== 'No rendered headline glyphs') throw error;
    await page.locator(headline).first().waitFor({ state: 'visible' });
    return await headlineFaces(session);
  } finally {
    await session.detach();
  }
}

async function headlineFaces(session) {
  const { root } = await session.send('DOM.getDocument');
  const { nodeId } = await session.send('DOM.querySelector', {
    nodeId: root.nodeId,
    selector: headline,
  });
  const { fonts } = await session.send('CSS.getPlatformFontsForNode', { nodeId });
  assert.ok(
    fonts.some((face) => face.glyphCount > 0),
    'No rendered headline glyphs',
  );
  return fonts;
}

/**
 * Confirms the headline and each essential layer actually contribute pixels.
 * @throws {Error} When Playwright fails or hiding a layer leaves the PNG unchanged.
 */
async function photograph(page, path, spec) {
  const frame = page.locator('main');
  const png = await frame.screenshot({ path });
  const kind = spec.type ?? spec.mark.type ?? spec.mark;
  for (const selector of [headline, ...layers[kind]]) {
    const hidden = await frame.screenshot({ style: `${selector} { opacity: 0 !important }` });
    assert.ok(!png.equals(hidden), `No visible pixels for ${selector}`);
  }
  return {
    sha256: sha256(png),
    width: png.readUInt32BE(16),
    height: png.readUInt32BE(20),
  };
}

/**
 * Records one bare control, including diagnostics from a failed capture.
 * @throws {Error} If the browser cannot create or release the page.
 */
export async function still(context, directory, fixture) {
  const { spec, ...identity } = fixture;
  const record = { ...identity, errors: [], warnings: [] };
  await onPage(context, record, async (page) => {
    const start = performance.now();
    record.mountMs = await page.evaluate((item) => window.live.mount([item]), fixture);
    [record.observed] = await page.evaluate(() => window.live.inspect());
    record.readyMs = performance.now() - start;
    record.observed.heading.faces = await renderedFonts(page);
    verify(fixture, record.observed, fixture.mode);
    record.png = await photograph(page, join(directory, fixture.file), spec);
    assert.equal(record.png.width, fixture.width);
    assert.equal(record.png.height, Math.ceil(record.observed.host.height));
  });
  return record;
}
