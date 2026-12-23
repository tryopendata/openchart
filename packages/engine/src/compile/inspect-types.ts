/** The public result of `inspectSpec`: a serializable tree that points back into the document. */
import type {
  Breakpoint,
  ChartSpecOverride,
  Encoding,
  MarkDef,
  Transform,
} from '@opendata-ai/openchart-core';
import type { ValidationError } from '../compiler/types';

/**
 * The size to inspect at. `width` is the container width in pixels. An authored `width` in the
 * document decides the breakpoint over either option, as it does when the chart is drawn.
 */
export type InspectOptions =
  | { readonly width?: number; readonly breakpoint?: undefined }
  | { readonly breakpoint?: Breakpoint; readonly width?: undefined };

/** Where one property came from. */
export interface InspectedOrigin {
  /**
   * JSON Pointer into the authored document. A derived property points at the authored value it
   * was worked out from: the `aggregate` behind a generated field name, or the field behind an
   * inferred type.
   */
  readonly pointer: string;
  /** Set when the compiler worked the value out, so it isn't written at `pointer`. */
  readonly derived?: true;
  /**
   * Every authored value behind a derived one, when there are several. The operation comes first and
   * is also the `pointer`, then the field it reads, such as an `aggregate` and its `field`.
   */
  readonly inputs?: readonly string[];
}

/** A resolved definition with the origin of each of its properties. */
export interface InspectedDefinition<T> {
  /** The definition the compiler uses, with shorthand expanded and types filled in. */
  readonly definition: Readonly<T>;
  /**
   * Origins keyed by JSON Pointer within `definition`, such as `/field` or `/scale/domain`.
   * Properties of `axis`, `scale` and `legend` have an entry each. A tooltip list prefixes the
   * entry's index, such as `/0/field`.
   */
  readonly origins: Readonly<Record<string, InspectedOrigin | undefined>>;
}

/** The effective channels of a leaf, keyed by channel name. */
export type InspectedChannels = {
  readonly [Channel in keyof Encoding]?: InspectedDefinition<NonNullable<Encoding[Channel]>>;
};

/** One column named by a channel's `field`. */
export interface InspectedField extends InspectedOrigin {
  /** The column name. */
  readonly field: string;
}

/** One transform, in the order it runs. */
export interface InspectedTransform extends InspectedOrigin {
  readonly definition: Transform;
}

/** One authored breakpoint patch, before it is merged. */
export interface InspectedOverride {
  readonly breakpoint: Breakpoint;
  /** JSON Pointer of the patch object. */
  readonly pointer: string;
  /** A copy of the authored patch. */
  readonly patch: ChartSpecOverride;
  /** JSON Pointers of the properties the patch sets. */
  readonly pointers: readonly string[];
}

/** One chart: the document itself, or a leaf of a layer. */
export interface InspectedChart {
  readonly kind: 'chart';
  /** JSON Pointer of the chart. The root is `''`. */
  readonly pointer: string;
  /** The array of source rows this chart reads. The rows themselves are not copied. */
  readonly data: { readonly pointer: string; readonly count: number };
  readonly mark: InspectedDefinition<MarkDef> & {
    /** The mark type as written. `definition.type` is the type drawn, `bar` for a `histogram`. */
    readonly authored: string;
  };
  readonly channels: InspectedChannels;
  /**
   * Each column a channel reads through its `field` or its `condition`, once. A source column points at the rows. A `derived` one
   * points at the transform, or at the channel shorthand, that creates it.
   */
  readonly fields: readonly InspectedField[];
  /** Inherited transforms from the root down, the chart's own, then generated ones. */
  readonly transforms: readonly InspectedTransform[];
  /** The breakpoint the channels were resolved for. Absent when no size was requested. */
  readonly breakpoint?: Breakpoint;
  /** Every authored breakpoint patch, in order. Present when no size was requested. */
  readonly overrides?: readonly InspectedOverride[];
}

/** A layer and its children, in authored order. */
export interface InspectedLayer {
  readonly kind: 'layer';
  /** JSON Pointer of the layer. The root is `''`. */
  readonly pointer: string;
  readonly children: readonly InspectedNode[];
}

/** A node of the inspected tree. */
export type InspectedNode = InspectedLayer | InspectedChart;

/** The inspected tree, or the errors that prevent one. */
export type InspectResult =
  | { readonly valid: true; readonly errors: readonly []; readonly root: InspectedNode }
  | { readonly valid: false; readonly errors: readonly ValidationError[]; readonly root: null };
