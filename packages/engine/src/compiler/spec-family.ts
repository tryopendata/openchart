/**
 * Spec family classification: which compiler an authored spec object belongs to.
 *
 * The generic validateSpec dispatch and the chart-only compile path both read
 * this, so they agree on which inputs are charts. It imports no validator.
 */

/** Typed families and the public compiler a caller should use for each. */
const TYPED_SPEC_COMPILERS = {
  table: 'compileTable',
  graph: 'compileGraph',
  sankey: 'compileSankey',
  tilemap: 'compileTileMap',
  map: 'compileGeoMap',
  barlist: 'compileBarList',
  race: 'prepareRace and layoutRace',
} as const;

/** A spec family selected by a `type` discriminator. */
export type TypedSpecFamily = keyof typeof TYPED_SPEC_COMPILERS;

/** Every family a spec object can belong to. */
export type SpecFamily = 'chart' | 'layer' | TypedSpecFamily;

/**
 * Classify a spec object. A known `type` wins over `layer` and `mark`; a
 * `layer` array wins over `mark`. Returns undefined for an object with none.
 */
export function specFamily(spec: Record<string, unknown>): SpecFamily | undefined {
  const type = spec.type;
  if (typeof type === 'string' && Object.hasOwn(TYPED_SPEC_COMPILERS, type)) {
    return type as TypedSpecFamily;
  }
  if (Array.isArray(spec.layer)) return 'layer';
  if ('mark' in spec) return 'chart';
  return undefined;
}

/** The error compileChart throws for a spec of another typed family. */
export function wrongChartFamilyError(family: TypedSpecFamily): Error {
  return new Error(
    `compileChart received a ${family} spec. Use ${TYPED_SPEC_COMPILERS[family]} instead.`,
  );
}
