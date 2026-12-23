/**
 * Authored chart and layer forms the compiler accepts beyond the canonical
 * TypeScript types, added to the generated schema after the chart union is
 * hoisted (see chart-union.mjs).
 *
 * - `data` on charts, layer leaves and layers takes a bare row array or the
 *   Vega-Lite wrapper `{ values: [...] }`, closed to that single key.
 * - An `x`/`y` channel may be `{ aggregate: 'count' }` with no field, which
 *   spec sugar expands into an aggregate transform.
 * - A layer's shared `LayerEncoding` takes the generic channels plus the
 *   mark-only ones (`order`, `time`) a leaf may inherit.
 * - A layer's children are `LayerChartSpec` leaves or nested layers. A leaf
 *   keeps the closed chart base and its mark's own `mark` and `encoding`
 *   schemas, but `data`, `encoding` and every channel are optional because an
 *   ancestor layer may supply them.
 *
 * Structure only. These contextual checks stay with the semantic pass that
 * runs after expansion and inheritance:
 *
 * - every leaf has non-empty data from itself or an ancestor;
 * - every channel its mark requires is present after merging ancestor
 *   encodings, every inherited channel suits the leaf's mark, and a layer
 *   contains at least one leaf;
 * - a fieldless count compiles on `x`, `y` and matching tooltips;
 * - fields name columns in the data, and `type` matches the values.
 */

import { definitionName, definitionRef } from './definitions.mjs';

const DATA_ROWS = { type: 'array', items: { $ref: definitionRef('DataRow') } };

const CHART_DATA = {
  description:
    'Data rows, either as a bare array or wrapped as `{ values: [...] }` (Vega-Lite form, unwrapped before compiling). `{ url }` is not supported.',
  anyOf: [
    DATA_ROWS,
    {
      type: 'object',
      additionalProperties: false,
      required: ['values'],
      properties: { values: DATA_ROWS },
    },
  ],
};

const LAYER_CHART_DESCRIPTION =
  'A chart inside a layer. It may omit data, encoding and channels that an ancestor layer supplies; the compiler checks them after inheritance.';

/**
 * Points a `data` property at the shared ChartData definition, keeping its description.
 *
 * @throws {Error} When the generated property is not a plain DataRow array.
 */
function acceptDataWrapper(owner, label) {
  const data = owner.properties.data;
  if (JSON.stringify({ type: data.type, items: data.items }) !== JSON.stringify(DATA_ROWS)) {
    throw new Error(
      `${label}.data is no longer a DataRow array; update scripts/schema/authored-forms.mjs.`,
    );
  }
  owner.properties.data = { $ref: definitionRef('ChartData'), description: data.description };
}

/**
 * Field types may be inferred. Positions and matching tooltips use a transformation that
 * synthesizes a field from a count aggregate.
 *
 * @throws {Error} When a new channel shape needs its own inheritance rules.
 */
function positionChannels(defs, marks) {
  const ref = definitionRef('EncodingChannel<DataRow>');
  const channel = defs[definitionName(ref)];
  if (JSON.stringify(channel.required) !== JSON.stringify(['field', 'type'])) {
    throw new Error('EncodingChannel<DataRow> no longer requires field and type.');
  }
  channel.required = ['field'];
  const facet = defs['FacetChannel<DataRow>'];
  if (JSON.stringify(facet.required) !== JSON.stringify(['field', 'type']))
    throw new Error('Review inferred facet channels after the facet definition changed.');
  facet.required = ['field'];
  const size = defs['SizeChannel<DataRow>'];
  if (JSON.stringify(size.required) !== JSON.stringify(['field', 'type']))
    throw new Error('Review inferred size channels after the size definition changed.');
  size.required = ['field'];
  const { required: _required, ...position } = channel;
  defs.PositionChannel = {
    ...position,
    anyOf: [
      { required: ['field'] },
      { required: ['aggregate'], properties: { aggregate: { const: 'count' } } },
    ],
  };
  // Density synthesizes its vertical field. An author can set only its axis.
  const density = defs['DensityEncoding<DataRow>'];
  if (density.properties.y.$ref !== ref)
    throw new Error('Review the generated density y channel before allowing an omitted field.');
  density.properties.y = { ...position, description: 'Density supplies the vertical field when omitted.' };
  const encodings = marks.map(({ encodingRef }) => defs[definitionName(encodingRef)]);
  if (defs['Encoding<DataRow>']) encodings.push(defs['Encoding<DataRow>']);
  for (const encoding of encodings) {
    for (const option of encoding.properties.tooltip?.anyOf ?? []) {
      const item = option.items ?? option;
      if (item.$ref === ref) item.$ref = definitionRef('PositionChannel');
    }
    for (const key of ['x', 'y']) {
      const property = encoding.properties[key];
      if (property?.$ref === ref) property.$ref = definitionRef('PositionChannel');
    }
  }
}

