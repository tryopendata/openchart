import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const root = process.cwd(),
  req = createRequire(join(root, 'package.json'));
const { renderStaticSVG, renderSequenceStepSVG } = req('./packages/vanilla/dist/static.js');
const { compileGraph, compileSankey } = req('./packages/engine/dist/index.js');
const output = process.argv[2];
if (!output)
  throw Error('Run bun /path/to/capture.mjs NEW_OUTPUT_DIRECTORY from the built repository.');
const sha = (s) => createHash('sha256').update(s).digest('hex');
const version = req('./packages/vanilla/package.json').version;
const files = {
  'comparison/bar': 'bar-basic bar-grouped bar-stacked bar-labels bar-highlight',
  'comparison/more':
    'column-basic column-long-labels column-annotated barlist-groups range-arrow lollipop-diverging',
  'comparison/pyramid': 'pyramid-2025',
  'change-over-time/line': 'line-basic line-series line-focus',
  'change-over-time/area': 'area-basic',
  'change-over-time/stacked-area': 'stacked-area-normalize',
  'change-over-time/calendar': 'calendar-basic',
  'change-over-time/race': 'race race-table',
  'composition/layers': 'layer-bars-rule layer-direct-labels',
  'composition/facets': 'facet-shared facet-independent',
  'correlation/scatter': 'scatter-basic scatter-labelled',
  'correlation/heatmap': 'heatmap-basic',
  'distribution/histogram': 'histogram-basic',
  'distribution/density': 'density-basic',
  'distribution/beeswarm': 'beeswarm-lanes',
  'distribution/tick-strip': 'tick-basic',
  'distribution/error-bars': 'errorbars-basic',
  'part-to-whole/pie-donut': 'pie-small-slices donut-leader-lines',
  'part-to-whole/parliament': 'parliament-basic',
  'part-to-whole/waffle': 'waffle-basic',
  'maps/choropleth': 'choropleth-basic',
  'maps/tile-map': 'tile-basic',
  'flow/graph': 'graph-basic',
  'flow/sankey': 'sankey-basic',
  'tables/data-table': 'basic totals',
  'behavior/sequence': 'chart-sequence',
  'framing/chrome': 'chrome-topic chrome-byline',
  'style/presets': 'presets-essay presets-broadsheet presets-wire presets-terminal',
};
const parse = JSON.parse,
  encode = JSON.stringify;
const fixtures = process.argv[3]
  ? parse(readFileSync(process.argv[3], 'utf8'))
  : Object.entries(files).flatMap(([file, ids]) => {
      const src = 'site/src/demos/' + file + '.ts',
        module = req('./' + src);
      return ids.split(' ').map((name) => {
        const id = file.split('/')[0] + '/' + name,
          d = Object.values(module).find((v) => v?.id === id);
        if (!d) throw Error('Missing ' + id + ' in ' + src);
        return {
          id,
          src,
          spec: d.spec,
          sequence: d.controls?.sequence?.spec,
          height: d.height ?? 400,
          phoneHeight: d.phoneHeight ?? d.height ?? 400,
        };
      });
    });
mkdirSync(output);
const frozen = encode(fixtures);
writeFileSync(join(output, 'inputs.json'), frozen);
const results = [];
for (const d of parse(frozen)) {
  if (!/^[a-z0-9-]+\/[a-z0-9-]+$/.test(d.id)) throw Error('Invalid id ' + d.id);
  const base = d.id.replace('/', '--'),
    input = encode(d.spec);
  for (const width of [330, 360, 680])
    for (const darkMode of ['off', 'force']) {
      const options = { width, height: width < 640 ? d.phoneHeight : d.height, darkMode };
      const id = base + '-' + width + '-' + (darkMode === 'off' ? 'light' : 'dark');
      const meta = { demo: d.id, sha256: sha(input), ...options };
      try {
        const spec = parse(input);
        if (['sankey', 'graph'].includes(spec.type)) {
          const compile = spec.type === 'graph' ? compileGraph : compileSankey;
          const layout = compile(spec, { ...options, darkMode: darkMode === 'force' });
          if (layout.theme.isDark !== (darkMode === 'force')) {
            throw Error('Unexpected resolved mode: ' + layout.theme.isDark);
          }
          results.push({
            ...meta,
            route: 'compile only',
            isDark: layout.theme.isDark,
            text: layout.theme.colors.text,
            dimensions: layout.dimensions,
            area: layout.area,
            chrome: [layout.chrome.topHeight, layout.chrome.bottomHeight],
          });
        } else {
          let svg;
          if (d.sequence) {
            const step = renderSequenceStepSVG(spec, d.sequence, 'zoom', options);
            if (!step.ok) throw Error(encode(step.diagnostics));
            svg = step.value;
          } else svg = renderStaticSVG(spec, options);
          if (!svg.startsWith('<svg') || !svg.endsWith('</svg>')) throw Error('Expected SVG');
          const rootTag = svg.slice(0, svg.indexOf('>') + 1);
          const viewBox = rootTag.match(/viewBox="([^"]+)"/)?.[1];
          const mode = rootTag.match(/data-theme="([^"]+)"/)?.[1];
          // The terminal preset supplies its own dark surface, even in off mode.
          const isDark = darkMode === 'force' || d.id === 'style/presets-terminal';
          if (!viewBox || mode !== (isDark ? 'dark' : 'light')) {
            throw Error('Unexpected static viewBox or mode: ' + rootTag);
          }
          writeFileSync(join(output, id + '.svg'), svg);
          results.push({
            ...meta,
            route: d.sequence ? 'sequence zoom' : 'static',
            file: id + '.svg',
            svgSha256: sha(svg),
            isDark,
            viewBox,
          });
        }
        if (input !== encode(spec)) throw Error('Input changed');
      } catch (cause) {
        throw Error(id, { cause });
      }
    }
}
writeFileSync(
  join(output, 'manifest.json'),
  encode({ version, inputsSha256: sha(frozen), results }, null, 2),
);
console.log({
  version,
  fixtures: fixtures.length,
  inputsSha256: sha(frozen),
  runs: results.length,
  svg: results.filter((r) => r.file).length,
});
