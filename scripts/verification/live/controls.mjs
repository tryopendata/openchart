/** Selects the review matrix and uniform publisher workload from the frozen demo corpus. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const digest = '483189396522365e3ba132691a2984d469572652c5397d31663fc758e1e3611a';

const references = [
  'comparison/bar-basic',
  'comparison/bar-grouped',
  'change-over-time/line-series',
  'correlation/scatter-basic',
  'correlation/heatmap-basic',
  'maps/choropleth-basic',
  'tables/basic',
  'flow/sankey-basic',
  'flow/graph-basic',
  'change-over-time/race',
  'framing/chrome-byline',
  'style/presets-broadsheet',
  'maps/tile-basic',
  'comparison/barlist-groups',
];

const mounts = {
  table: 'createTable',
  graph: 'createGraph',
  sankey: 'createSankey',
  race: 'createRace',
  map: 'createGeoMap',
  tilemap: 'createTileMap',
  barlist: 'createBarList',
};

/** Identifies the exact bytes used for a replay. */
export function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Loads the original specs without applying the site's theme.
 * @throws {Error} If the corpus can't be read or differs from the approved inputs.
 */
export function controls() {
  const bytes = readFileSync(new URL('../inputs.json', import.meta.url));
  const inputsSha256 = sha256(bytes);
  if (inputsSha256 !== digest) throw new Error(`Unexpected inputs.json SHA-256: ${inputsSha256}`);
  const demos = new Map(JSON.parse(bytes).map((demo) => [demo.id, demo]));
  const selected = references.map((id) => demos.get(id));
  const captures = selected.flatMap((demo) =>
    [330, 360, 680].flatMap((width) =>
      ['light', 'dark'].map((mode) => ({
        ...fixture(demo, width),
        mode,
        file: `${demo.id.replace('/', '--')}-${width}-${mode}.png`,
      })),
    ),
  );

  // All twelve use the same public in-place refresh API in v9.
  const charts = selected.filter(({ spec }) => !spec.type);
  const additionalCharts = [
    'comparison/bar-stacked',
    'comparison/column-basic',
    'change-over-time/line-basic',
    'change-over-time/area-basic',
    'comparison/bar-highlight',
  ];
  for (const id of additionalCharts) charts.push(demos.get(id));
  return { inputsSha256, captures, publisher: charts.map((demo) => fixture(demo, 360)) };
}

function fixture({ id, spec, height, phoneHeight }, width) {
  return {
    id,
    route: mounts[spec.type] ?? 'createChart',
    spec,
    specSha256: sha256(JSON.stringify(spec)),
    width,
    height: width < 640 ? phoneHeight : height,
  };
}
