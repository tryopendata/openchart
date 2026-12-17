/**
 * A consumer that installed none of the vanilla package's optional peers.
 * Every entry that doesn't need one must still load; the entries built on one
 * must fail only when used, naming the peer to install.
 */
import { readFileSync } from 'node:fs';

/** Entries that must load with no optional peer installed. */
const PEERLESS_ENTRIES = [
  '@opendata-ai/openchart-vanilla',
  '@opendata-ai/openchart-vanilla/static',
  '@opendata-ai/openchart-vanilla/sequence',
  '@opendata-ai/openchart-vanilla/story',
  '@opendata-ai/openchart-vanilla/gif',
  '@opendata-ai/openchart-vanilla/static-png',
];

const spec = {
  mark: 'bar',
  data: [{ region: 'North', value: 1 }],
  encoding: { x: { field: 'region', type: 'nominal' }, y: { field: 'value', type: 'quantitative' } },
};

/** Settles a promise into the outcome a caller observes: its value's kind, or the error's name and message. */
async function outcome(promise) {
  try {
    const value = await promise;
    return { resolved: value?.constructor?.name ?? typeof value };
  } catch (error) {
    return { name: error.name, code: error.code, message: error.message.split('\n')[0] };
  }
}

/** @param fontPath - A valid font, so the PNG call gets past font checks to its peers. */
export default async function optionalPeersAbsent(fontPath) {
  const loaded = {};
  for (const entry of PEERLESS_ENTRIES) loaded[entry] = Object.keys(await import(entry)).length > 0;
  const { renderStaticPNG } = await import('@opendata-ai/openchart-vanilla/static-png');
  const png = await outcome(renderStaticPNG(spec, { width: 100, height: 100, fonts: [{ family: 'Inter', data: new Uint8Array(readFileSync(fontPath)) }] }));
  const graph3d = await outcome(import('@opendata-ai/openchart-vanilla/graph-3d'));
  return {
    loaded,
    png,
    graph3d: { name: graph3d.name, code: graph3d.code, missing: /Cannot find package '([^']+)'/.exec(graph3d.message)?.[1] },
  };
}
