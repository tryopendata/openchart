/** What each family of the mixed consumer may download before it draws, and what it must contain. */

const kB = (n) => n * 1024;

/**
 * Gzip bytes of initial JavaScript by app and family. `mixed` counts every family's files once,
 * as an article with one of each would load them. When a change needs more, raise the entry that
 * failed to the next multiple of 5 kB (1,024 bytes each) at least 1 kB above its measurement, since
 * the same source varies by tens of bytes between packs.
 */
const LIMITS = {
  reader: { chart: kB(445), table: kB(370), map: kB(410), sequence: kB(455), mixed: kB(495) },
  'reader without migrations': { chart: kB(440), table: kB(365), map: kB(405), sequence: kB(450), mixed: kB(490) },
  'reader without playback': { chart: kB(435), table: kB(360), map: kB(405), mixed: kB(475) },
  pages: { chart: kB(445), table: kB(365), map: kB(410), sequence: kB(455), mixed: kB(495) },
  'chart only': { chart: kB(325) },
  'table only': { table: kB(85) },
  'map only': { map: kB(210) },
  'sequence only': { sequence: kB(345) },
};

const PLAYER = 'vanilla/src/sequence/player.ts';
const MIGRATIONS = ['engine/src/migration/v8.ts', 'engine/src/migration/v9.ts'];

/** Code each family can't draw without. */
const REQUIRED = {
  chart: ['src/chart.js', 'vanilla/src/mount.ts', 'engine/src/compile/chart.ts'],
  table: ['src/table.js', 'vanilla/src/table-mount.ts', 'engine/src/tables/compile-table.ts'],
  map: ['src/map.js', 'vanilla/src/map-mount.ts', 'engine/src/geo/compile-geo-map.ts'],
  sequence: ['src/sequence.js', 'vanilla/src/mount.ts', PLAYER],
};

/** Code that loads on use, so no family may carry it up front. */
const ON_DEMAND = [
  'src/describe.js',
  'vanilla/src/table-export.ts',
  'vanilla/src/export-gif.ts',
  'vanilla/src/playback/chart-export-gif.ts',
];

/**
 * The frame-by-frame GIF encoder. The map mount imports it statically, because its export clones
 * the live SVG before anything can change it, so a map is the one family that carries it.
 */
const FRAME_EXPORT = ['vanilla/src/playback/export-gif.ts', 'vanilla/src/gif-frame-encoder.ts', 'vanilla/src/gif-encode.ts'];

/** Code a build without playback must not hold anywhere, not even in a chunk nothing requests. */
const PLAYBACK = ['src/sequence.js', 'src/describe.js', PLAYER];

const ADAPTERS = Object.keys(REQUIRED).map((family) => `src/${family}.js`);

/**
 * Lists the code a family's initial files wrongly hold or lack.
 *
 * @param sources - Emitted bytes by source module, from `emittedSources`.
 * @param options.reader - Whether the app checks documents before drawing them.
 * @param options.migrations - Whether the app opts into repairing older documents.
 */
export function contentProblems(label, family, sources, { reader, migrations }) {
  const required = [...REQUIRED[family], ...(reader ? ['engine/src/compiler/validate.ts'] : []), ...(migrations ? MIGRATIONS : [])];
  const forbidden = [
    ...ADAPTERS.filter((adapter) => adapter !== `src/${family}.js`),
    ...ON_DEMAND,
    ...(family === 'sequence' ? [] : [PLAYER]),
    ...(migrations ? [] : MIGRATIONS),
    ...(family === 'map' ? [] : FRAME_EXPORT),
  ];
  return [
    ...required.filter((source) => !sources.has(source)).map((source) => `${label} is missing ${source}`),
    ...forbidden.filter((source) => sources.has(source)).map((source) => `${label} loads ${source} before drawing`),
  ];
}

/**
 * Lists the playback code left in a build that has no player.
 *
 * @param sources - Emitted bytes by source module across every chunk of the build.
 */
export function playbackProblems(app, sources) {
  return PLAYBACK.filter((source) => sources.has(source)).map((source) => `${app}: the build still holds ${source}`);
}

/**
 * Lists the measured sizes that are over their limit or have none.
 *
 * @param sizes - `sizeOf` results by family, plus `mixed` for an app with several.
 * @param limits - Limits by app name; tests pass their own.
 */
export function sizeProblems(app, sizes, limits = LIMITS) {
  return Object.entries(sizes).flatMap(([family, { gzip, files }]) => {
    const limit = limits[app]?.[family];
    if (limit === undefined) return [`${app}: ${family} has no size limit`];
    return gzip > limit ? [`${app}: ${family} loads ${gzip} gzip bytes in ${files} files, limit ${limit}`] : [];
  });
}
