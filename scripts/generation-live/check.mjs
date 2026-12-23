/** Runs the shared cases against one provider and records what happened. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareChartGeneration } from '@opendata-ai/openchart-engine/generation';
import { CASES } from './cases.mjs';
import { grade } from './grade.mjs';

const INSTRUCTIONS =
  'Choose a chart for the request by filling in the response schema. The application adds the rows, so refer to columns by name only. If the schema cannot express every part of the request, answer with the unsupported form.';

const bytes = (value) => Buffer.byteLength(JSON.stringify(value));

async function runCase(testCase, { model, format, ask }) {
  const { fields, prompt, id } = testCase;
  const generation = prepareChartGeneration({ fields, marks: ['bar', 'line'] });
  if (!generation.ok) throw new Error(`${id}: ${JSON.stringify(generation.errors)}`);
  const formatted = format(generation.value.schema);
  if (!formatted.ok) throw new Error(`${id}: ${JSON.stringify(formatted.errors)}`);
  const columns = fields.map(({ name, type }) => `${name} (${type})`).join(', ');
  const record = { id, schemaBytes: bytes(generation.value.schema) };
  try {
    const answer = await ask({
      model,
      instructions: INSTRUCTIONS,
      prompt: `Columns: ${columns}\n\n${prompt}`,
      format: formatted.value,
    });
    const output = JSON.parse(answer.text);
    const problems = grade(testCase, generation.value, output);
    return { ...record, servedBy: answer.model, passed: problems.length === 0, problems, output };
  } catch (error) {
    // One refused or failed request is a result to record. The other cases still run.
    return { ...record, passed: false, problems: [`${error.name}: ${error.message}`] };
  }
}

/**
 * Run every case and return the record of the run.
 *
 * @param provider - Provider name for the record.
 * @param model - Model id to request.
 * @param format - Wraps a schema for the provider: `anthropicFormat` or `openAIFormat`.
 * @param ask - Sends one request and resolves to `{ text, model }`. Throws on a refusal, a
 *   response that was cut off or an API error.
 */
export async function runLiveCheck({ provider, model, format, ask }) {
  const cases = [];
  for (const testCase of CASES) cases.push(await runCase(testCase, { model, format, ask }));
  const date = new Date().toISOString().slice(0, 10);
  return { provider, model, date, passed: cases.every((entry) => entry.passed), cases };
}

/** The value after `--model`, or the default. */
function modelFrom(argv, fallback) {
  const at = argv.indexOf('--model');
  return at === -1 ? fallback : (argv[at + 1] ?? fallback);
}

/**
 * Command line of an adapter's check. Without the key it says so and exits 0 without a request.
 * Otherwise it writes `results/<provider>-<model>.json` and exits 1 if any case failed.
 *
 * @param keyName - Environment variable that holds the API key.
 * @param sdk - npm name of the provider's SDK, installed only for this check.
 * @param connect - Builds `ask` from the imported SDK module.
 */
export async function runCommand({ provider, keyName, sdk, defaultModel, format, connect }) {
  if (!process.env[keyName]) {
    console.log(`Skipped the ${provider} live check: ${keyName} is not set. Nothing was sent.`);
    return;
  }
  let module;
  try {
    module = await import(sdk);
  } catch (error) {
    if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
    console.error(`The ${provider} live check needs ${sdk}. Run: bun add --no-save ${sdk}`);
    process.exitCode = 1;
    return;
  }
  const model = modelFrom(process.argv, defaultModel);
  const record = await runLiveCheck({ provider, model, format, ask: connect(module) });
  const name = `${provider}-${model.replace(/[^\w.-]/g, '_')}.json`;
  const path = fileURLToPath(new URL(`./results/${name}`, import.meta.url));
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(record, null, 2)}\n`);
  for (const { id, passed, schemaBytes, problems } of record.cases) {
    console.log(`${passed ? 'pass' : 'FAIL'} ${id} (${schemaBytes} byte schema) ${problems.join(' ')}`);
  }
  console.log(`${provider} ${model} ${record.date}: ${record.passed ? 'passed' : 'FAILED'}. ${path}`);
  if (!record.passed) process.exitCode = 1;
}
