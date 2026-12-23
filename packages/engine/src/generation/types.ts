/** The request, schema and results of building a compact chart schema for a model. */
import type { ChartSpec, DataRow, FieldType, VizInput } from '@opendata-ai/openchart-core';
import type { ValidationError } from '../compiler/types';

/** One column the model may use. Only the name and type are described, never its values. */
export interface GenerationField {
  name: string;
  type: FieldType;
}

/** A mark the compact schema can describe. */
export type GenerationMark = 'bar' | 'line';

/** What the host lets the model choose from. */
export interface GenerationRequest {
  fields: GenerationField[];
  marks: GenerationMark[];
}

/**
 * The JSON Schema subset the projection uses. Every object is closed and lists each property as
 * required, there is no recursion, and the first property of each `anyOf` branch is an enum that
 * names the branch.
 */
export type GenerationSchema = {
  type?: string | string[];
  description?: string;
  enum?: string[];
  properties?: Record<string, GenerationSchema>;
  required?: string[];
  additionalProperties?: false;
  items?: GenerationSchema;
  anyOf?: GenerationSchema[];
  $ref?: string;
  $defs?: Record<string, GenerationSchema>;
};

/** A value, or every problem found, each located by a JSON Pointer into the input that was read. */
export type GenerationResult<T> = { ok: true; value: T } | { ok: false; errors: ValidationError[] };

/** A chart that passed `validateSpec`, or the model's reason for not drawing one. */
export type GeneratedChart =
  | { kind: 'chart'; spec: ChartSpec }
  | { kind: 'unsupported'; reason: string };

/** A compact schema with the functions that read and write documents in its format. */
export interface ChartGeneration {
  /** Send this to the model, through a provider format such as `anthropicFormat`. */
  schema: GenerationSchema;
  /**
   * Turn the model's parsed JSON into a chart of `rows` and run `validateSpec` on it. Paths that
   * start with `/chart` or are empty point into `output`; any other path points into the chart
   * that was built from it.
   */
  decode(output: unknown, rows: DataRow[]): GenerationResult<GeneratedChart>;
  /**
   * Write an existing chart in the compact format, for a prompt example or an edit. Its rows are
   * left out. Anything else the format cannot hold is an error at its path in `spec`.
   */
  encode(spec: VizInput): GenerationResult<{ chart: object }>;
}
