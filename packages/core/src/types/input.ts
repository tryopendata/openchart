/** Authored charts before the compiler unwraps rows, infers types and merges layers. */
import type {
  ChartSpec,
  DataRow,
  Encoding,
  EncodingChannel,
  LayerSpec,
  OrderEncoding,
  Transform,
  VizSpec,
} from './spec';

type ChartData<Row> = Row[] | { values: Row[] };

/** Optional inference preserves each channel's own field and type literals. */
export type InferredChannel<C extends { type: unknown }> = Omit<C, 'type'> & { type?: C['type'] };

// Materialize the conditional field keys so a typed spec can also be read
// as a default VizInput. Condition<T> itself is contravariant in T.
type InputCondition<C> =
  C extends Array<infer Item>
    ? InputCondition<Item>[]
    : C extends { field?: infer Field }
      ? Omit<C, 'field'> & { field?: Field }
      : C;

type FieldInput<C> =
  C extends Array<infer Item>
    ? FieldInput<Item>[]
    : C extends { condition: infer Condition }
      ? Omit<C, 'condition'> & { condition: InputCondition<Condition> }
      : C extends { field: string; type: unknown }
        ? InferredChannel<C>
        : C;

type PositionInput<C> =
  C extends Array<infer Item>
    ? PositionInput<Item>[]
    : C extends { field: string; type: unknown }
      ? InferredChannel<C> | (Partial<C> & { field?: never; aggregate: 'count' })
      : C;

type InputEncoding<E, Mark = never> = {
  [K in keyof E]: K extends ('density' extends Mark ? 'y' : never)
    ? Partial<E[K]>
    : K extends 'x' | 'y' | 'tooltip'
      ? PositionInput<E[K]>
      : FieldInput<E[K]>;
} & { [K in Exclude<'time' | 'order', keyof E>]?: never };

// Distribute over the canonical union before relaxing channels, so each mark
// retains its own options and required encoding keys.
type MarkInput<Spec, Child extends boolean> = Spec extends { mark: infer Mark; encoding: infer E }
  ? { mark: Mark } & (Child extends true
      ? { encoding?: Partial<InputEncoding<E, Mark>> }
      : { encoding: InputEncoding<E, Mark> })
  : never;

// A transform can produce new columns. Only the compiler knows which ones
// survive, and they never change the type of the source rows.
// Keep literal column completions alongside the open set of transform aliases.
type Alias = string & Record<never, never>;
type DerivedColumns<Row> = Row & Record<Alias, unknown>;

type ChartMark<Row extends DataRow, Child extends boolean> =
  | MarkInput<ChartSpec<Row>, Child>
  | ({ transform: Transform[] } & MarkInput<ChartSpec<DerivedColumns<Row>>, Child>);

type ChartOptions = Omit<ChartSpec, 'data' | 'mark' | 'encoding'> & { type?: never; layer?: never };

/** A standalone chart with rows and the channels required by its mark. */
export type ChartInput<TData extends DataRow = DataRow> = ChartOptions & {
  data: ChartData<TData>;
} & ChartMark<TData, false>;

type LayerChart<Row extends DataRow, Fields extends DataRow> = ChartOptions & {
  data?: ChartData<Row>;
} & ChartMark<Fields, true>;

type LayerScope<Row extends DataRow, Fields extends string> = {
  mark?: never;
  type?: never;
  encoding?: InputEncoding<
    Encoding<Record<Fields, unknown>> & {
      order?: OrderEncoding;
      time?: EncodingChannel<Record<Fields, unknown>>;
    }
  >;
  layer: (LayerChart<Row, Record<Fields, unknown>> | NestedLayer<Row, Fields>)[];
};

type NestedLayer<Row extends DataRow, Fields extends string> = Omit<
  LayerSpec,
  'data' | 'encoding' | 'layer'
> & {
  data?: ChartData<Row>;
} & (LayerScope<Row, Fields> | ({ transform: Transform[] } & LayerScope<Row, Fields | Alias>));

/** A figure whose children can inherit rows, transforms and individual channels. */
export type LayerInput<TData extends DataRow = DataRow> = NestedLayer<TData, keyof TData & string>;

// Prevent open data records on typed families from widening a chart wrapper.
type TypedFamily<T> = T extends { type: 'race' }
  ? T & { layer?: never }
  : T & { mark?: never; layer?: never };

/** Authored charts and layers, plus each specialized family's existing spec. */
export type VizInput<TData extends DataRow = DataRow> =
  | ChartInput<TData>
  | LayerInput<TData>
  | TypedFamily<Extract<VizSpec, { type: string }>>;
