/**
 * Assert that a consumer who imports one thing pays for that one thing.
 *
 * Two checks against the built `dist` output (run `bun run build` first):
 *
 * 1. Residue. Bundle a bare `import '<entry>'` with the package's own files
 *    treated as side-effectful, so the only code left is what a bundler cannot
 *    prove is free of side effects: top-level registration calls, unannotated
 *    `const X = build()` initialisers, `forwardRef(...)` components. Each
 *    package may leave at most RESIDUE_BUDGET bytes of its own code behind.
 *
 * 2. Single-import size. Bundle one named import per mount type and hold the
 *    minified size under a budget, and fail when code that import must never
 *    need shows up in it.
 *
 * Usage:
 *   node scripts/check-tree-shaking.mjs                  # every check
 *   node scripts/check-tree-shaking.mjs --package core   # one package's residue
 *   node scripts/check-tree-shaking.mjs --package core --show
 *       # also print the surviving top-level code of that package
 */
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { lazyImportsExternal } from './bundle-boundaries.mjs';
import { checkSequenceBundle, consumerMap } from './check-library-bundle.mjs';
import { forbidStaticPNGPeers, STATIC_PNG_PEERS } from './static-png-peers.mjs';

const require = createRequire(import.meta.resolve('tsup'));
const { build } = require('esbuild');

const SCOPE = '@opendata-ai/openchart-';

/** Peers and host frameworks a consumer supplies; never part of our weight. */
const EXTERNAL = [
  ...STATIC_PNG_PEERS,
  'gifenc',
  'happy-dom',
  'three',
  '3d-force-graph',
  'three-spritetext',
  'react',
  'react-dom',
  'react/jsx-runtime',
  'vue',
  'svelte',
];

/** Bytes of its own code a package may leave behind in a bare import. */
const RESIDUE_BUDGET = 1024;

/** [package directory, import specifier]. Svelte ships uncompiled components. */
const RESIDUE_ENTRIES = [
  ['core', `${SCOPE}core`],
  ['core', `${SCOPE}core/internal`],
  ['engine', `${SCOPE}engine`],
  ['engine', `${SCOPE}engine/internal`],
  ['engine', `${SCOPE}engine/generation`],
  ['vanilla', `${SCOPE}vanilla`],
  ['vanilla', `${SCOPE}vanilla/static`],
  // Awaiting optional ESM peers preserves a synchronous Node 18 measurer and
  // typed missing-peer failures. Only this opt-in entry gets a larger residue budget.
  ['vanilla', `${SCOPE}vanilla/static-png`, 1280],
  ['vanilla', `${SCOPE}vanilla/story`],
  ['vanilla', `${SCOPE}vanilla/sequence`],
  ['react', `${SCOPE}react`],
  ['vue', `${SCOPE}vue`],
];

/** Declarations that belong to charts; no other mount type may carry them. */
const CHART_ONLY = ['barRenderer', 'lineRenderer', 'pieRenderer', 'validateChartSpec', 'planChart', 'validateSharedPositions', 'validateMeasures'];
const MAP_SIZE_KEY_ONLY = ['measureGeoShapeSizeKey', 'layoutSizeSymbols'];
/** The compact model-output schemas, which only their own engine entry may carry. */
const GENERATION_ONLY = ['prepareChartGeneration', 'buildSchema', 'anthropicFormat', 'openAIFormat'];
/** Declarations that belong to one non-chart type each. */
const OTHER_TYPES = {
  sankey: ['compileSankey', 'validateSankeySpec'],
  table: ['compileTableLayout', 'validateTableSpec'],
  graph: ['compileGraph', 'validateGraphSpec'],
  tilemap: ['compileTileMap', 'validateTileMapSpec'],
  map: ['compileGeoMap', 'validateGeoMapSpec', ...MAP_SIZE_KEY_ONLY],
  barlist: ['compileBarList', 'validateBarListSpec'],
};
const allBut = (...types) =>
  Object.entries(OTHER_TYPES).flatMap(([type, ids]) => (types.includes(type) ? [] : ids));

const NON_CHART_VALIDATORS = [
  ...MAP_SIZE_KEY_ONLY,
  ...allBut().filter((name) => name.startsWith('validate')),
  'validateRaceSpec',
];

const kB = (n) => n * 1024;
const vanilla = (name, maxBytes, forbid) => ({
  pkg: 'vanilla',
  specifier: `${SCOPE}vanilla`,
  name,
  maxBytes,
  forbid,
});
const wrapper = (pkg, name, maxBytes, forbid) => ({
  pkg,
  specifier: `${SCOPE}${pkg}`,
  name,
  maxBytes,
  forbid,
});

// Standalone output can resolve portable paint without browser observation or probes.
const HOST_ONLY = ['readHostTheme', 'readPaint', 'watchAppearance'];

/**
 * Measure single imports in minified bytes. Raise only the entries that need
 * it, rounding the measured bytes up to the next KiB in the change that
 * needs the increase. The forbid lists exclude unrelated declarations.
 *
 * Charts need every chart renderer and only the chart validator. Shaped map size
 * keys belong only to geographic maps. The chart and static entry limits
 * include ordered column checks, shared scales, aggregate planning and scoped
 * warnings, automatic annotation placement, hatch fills and edit previews.
 */
