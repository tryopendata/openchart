/** Opens every app of the mixed consumer in Chromium and compares what happened with its graph. */
import { isDeepStrictEqual } from 'node:util';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { APPS } from './build.mjs';
import { drawingProblems, serveApp, settle, transferProblems } from './browser.mjs';
import { BAD_DOCUMENT, DOCUMENTS, OLD_DOCUMENT } from './documents.mjs';
import { chunkOf, staticClosure } from './graph.mjs';

/** Exports that load their code on first use, with the chunk that proves it. */
const EXPORTS = { table: ['svg', /\/table-export-/], chart: ['gif', /\/export-gif-/] };

/** Runs `visit` with the app served to a fresh browser profile, so nothing is cached from another visit. */
async function withPage(browser, app, documents, options, visit) {
  const server = await serveApp(app, documents, options);
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  try {
    return await visit(await context.newPage(), server);
  } finally {
    await context.close();
    await server.close();
  }
}

const urlOf = (app, origin, family) => {
  const page = [...app.assets.keys()].find((file) => file.startsWith(`${family}-`) && file.endsWith('.html')) ?? 'lazy.html';
  return `${origin}/${page}?document=${family}`;
};

/** Files a family's page transfers by the time it settles: its graph, plus the step text of a sequence. */
function expectedFiles(name, { chunks, closures }, family) {
  if (family !== 'sequence' || APPS[name].control) return closures[family];
  return new Set([...closures.sequence, ...staticClosure(chunks, [chunkOf(chunks, 'describe')])]);
}

/** Whether moving the mounted player to its second step redraws the chart. */
function playerMoves(page) {
  const { atMs, durationMs } = DOCUMENTS.sequence.sequence.steps[1];
  return page.evaluate(async (ms) => {
    const stage = document.querySelector('#stage');
    const before = stage.innerHTML;
    window.outcome.view.sequence?.seek(ms);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return stage.innerHTML !== before;
  }, atMs + durationMs);
}

/** Loads each family on its own, then exports from the ones whose encoder is a separate chunk. */
async function visitFamilies(browser, name, app) {
  const problems = [];
  const outcomes = {};
  for (const family of APPS[name].families) {
    const label = `${name}: ${family}`;
    await withPage(browser, app, DOCUMENTS, {}, async (page, server) => {
      await page.goto(urlOf(app, server.origin, family));
      outcomes[family] = await settle(page);
      problems.push(...drawingProblems(label, outcomes[family]));
      problems.push(...transferProblems(label, server.takeScripts(), app.chunks, expectedFiles(name, app, family)));
      if (family === 'sequence' && outcomes[family].state === 'drawn' && !(await playerMoves(page)))
        problems.push(`${label} didn't change when its player moved to another step`);
      if (!EXPORTS[family] || outcomes[family].state !== 'drawn') return;
      const [format, chunk] = EXPORTS[family];
      const { size, cause } = await page.evaluate(async (kind) => {
        try {
          const file = await window.outcome.view.export(kind, kind === 'gif' ? { width: 160, fps: 4 } : undefined);
          return { size: file.size ?? file.length };
        } catch (error) {
          return { cause: String(error) };
        }
      }, format);
      const loaded = server.takeScripts().map(({ file }) => file);
      if (cause) {
        problems.push(`${label} failed to export ${format}: ${cause}`);
        return;
      }
      if (!(size > 0)) problems.push(`${label} exported an empty ${format}`);
      if (!loaded.some((file) => chunk.test(file))) problems.push(`${label} exported ${format} without loading ${chunk}`);
    });
  }
  return { problems, outcomes };
}

/** Loads one of each family in frames on one page, where shared files should transfer once. */
async function visitArticle(browser, name, app) {
  const { families } = APPS[name];
  const documents = Object.fromEntries(families.map((family) => [family, DOCUMENTS[family]]));
  return withPage(browser, app, documents, {}, async (page, server) => {
    await page.goto(`${server.origin}/article`);
    const problems = [];
    for (const family of families) problems.push(...drawingProblems(`${name}: mixed ${family}`, await settle(page.frame(family))));
    const expected = new Set(families.flatMap((family) => [...expectedFiles(name, app, family)]));
    return [...problems, ...transferProblems(`${name}: mixed`, server.takeScripts(), app.chunks, expected)];
  });
}

