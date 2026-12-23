/** Builds one app of the mixed consumer and checks its chunk graph. */
import { APPS, buildApp } from './build.mjs';
import { emittedSources, familyClosures, sizeOf } from './graph.mjs';
import { contentProblems, playbackProblems, sizeProblems } from './limits.mjs';

/**
 * Builds an app and measures what each family loads before it draws.
 *
 * @param options.plugins - Vite plugins that plant a fault, for tests.
 * @returns The build, each family's initial files and sizes, and one line per problem found.
 * @throws {Error} When the app doesn't build or a chunk the graph names is missing.
 */
export async function inspectApp(install, name, options) {
  const app = APPS[name];
  const { families } = app;
  const build = await buildApp(install, app, options);
  const closures = familyClosures(build.chunks, app.pages, families);
  const sizes = {};
  const problems = [];
  for (const family of families) {
    sizes[family] = sizeOf(build.chunks, closures[family]);
    const sources = await emittedSources(build.chunks, closures[family]);
    problems.push(...contentProblems(`${name}: ${family}`, family, sources, { reader: !app.control, migrations: app.migrations }));
  }
  if (!app.player) problems.push(...playbackProblems(name, await emittedSources(build.chunks, build.chunks.keys())));
  if (families.length > 1) {
    sizes.mixed = sizeOf(build.chunks, new Set(families.flatMap((family) => [...closures[family]])));
  }
  problems.push(...sizeProblems(name, sizes));
  return { ...build, closures, sizes, problems };
}
