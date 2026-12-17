/**
 * Entry point of a consumer process: runs a fixture's default export and writes
 * its result, with every module URL the process loaded, to a JSON report.
 * A fixture that throws exits the process non-zero with the error on stderr.
 *
 * Usage: node --import load-recorder.mjs run-fixture.mjs <fixture> <report> <args-json>
 */
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { LOADED_MODULES_KEY } from './load-recorder.mjs';

const [fixturePath, reportPath, argsJson] = process.argv.slice(2);
const { default: runFixture } = await import(pathToFileURL(fixturePath).href);
const result = await runFixture(...JSON.parse(argsJson));
const loaded = [...globalThis[LOADED_MODULES_KEY]];
writeFileSync(reportPath, JSON.stringify({ result, loaded }));