/** A channel schema without its description, for spotting identical declarations. */
function channelShape(schema) {
  const { description: _description, ...shape } = schema;
  return JSON.stringify(shape);
}

/**
 * The shared layer encoding: the generic `Encoding<DataRow>` channels, plus
 * each channel only some marks declare. A mark-only channel declared with
 * different shapes accepts any of them.
 */
function layerEncoding(defs, marks) {
  const shared = defs['Encoding<DataRow>'];
  const markOnly = new Map();
  for (const { encodingRef } of marks) {
    const channels = defs[definitionName(encodingRef)].properties;
    for (const [channel, schema] of Object.entries(channels)) {
      if (Object.hasOwn(shared.properties, channel)) continue;
      const variants = markOnly.get(channel) ?? new Map();
      variants.set(channelShape(schema), schema);
      markOnly.set(channel, variants);
    }
  }
  const extra = [...markOnly].map(([channel, variants]) => {
    const schemas = [...variants.values()];
    const schema = schemas.length === 1 ? schemas[0] : { anyOf: schemas };
    return [channel, schema];
  });
  return {
    type: 'object',
    additionalProperties: false,
    description:
      'Channels a layer shares with its children, including mark-specific ones such as `order`. Each child checks inherited channels against its own mark. Playback (`time`) requires a standalone chart.',
    properties: { ...shared.properties, ...Object.fromEntries(extra) },
  };
}

/** Only relax the required channels at the point of inheritance. */
function leafEncoding(defs, ref) {
  const { required, ...partial } = defs[definitionName(ref)];
  return required?.length ? partial : { $ref: ref };
}

/** A leaf inherits required channels but keeps its mark's channel restrictions. */
function layerChartSpec(defs, marks) {
  return {
    description: LAYER_CHART_DESCRIPTION,
    anyOf: marks.map(({ markSchema, encodingRef }) => ({
      allOf: [
        { $ref: definitionRef('ChartSpecBase') },
        {
          type: 'object',
          required: ['mark'],
          properties: { mark: structuredClone(markSchema), encoding: leafEncoding(defs, encodingRef) },
        },
      ],
    })),
  };
}

/**
 * Adds the authored data, count and layer forms to a schema whose chart union
 * has been hoisted. No-op for schemas without charts.
 *
 * @param marks - The mark/encoding pairs returned by hoistChartUnion.
 * @throws {Error} When a generated definition these forms rewrite changed shape.
 */
export function addAuthoredChartForms(schema, marks) {
  const defs = schema.definitions;
  if (!defs?.ChartSpecBase) return;
  defs.ChartData = CHART_DATA;
  acceptDataWrapper(defs.ChartSpecBase, 'ChartSpecBase');
  positionChannels(defs, marks);
  if (!defs.LayerSpec) return;

  acceptDataWrapper(defs.LayerSpec, 'LayerSpec');
  defs.LayerEncoding = layerEncoding(defs, marks);
  const encoding = defs.LayerSpec.properties.encoding;
  defs.LayerSpec.properties.encoding = {
    $ref: definitionRef('LayerEncoding'),
    description: encoding.description,
  };
  defs.LayerChartSpec = layerChartSpec(defs, marks);
  defs.LayerSpec.properties.layer.items = {
    anyOf: [{ $ref: definitionRef('LayerChartSpec') }, { $ref: definitionRef('LayerSpec') }],
  };
}
