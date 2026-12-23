#!/usr/bin/env node
/**
 * Opt-in live check of `anthropicFormat`. It calls the paid Claude API, so CI never runs it.
 *
 *   ANTHROPIC_API_KEY=... node scripts/generation-live/anthropic.mjs [--model <id>]
 *
 * Request shape: https://platform.claude.com/docs/en/build-with-claude/structured-outputs
 */
import { anthropicFormat } from '@opendata-ai/openchart-engine/generation';
import { runCommand } from './check.mjs';

function connect({ default: Anthropic }) {
  const client = new Anthropic();
  return async ({ model, instructions, prompt, format }) => {
    // No server-side fallback: the record has to describe the model that was asked for.
    const response = await client.messages.create({
      model,
      max_tokens: 16000,
      system: instructions,
      messages: [{ role: 'user', content: prompt }],
      output_config: { effort: 'medium', format },
    });
    // A refusal or the token limit can end a response before its JSON is complete.
    if (response.stop_reason !== 'end_turn') {
      throw new Error(`The response stopped with ${response.stop_reason}.`);
    }
    const text = response.content.find((block) => block.type === 'text')?.text;
    if (text === undefined) throw new Error('The response has no text block.');
    return { text, model: response.model };
  };
}

await runCommand({
  provider: 'anthropic',
  keyName: 'ANTHROPIC_API_KEY',
  sdk: '@anthropic-ai/sdk',
  defaultModel: 'claude-opus-5-5',
  format: anthropicFormat,
  connect,
});
