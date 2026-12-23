#!/usr/bin/env node
/**
 * Opt-in live check of `openAIFormat`. It calls the paid OpenAI API, so CI never runs it.
 *
 *   OPENAI_API_KEY=... node scripts/generation-live/openai.mjs [--model <id>]
 *
 * Request shape: https://developers.openai.com/api/docs/guides/structured-outputs
 */
import { openAIFormat } from '@opendata-ai/openchart-engine/generation';
import { runCommand } from './check.mjs';

function connect({ default: OpenAI }) {
  const client = new OpenAI();
  return async ({ model, instructions, prompt, format }) => {
    const response = await client.responses.create({
      model,
      instructions,
      input: prompt,
      text: { format },
    });
    if (response.status !== 'completed') {
      const reason = response.incomplete_details?.reason ?? response.error?.message ?? 'no reason';
      throw new Error(`The response is ${response.status}: ${reason}.`);
    }
    const parts = response.output.flatMap((item) => (item.type === 'message' ? item.content : []));
    const refusal = parts.find((part) => part.type === 'refusal');
    if (refusal) throw new Error(`The model refused: ${refusal.refusal}`);
    return { text: response.output_text, model: response.model };
  };
}

await runCommand({
  provider: 'openai',
  keyName: 'OPENAI_API_KEY',
  sdk: 'openai',
  defaultModel: 'gpt-6.3-astra',
  format: openAIFormat,
  connect,
});
