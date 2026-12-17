/** Supplemental publication inputs. The 49 reference documents stay byte-for-byte intact. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MARK_TYPES } from '@opendata-ai/openchart-core';
import {
  compileChart,
  compileGraph,
  compileLayer,
  compileSankey,
  validateSpec,
} from '@opendata-ai/openchart-engine';
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import fixtures from '../verification/inputs.json' with { type: 'json' };

const example = id => structuredClone(fixtures.find(f => f.id === id).spec);
const ranking = example('comparison/bar-basic');
const singleton = {
  mark: 'circle',
  encoding: ranking.encoding,
  data: [{ country: 'São Paulo', population: 0 }],
};
const partialPreset = { fonts: { family: example('style/presets-essay').theme.fonts.family } };
const chrome = { title: 'Évolution', source: 'Institut' };

function checkSvg(spec, options) {
  const svg = renderStaticSVG(spec, options);
  assert.match(svg, new RegExp('^<svg [^>]*viewBox="0 0 ' + options.width + ' [0-9.]+".*?data-theme="' +
    (options.darkMode === 'force' ? 'dark' : 'light') + '"'));
  assert.doesNotMatch(svg, /\b(?:NaN|Infinity|undefined)\b/);
  return svg;
}

function marks(spec) {
  if (spec.layer) return spec.layer.flatMap(marks);
  if (spec.type) return [];
  return [spec.mark.type ?? spec.mark];
}

test('every mark and family can publish a translated title and credit with a partial preset', () => {
  const covered = new Set();
  const kinds = new Set();
  const variants = [...fixtures.map(({spec}) => spec), singleton];
  for (const input of variants) {
    const names = marks(input);
    if (input.type ? kinds.has(input.type) : names.every(name => covered.has(name))) continue;
    const spec = { ...input, chrome };
    const before = structuredClone(spec);
    assert.deepEqual(validateSpec(spec).errors, []);
    for (const dark of [false, true]) {
      const options = {
        width: 320, height: 480, theme: partialPreset,
        hostTheme: { '--oc-bg': dark ? '#151515' : '#fafafa' },
      };
      if (spec.type === 'graph' || spec.type === 'sankey') {
        const graph = spec.type === 'graph';
        const compile = graph ? compileGraph : compileSankey;
        const layout = compile(spec, { ...options, darkMode: dark });
        assert.equal(layout.chrome.title.text, chrome.title);
        assert.equal(layout.chrome.source.text, chrome.source);
        assert.equal(layout.theme.colors.background, 'transparent');
        const ids = graph ? spec.nodes.map(n => n.id) : spec.data.flatMap(d => [d.source, d.target]);
        assert.deepEqual(new Set(layout.nodes.map(n => graph ? n.id : n.nodeId)), new Set(ids));
      } else {
        const svg = checkSvg(spec, { ...options, darkMode: dark ? 'force' : 'off' });
        for (const text of Object.values(chrome)) assert.ok(svg.includes(text), input.type ?? names.join());
      }
    }
    assert.deepEqual(spec, before);
    for (const name of names) covered.add(name);
    if (spec.type) kinds.add(spec.type);
  }
  assert.deepEqual(covered, new Set(MARK_TYPES));
  assert.deepEqual(kinds, new Set(['barlist', 'graph', 'map', 'race', 'sankey', 'table', 'tilemap']));
});

for (const width of [320, 330, 360, 680]) {
  for (const axisTick of [undefined, 12, 14]) {
    const options = { width, height: 480, theme: axisTick ? { fonts: { sizes: { axisTick } } } : {} };
    test(`zero, negative and translated categories at ${width}px with ${axisTick ?? 'default'} ticks`, () => {
      for (const height of [99, 100, 150, 199, 200]) {
        const layout = compileChart(singleton, { ...options, height });
        assert.equal(layout.chrome.title, undefined);
        const [point] = layout.marks;
        assert.equal(point.aria.label, 'São Paulo: 0');
        assert.ok(point.r > 0 && Number.isFinite(point.cx) && Number.isFinite(point.cy));
        assert.deepEqual(layout.marks.map(m => m.data), singleton.data);
      }
      const data = [
        { country: 'República Democrática del Congo', population: -7 },
        { country: 'Åland', population: 0 },
        { country: '東京', population: 3 },
        ...ranking.data.map((d, i) => ({country: d.country, population: i + 7})),
      ];
      const layout = compileChart({ ...ranking, data }, options);
      assert.deepEqual(layout.marks.map(m => m.data), data);
      const [negative, zero, positive] = layout.marks;
      assert.ok(negative.x < zero.x && positive.width > 0);
      assert.ok(Math.abs(negative.x + negative.width - zero.x) < 0.001);
      assert.equal(positive.x, zero.x);
      assert.match(negative.aria.label, /República Democrática del Congo: −7/);
      assert.equal(positive.aria.label, '東京: 3');
    });
  }
}

test('tiny slices keep their identities beyond the palette and missing map data stays hatched', () => {
  const pie = example('part-to-whole/pie-small-slices');
  pie.data.at(-1).emissions = 0.001;
  const warnings = [];
  const {marks: arcs, a11y} = compileChart(pie, { width: 330, height: 420, onWarn: message => warnings.push(message) });
  assert.deepEqual(arcs.map(m => m.key), ['China', 'United States', 'India', 'Russia', 'Japan', 'Other']);
  assert.deepEqual(arcs.at(-1).data, {country: 'Other', emissions: 3290.001});
  assert.deepEqual(a11y.dataTableFallback, [
    ['emissions', 'country'], ...pie.data.map(d => [d.emissions, d.country]),
  ]);
  assert.ok(arcs.every(m => m.endAngle > m.startAngle && !m.path.includes('NaN')));
  assert.ok(warnings.some(message => message.includes('12 categories')));
  const map = { ...example('maps/choropleth-basic'), data: [] };
  for (const darkMode of ['force', 'off']) {
    const svg = checkSvg(map, { width: 360, height: 400, darkMode });
    const pattern = svg.match(/<pattern [^>]*id="([^"]+)"/)?.[1];
    assert.ok(pattern && svg.includes('fill="url(#' + pattern + ')"'));
  }
});

test('independent scales, faceted rows and an edited annotation survive the narrow frame', () => {
  const options = {width: 330, height: 520};
  const line = example('change-over-time/line-series');
  const layer = [1, 1000].map(factor => ({
    mark: 'line',
    data: line.data.slice(0, 5).map(({date, gdp}) => ({date, gdp: gdp * factor})),
    encoding: {x: line.encoding.x, y: line.encoding.y},
  }));
  const {marks} = compileLayer({ layer, resolve: { scale: { y: 'independent' } } }, options);
  const lines = marks.filter(m => m.type === 'line');
  assert.deepEqual(lines.map(m => m.points.map(p => p.row.gdp)), layer.map(l => l.data.map(d => d.gdp)));
  for (const [i, point] of lines[0].points.entries()) {
    assert.ok(Math.abs(point.y - lines[1].points[i].y) < 0.01);
  }
  const facet = example('composition/facet-independent');
  const panels = compileChart(facet, options);
  const rows = panels.marks.flatMap(m => m.points.map(p => p.row));
  assert.deepEqual(new Set(rows), new Set(facet.data));
  const annotated = example('comparison/column-annotated');
  annotated.annotations[0].text = 'Révision';
  assert.match(checkSvg(annotated, options), /Révision/);
});