/** Loads one document in the runtime reader and returns its outcome and the scripts it transferred. */
function readDocument(browser, app, document, options = {}) {
  return withPage(browser, app, { saved: document }, options, async (page, server) => {
    await page.goto(`${server.origin}/lazy.html?document=saved`);
    return { outcome: await settle(page), scripts: server.takeScripts().map(({ file }) => file) };
  });
}

/** Checks refusal, repair and a chunk lost in a deploy, none of which may lose the fallback silently. */
async function visitFaults(browser, install, inspected) {
  const problems = [];
  const engine = await import(pathToFileURL(join(install.consumerRoot, 'node_modules/@opendata-ai/openchart-engine/dist/index.js')).href);
  const reader = inspected.reader;

  const refuses = async (name, document) => {
    const { outcome, scripts } = await readDocument(browser, inspected[name], document);
    const { errors } = engine.validateSpec(document.spec);
    if (errors.length === 0) problems.push(`${name}: the document it should refuse is valid`);
    if (outcome.state !== 'refused' || !outcome.fallback) problems.push(`${name}: a refused document ended ${outcome.state}`);
    if (!isDeepStrictEqual(outcome.errors, JSON.parse(JSON.stringify(errors))))
      problems.push(`${name}: reported ${JSON.stringify(outcome.errors)}, the engine reports ${JSON.stringify(errors)}`);
    const adapters = scripts.filter((file) => /\/(?:chart|table|map|sequence)-/.test(file));
    if (adapters.length > 0) problems.push(`${name}: loaded ${adapters.join(', ')} for a refused document`);
  };
  await refuses('reader', BAD_DOCUMENT);
  await refuses('reader without migrations', OLD_DOCUMENT);
  const repaired = await readDocument(browser, reader, OLD_DOCUMENT);
  problems.push(...drawingProblems('reader: repaired v8 chart', repaired.outcome));

  const missing = chunkOf(reader.chunks, 'table');
  const { outcome } = await readDocument(browser, reader, DOCUMENTS.table, { missing });
  if (outcome.state !== 'failed' || !outcome.fallback || !outcome.cause?.includes(missing))
    problems.push(`reader: losing ${missing} ended ${outcome.state} (${outcome.cause}), expected a failure that names it and keeps the fallback`);
  return problems;
}

/**
 * Lists the families whose drawing differs from the page that imports that factory alone, and the
 * sequences whose step text differs from the engine's. A page that never drew is reported elsewhere.
 */
async function drawnProblems(install, drawn) {
  const { describeSteps } = await import(pathToFileURL(join(install.consumerRoot, 'src/describe.js')).href);
  const expected = describeSteps(DOCUMENTS.sequence.spec, DOCUMENTS.sequence.sequence);
  const controls = Object.assign({}, ...Object.keys(drawn).filter((name) => APPS[name].control).map((name) => drawn[name]));
  const problems = [];
  for (const [name, outcomes] of Object.entries(drawn)) {
    if (APPS[name].control) continue;
    for (const [family, { state, markup, steps }] of Object.entries(outcomes)) {
      const control = controls[family];
      if (state !== 'drawn' || control.state !== 'drawn') continue;
      if (markup !== control.markup) problems.push(`${name}: ${family} drew something other than its single-import control`);
      if (family === 'sequence' && !isDeepStrictEqual(steps, expected))
        problems.push(`${name}: described its steps as ${JSON.stringify(steps)}, the engine gives ${JSON.stringify(expected)}`);
    }
  }
  return problems;
}

/**
 * Runs every app through its families, a mixed article and the reader's failure paths.
 *
 * @param inspected - `inspectApp` results by app name.
 * @returns One line per problem.
 * @throws {Error} When the browser fails.
 */
export async function visitApps(browser, install, inspected) {
  const problems = [];
  const drawn = {};
  for (const [name, app] of Object.entries(inspected)) {
    const visit = await visitFamilies(browser, name, app);
    problems.push(...visit.problems);
    drawn[name] = visit.outcomes;
    if (APPS[name].families.length > 1) problems.push(...(await visitArticle(browser, name, app)));
  }
  return [...problems, ...(await drawnProblems(install, drawn)), ...(await visitFaults(browser, install, inspected))];
}
