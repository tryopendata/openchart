/** Run a packed consumer with isolated module loading and report its observable results. */
import { writeFileSync } from 'node:fs';
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
import { MessageChannel, receiveMessageOnPort } from 'node:worker_threads';

const [fixturePath, reportPath, options] = process.argv.slice(2);
const { args, svelte } = JSON.parse(options);
const { port1, port2 } = new MessageChannel();
if (svelte) register('./svelte-loader.mjs', import.meta.url);
register('./load-recorder.mjs', import.meta.url, { data: port2, transferList: [port2] });
const { default: runFixture } = await import(pathToFileURL(fixturePath).href);
const result = await runFixture(...args);
// Each load sends its path before the import can finish, so no timer or drain wait is needed.
const loaded = [];
for (let item; (item = receiveMessageOnPort(port1)); ) loaded.push(item.message);
port1.close();
writeFileSync(reportPath, JSON.stringify({ result, loaded }));