const IMPORT_BUDGETS = [
  {
    pkg: 'vanilla',
    specifier: `${SCOPE}vanilla/sequence`,
    name: 'chartSequence',
    maxBytes: kB(720),
    forbid: NON_CHART_VALIDATORS,
  },
  {
    pkg: 'vanilla',
    specifier: `${SCOPE}vanilla/static`,
    name: 'renderSequenceStepSVG',
    maxBytes: kB(683),
    forbid: [...MAP_SIZE_KEY_ONLY, ...HOST_ONLY],
  },
  {
    pkg: 'vanilla',
    specifier: `${SCOPE}vanilla/static`,
    name: 'renderStaticSVG',
    maxBytes: kB(1094),
    forbid: [
      ...HOST_ONLY,
      'loadStaticFonts',
      'outlineText',
      'createFontMeasure',
      'renderStaticPNG',
      'StaticFontError',
      'StaticPNGError',
    ],
  },
  {
    pkg: 'vanilla',
    specifier: `${SCOPE}vanilla/static-png`,
    name: 'renderStaticPNG',
    maxBytes: kB(1103),
    forbid: HOST_ONLY,
  },
  {
    pkg: 'vanilla',
    specifier: `${SCOPE}vanilla/static-png`,
    name: 'createFontMeasure',
    maxBytes: kB(4.5),
    forbid: ['compileChart', 'renderChartSVG', 'outlineText'],
  },
  vanilla('createSankey', kB(254), [...CHART_ONLY, ...allBut('sankey')]),
  vanilla('createTable', kB(233), [...CHART_ONLY, ...allBut('table')]),
  vanilla('createBarList', kB(247), [...CHART_ONLY, ...allBut('barlist')]),
  vanilla('createGraph', kB(279), [...CHART_ONLY, ...allBut('graph')]),
  vanilla('createTileMap', kB(309), [...CHART_ONLY, ...allBut('tilemap')]),
  vanilla('createGeoMap', kB(598), [...CHART_ONLY, ...allBut('map')]),
  // Inspection reuses the chart validator and channel expansion, without layout or marks.
  {
    pkg: 'engine',
    specifier: `${SCOPE}engine`,
    name: 'inspectSpec',
    maxBytes: kB(178),
    forbid: [...NON_CHART_VALIDATORS, 'compileChart', 'barRenderer', 'lineRenderer', 'pieRenderer'],
  },
  vanilla('createChart', kB(951), [...NON_CHART_VALIDATORS, 'inspectSpec']),
  wrapper('react', 'Sankey', kB(262), [...CHART_ONLY, ...allBut('sankey')]),
  wrapper('react', 'DataTable', kB(243), [...CHART_ONLY, ...allBut('table')]),
  wrapper('react', 'Chart', kB(1004), NON_CHART_VALIDATORS),
  wrapper('vue', 'Sankey', kB(262), [...CHART_ONLY, ...allBut('sankey')]),
  wrapper('vue', 'Chart', kB(1004), NON_CHART_VALIDATORS),
  wrapper('svelte', 'Chart', kB(1002), NON_CHART_VALIDATORS),
];

