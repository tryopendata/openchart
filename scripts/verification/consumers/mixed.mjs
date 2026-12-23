/**
 * Checks an application that loads several visualization families from the packed release: what
 * each family downloads before it draws, and that the page then works in Chromium.
 *
 *   bun run build && bun run check:mixed-consumer
 *
 * Exits 1 with one line per problem. docs/bundle-size.md explains the numbers.
 */
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { APPS } from './mixed/build.mjs';
import { inspectApp } from './mixed/inspect.mjs';
import { installMixedConsumer } from './mixed/install.mjs';
import { visitApps } from './mixed/visit.mjs';

const install = installMixedConsumer(join(import.meta.dirname, '../../..'));
try {
  const inspected = {};
  for (const name of Object.keys(APPS)) inspected[name] = await inspectApp(install, name);
  for (const [name, { sizes }] of Object.entries(inspected)) {
    console.log(name);
    for (const [family, { files, minified, gzip }] of Object.entries(sizes)) {
      const [size, zipped] = [minified, gzip].map((bytes) => `${(bytes / 1024).toFixed(1)} kB`.padStart(10));
      console.log(`  ${family.padEnd(9)}${String(files).padStart(3)} files ${size} ${zipped} gzip`);
    }
  }
  const report = (problems) => {
    for (const problem of problems) console.error(`FAIL ${problem}`);
    if (problems.length > 0) process.exitCode = 1;
  };
  // Printed before Chromium starts, so a browser failure can't hide what the graph already showed.
  report(Object.values(inspected).flatMap(({ problems }) => problems));
  const browser = await chromium.launch();
  try {
    report(await visitApps(browser, install, inspected));
  } finally {
    await browser.close();
  }
  if (!process.exitCode) console.log('Every family draws in Chromium and transfers only the files listed.');
} finally {
  install.remove();
}
