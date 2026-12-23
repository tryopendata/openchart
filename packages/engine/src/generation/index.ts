/**
 * @opendata-ai/openchart-engine/generation
 *
 * Compact chart schemas for model output, built from field names the host supplies. This entry is
 * separate from the engine root so that no chart renderer carries it.
 */

export { prepareChartGeneration } from './prepare';
export {
  type AnthropicFormat,
  anthropicFormat,
  type OpenAIFormat,
  openAIFormat,
} from './providers';
export type {
  ChartGeneration,
  GeneratedChart,
  GenerationField,
  GenerationMark,
  GenerationRequest,
  GenerationResult,
  GenerationSchema,
} from './types';