function packageOf(inputPath) {
  const own = inputPath.match(/packages\/(\w+)\/dist\//);
  if (own) return own[1];
  const dep = inputPath.match(/node_modules\/(?:\.bun\/[^/]+\/node_modules\/)?((?:@[^/]+\/)?[^/]+)/);
  return dep ? dep[1] : inputPath;
}

/** Treat every file in one package's dist as side-effectful. */
function forceSideEffects(pkg) {
  return {
    name: 'force-side-effects',
    setup(b) {
      b.onResolve({ filter: /.*/ }, async (args) => {
        if (args.pluginData?.skip) return undefined;
        const resolved = await b.resolve(args.path, {
          resolveDir: args.resolveDir,
          kind: args.kind,
          importer: args.importer,
          pluginData: { skip: true },
        });
        if (resolved.errors.length > 0 || resolved.external) return resolved;
        const own = resolved.path.includes(`/packages/${pkg}/dist/`);
        return { path: resolved.path, sideEffects: own ? true : resolved.sideEffects };
      });
    },
  };
}

const BUNDLE = {
  bundle: true,
  format: 'esm',
  platform: 'browser',
  write: false,
  metafile: true,
  logLevel: 'error',
  external: EXTERNAL,
};

/** The sections of an unminified bundle that came from one package's dist. */
function ownSections(text, pkg) {
  const out = [];
  let keep = false;
  for (const line of text.split('\n')) {
    if (line.startsWith('// ')) keep = line.includes(`packages/${pkg}/dist/`);
    else if (keep) out.push(line);
  }
  return out.join('\n');
}

/**
 * Own code that survives a bare import. Import statements for externals
 * (`import { forwardRef } from "react"`) are left out: they cost nothing.
 */
async function residue(pkg, specifier) {
  const result = await build({
    ...BUNDLE,
    stdin: { contents: `import '${specifier}';`, resolveDir: resolve('packages', pkg) },
    plugins: [
      ...(specifier.endsWith('/static-png') ? [] : [forbidStaticPNGPeers]),
      lazyImportsExternal,
      forceSideEffects(pkg),
    ],
  });
  const pulled = {};
  const output = Object.values(result.metafile.outputs)[0];
  for (const [input, { bytesInOutput }] of Object.entries(output.inputs)) {
    const owner = packageOf(input);
    if (owner !== pkg) pulled[owner] = (pulled[owner] ?? 0) + bytesInOutput;
  }
  const code = ownSections(result.outputFiles[0].text, pkg)
    .replace(/^import\s[^;]*;$/gm, '')
    .replace(/\n{2,}/g, '\n')
    .trim();
  return { own: Buffer.byteLength(code), pulled, code };
}

// Svelte publishes components and rune modules for the consumer to compile.
const svelteComponents = {
  name: 'svelte-components',
  setup(b) {
    const fromSvelte = createRequire(resolve('packages/svelte/package.json'));
    const { compile, compileModule } = fromSvelte('svelte/compiler');
    b.onLoad({ filter: /\.svelte(\.js)?$/ }, async ({ path }) => {
      const compiler = path.endsWith('.js') ? compileModule : compile;
      return { contents: compiler(await readFile(path, 'utf8'), { filename: path }).js.code };
    });
  },
};

/** Bundle one named import the way a consumer's bundler would. */
async function singleImport({ pkg, specifier, name }, minify) {
  const result = await build({
    ...BUNDLE,
    minify,
    ...(minify ? consumerMap : {}),
    stdin: {
      contents: `import { ${name} } from '${specifier}'; console.log(${name});`,
      resolveDir: resolve('packages', pkg),
    },
    plugins: [
      ...(specifier.endsWith('/static-png') ? [] : [forbidStaticPNGPeers]),
      lazyImportsExternal,
      ...(pkg === 'svelte' ? [svelteComponents] : []),
    ],
  });
  if (!minify) return result.outputFiles[0];
  await checkSequenceBundle(name, result.outputFiles, specifier);
  return result.outputFiles.find((file) => file.path.endsWith('.js'));
}

async function measure(budget) {
  const { contents } = await singleImport(budget, true);
  return { bytes: contents.length, gzipBytes: gzipSync(contents).length };
}

/** Which of `identifiers` are still declared in the bundle for this import. */
async function survivors(budget, identifiers) {
  if (identifiers.length === 0) return [];
  const { text } = await singleImport(budget, false);
  return identifiers.filter((id) =>
    new RegExp(`\\b(?:function|var|const|class) ${id}\\b`).test(text),
  );
}

const args = process.argv.slice(2);
const only = args.includes('--package') ? args[args.indexOf('--package') + 1] : undefined;
const show = args.includes('--show');
const kb = (n) => `${(n / 1024).toFixed(1)} kB`;
const failures = [];

console.log(
  `Residue of a bare import (budget ${RESIDUE_BUDGET} bytes of own code per entry unless noted)`,
);
for (const [pkg, specifier, maxResidue = RESIDUE_BUDGET] of RESIDUE_ENTRIES) {
  if (only && pkg !== only) continue;
  const { own, pulled, code } = await residue(pkg, specifier);
  const others = Object.entries(pulled)
    .filter(([, bytes]) => bytes > 512)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([key, bytes]) => `${key} ${kb(bytes)}`)
    .join(', ');
  const ok = own <= maxResidue;
  console.log(
    `  ${ok ? 'ok  ' : 'FAIL'} ${specifier.padEnd(40)} own ${String(own).padStart(8)} bytes${maxResidue === RESIDUE_BUDGET ? '' : ` (budget ${maxResidue})`}${others ? `  (pulls in: ${others})` : ''}`,
  );
  if (!ok)
    failures.push(
      `${specifier}: ${own} bytes of ${pkg} survive a bare import, budget ${maxResidue}`,
    );
  if (show && code) console.log(code.replace(/^(.{160}).+$/gm, '$1…'));
}

if (!only) {
  console.log('\nSingle named import, minified');
  for (const budget of IMPORT_BUDGETS) {
    const { bytes, gzipBytes } = await measure(budget);
    const leaked = await survivors(budget, [...(budget.forbid ?? []), ...GENERATION_ONLY]);
    const ok = bytes <= budget.maxBytes && leaked.length === 0;
    console.log(
      `  ${ok ? 'ok  ' : 'FAIL'} ${`${budget.name} from ${budget.specifier.replace(SCOPE, '')}`.padEnd(34)} ${kb(bytes).padStart(10)} (${kb(gzipBytes)} gzip), budget ${kb(budget.maxBytes)}`,
    );
    if (bytes > budget.maxBytes)
      failures.push(`${budget.name}: ${bytes} bytes exceeds budget ${budget.maxBytes}`);
    for (const id of leaked) failures.push(`${budget.name}: ${id} must not be in this bundle`);
  }
}

if (failures.length > 0) {
  console.error(
    `\n${failures.length} tree-shaking failure(s):\n${failures.map((f) => `  - ${f}`).join('\n')}`,
  );
  process.exit(1);
}
