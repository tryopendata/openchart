/** Runs the public vanilla lifecycle in Chromium against the built entry point. */
import {
  createBarList,
  createChart,
  createGeoMap,
  createGraph,
  createRace,
  createSankey,
  createTable,
  createTileMap,
} from '../../../packages/vanilla/dist/index.js';
import { observe } from './observe.mjs';

const vanilla = {
  createBarList,
  createChart,
  createGeoMap,
  createGraph,
  createRace,
  createSankey,
  createTable,
  createTileMap,
};
const publisher = document.querySelector('main');
const mounted = [];
const nextFrame = () => new Promise(requestAnimationFrame);

function appearance(mode) {
  return { darkMode: mode === 'dark' ? 'force' : 'off' };
}

/**
 * Mounts the specified fixtures into bare hosts of their original size.
 * @throws {Error} If a public mount or the race seek fails.
 */
export function mount(fixtures) {
  document.body.className = fixtures[0].mode;
  const start = performance.now();
  for (const fixture of fixtures) {
    const { route, spec, width, height, mode } = fixture;
    const host = document.createElement('div');
    host.style.width = `${width}px`;
    // Table height comes from its rows, including the phone card layout.
    if (spec.type !== 'table') host.style.height = `${height}px`;
    publisher.append(host);
    const original = JSON.stringify(spec);
    const instance = vanilla[route](host, spec, appearance(mode));
    mounted.push({ host, instance, fixture, original });
    if (spec.type === 'race') {
      instance.pause();
      const periods = new Set(spec.data.map((row) => row[spec.encoding.time.field]));
      instance.seek(periods.size - 1);
    }
  }
  return performance.now() - start;
}

/**
 * Waits for a drawn, stable force layout instead of guessing a simulation duration.
 * @throws {Error} When the seeded graph never paints or keeps moving.
 */
async function settleGraph({ host, instance }) {
  const canvas = host.querySelector('canvas');
  const deadline = performance.now() + 15000;
  const stableFrames = 15;
  let previous;
  let matches = 0;
  while (performance.now() < deadline) {
    await nextFrame();
    if (!instance.entrancePlayed) continue;
    const frame = canvas.toDataURL();
    matches = frame === previous ? matches + 1 : 0;
    previous = frame;
    if (matches < stableFrames) continue;
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    const rgba = new Uint32Array(pixels.data.buffer);
    if (rgba.some((pixel) => pixel !== rgba[0])) return instance.getCamera();
  }
  throw new Error('Graph canvas stayed blank or did not settle within 15 seconds');
}

/**
 * Reads the live output after layout and asynchronous drawing.
 * @throws {Error} If the graph fails to settle or a fixture has no visible output.
 */
export async function inspect() {
  await document.fonts.ready;
  await nextFrame();
  await nextFrame();
  const observations = [];
  for (const { host, instance, fixture } of mounted) {
    const state = {};
    if (fixture.spec.type === 'graph') state.camera = await settleGraph({ host, instance });
    if (fixture.spec.type === 'race') state.playback = instance.getState();
    observations.push({ ...observe(host, fixture), ...state });
  }
  return observations;
}

/**
 * Times a publisher class change plus v9's explicit appearance update.
 * @throws {Error} If any chart rejects the new appearance.
 */
export function refresh(mode) {
  const start = performance.now();
  document.body.className = mode;
  for (const { instance } of mounted) instance.setTheme(appearance(mode));
  return performance.now() - start;
}

/**
 * Checks that mounts release their content before the document is discarded.
 * @throws {AggregateError} If a mount fails to destroy or changes its input.
 */
export async function destroy() {
  const failures = [];
  const start = performance.now();
  for (const { instance, original, fixture } of mounted) {
    try {
      instance.destroy();
      if (JSON.stringify(fixture.spec) !== original) throw new Error('Spec changed');
    } catch (cause) {
      failures.push(new Error(`${fixture.id}: ${cause.message}`, { cause }));
    }
  }
  const destroyMs = performance.now() - start;
  await nextFrame();
  await nextFrame();
  const remaining = [...publisher.children].filter((host) => host.hasChildNodes());
  remaining.push(...document.body.querySelectorAll(':scope > :not(main)'));
  if (failures.length) throw new AggregateError(failures, failures.map(String).join(', '));
  return { destroyMs, remaining: remaining.map((node) => node.outerHTML.slice(0, 200)) };
}
