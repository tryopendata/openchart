/**
 * Chart interaction event types.
 *
 * These types define the callback signatures for user interactions with
 * chart elements: clicking marks, hovering, legend toggles, and annotation clicks.
 *
 * Event handlers are optional and passed through MountOptions (vanilla) or
 * ChartProps (React). The vanilla adapter wires DOM event listeners to
 * mark elements and constructs these typed events from the raw browser events.
 */

import type { Annotation, DataRow } from './spec';

/** A source-addressed durable edit. Paths use escaped RFC 6901 JSON Pointers. */
export interface EditOp {
  op: 'set' | 'remove' | 'add';
  path: string;
  value?: unknown;
  /** Preconditions on the nearest authored annotation ancestor. `text` matches a refline/range `label`. */
  expect?: { id?: string; type?: string; text?: string };
}

/** All operations succeed together. Revision is optional host bookkeeping. */
export interface EditTransaction {
  revision?: string | number;
  ops: EditOp[];
}

// ---------------------------------------------------------------------------
// Chrome key identifiers
// ---------------------------------------------------------------------------

/** Identifies a specific chrome text element (title, subtitle, source, byline, footer). */
export type ChromeKey = 'title' | 'subtitle' | 'source' | 'byline' | 'footer';

// ---------------------------------------------------------------------------
// Element references (identity for selection/edit callbacks)
// ---------------------------------------------------------------------------

/**
 * Reference to an editable chart element.
 * Carries enough info to find the element in both the spec and the DOM.
 * The `annotation` variant uses two-tier identity: `id` (when the consumer provides one)
 * and `index` (always available, position in the spec's annotations array).
 */
export type ElementRef =
  | {
      type: 'annotation';
      index: number;
      id?: string;
      /** Root-relative RFC 6901 JSON Pointer to the authored object this ref identifies (e.g. `/layer/0/annotations/2`, `/chrome/title`). Always set on refs the chart emits or returns; legend refs point at `/legend`. Edited properties are addressed by `EditOp.path`. */
      path?: string;
      /** Rendered facet instance; source identity remains index/id/path. */
      facetInstance?: string;
    }
  | {
      type: 'chrome';
      key: ChromeKey;
      /** Root-relative RFC 6901 JSON Pointer to the authored object this ref identifies (e.g. `/layer/0/annotations/2`, `/chrome/title`). Always set on refs the chart emits or returns; legend refs point at `/legend`. Edited properties are addressed by `EditOp.path`. */
      path?: string;
    }
  | {
      type: 'legend';
      /** Root-relative RFC 6901 JSON Pointer to the authored object this ref identifies (e.g. `/layer/0/annotations/2`, `/chrome/title`). Always set on refs the chart emits or returns; legend refs point at `/legend`. Edited properties are addressed by `EditOp.path`. */
      path?: string;
    }
  | {
      type: 'legend-entry';
      series: string;
      index: number;
      /** Root-relative RFC 6901 JSON Pointer to the authored object this ref identifies (e.g. `/layer/0/annotations/2`, `/chrome/title`). Always set on refs the chart emits or returns; legend refs point at `/legend`. Edited properties are addressed by `EditOp.path`. */
      path?: string;
    }
  | {
      /** A table column, as a table in `select` mode emits it. */
      type: 'column';
      /** The column's data key. */
      key: string;
      /** Position in the spec's `columns` array; tells two columns with one key apart. */
      index: number;
      /** `/columns/<index>` */
      path?: string;
    }
  | {
      type: 'axis';
      axis: 'x' | 'y' | 'y2' | 'x2';
      /** `/encoding/x/axis` or `/encoding/y/axis`; absent for y2 and x2 */
      path?: string;
    }
  | {
      type: 'series';
      /** The series key; null on a chart with one unnamed series. */
      series: string | null;
      /** `/encoding/color` when color is encoded, else `/mark` */
      path?: string;
    }
  | {
      /** One data mark: a bar, a stacked segment, a point, a slice or a cell. */
      type: 'mark';
      /** The mark's key, the same one `MarkFocusEvent.key` reports. */
      key: string;
      /** The series the mark belongs to, when it has one. Not part of its identity. */
      series?: string;
      /** The facet panel, where several panels can hold a mark with this key. */
      facetInstance?: string;
      /** `/encoding/color` when color is encoded, else `/mark` */
      path?: string;
    };

/** Helper constructors for ergonomic ElementRef creation. */
export const elementRef = {
  annotation: (
    index: number,
    id?: string,
    path?: string,
  ): Extract<ElementRef, { type: 'annotation' }> => ({
    type: 'annotation',
    index,
    ...(id !== undefined ? { id } : {}),
    ...(path !== undefined ? { path } : {}),
  }),
  chrome: (key: ChromeKey, path?: string): ElementRef => ({
    type: 'chrome',
    key,
    ...(path !== undefined ? { path } : {}),
  }),
  legend: (path?: string): ElementRef => ({
    type: 'legend',
    ...(path !== undefined ? { path } : {}),
  }),
  legendEntry: (series: string, index: number, path?: string): ElementRef => ({
    type: 'legend-entry',
    series,
    index,
    ...(path !== undefined ? { path } : {}),
  }),
  column: (key: string, index: number, path?: string): ElementRef => ({
    type: 'column',
    key,
    index,
    ...(path !== undefined ? { path } : {}),
  }),
  axis: (axis: 'x' | 'y' | 'y2' | 'x2', path?: string): ElementRef => ({
    type: 'axis',
    axis,
    ...(path !== undefined ? { path } : {}),
  }),
  series: (series: string | null, path?: string): ElementRef => ({
    type: 'series',
    series,
    ...(path !== undefined ? { path } : {}),
  }),
  /** `facetInstance` picks the panel in a faceted chart. Without it, the first panel's match. */
  mark: (key: string, facetInstance?: string): Extract<ElementRef, { type: 'mark' }> => ({
    type: 'mark',
    key,
    ...(facetInstance !== undefined ? { facetInstance } : {}),
  }),
} as const;

/** An annotation tool the host arms in edit mode. `axis` fixes a range's or line's direction. */
export interface AnnotationPlacementTool {
  type: 'text' | 'range' | 'refline';
  /** range: absent means the drag direction decides. refline: absent means 'y' when the y scale
   * is continuous, else 'x'. Ignored for text. */
  axis?: 'x' | 'y';
}

// ---------------------------------------------------------------------------
// Mark events
// ---------------------------------------------------------------------------

/** Resolve native instances only when the consumer has browser declarations. */
type BrowserInstance<Name extends string> =
  typeof globalThis extends Record<Name, { prototype: infer Instance }> ? Instance : unknown;

/**
 * Event fired when a user interacts with a data mark (bar, point, line segment, etc.).
 *
 * Contains the underlying data row, the series it belongs to (if multi-series),
 * the position within the chart container, and the raw browser MouseEvent.
 */
export interface MarkEvent {
  /** The data row associated with the mark that was interacted with. */
  datum: DataRow;
  /** Series identifier, if the chart has multiple series (e.g. multi-line). */
  series?: string;
  /** Position of the interaction relative to the chart container. */
  position: { x: number; y: number };
  /** The raw browser MouseEvent. */
  event: BrowserInstance<'MouseEvent'>;
}

// ---------------------------------------------------------------------------
// Chart event handler interface
// ---------------------------------------------------------------------------

/** A data mark reached through keyboard navigation. */
export interface MarkFocusEvent {
  datum: DataRow;
  series?: string;
  key: string;
  description?: string;
  element: BrowserInstance<'SVGElement'>;
  event: BrowserInstance<'FocusEvent'> | BrowserInstance<'KeyboardEvent'>;
}

/**
 * Event handler callbacks for chart interactions.
 *
 * All handlers are optional. Pass these through MountOptions (vanilla adapter)
 * or ChartProps (React component) to receive interaction callbacks.
 */
export interface ChartEventHandlers {
  /** The engine disarmed or changed the placement tool (Escape, a finished placement, or leaving
   * edit mode). Not called for the host's own setPlacementTool calls. */
  onPlacementToolChange?: (tool: AnnotationPlacementTool | null) => void;
  /** Called when a data mark is clicked. */
  onMarkClick?: (event: MarkEvent) => void;
  /** Called when the mouse enters a data mark. */
  onMarkHover?: (event: MarkEvent) => void;
  /** Called when keyboard focus reaches a different data mark. */
  onMarkFocus?: (event: MarkFocusEvent) => void;
  /** Called when the mouse leaves a data mark. */
  onMarkLeave?: () => void;
  /** Called when a legend entry is toggled (clicked to show/hide a series). */
  onLegendToggle?: (series: string, visible: boolean) => void;
  /**
   * Called when the series search (`seriesSearch`) changes the highlight set.
   * Receives the full set of highlighted values after the change, including
   * the authored `encoding.color.highlight` baseline.
   */
  onHighlightChange?: (values: string[]) => void;
  /** Called when an annotation element is clicked. */
  onAnnotationClick?: (
    annotation: Annotation,
    event: BrowserInstance<'MouseEvent'>,
    element: ElementRef,
  ) => void;
  /** Unified edit callback. Fires for any spec-modifying edit (repositioning, deletion, text editing). */
  onEdit?: (transaction: EditTransaction) => void;
  /** Optional source revision, stamped on emitted transactions. */
  revision?: string | number;
  /** Fired when an element is selected via click or programmatic select(). */
  onSelect?: (element: ElementRef) => void;
  /** Fired when the current element is deselected (click empty, Escape, or new selection replaces old). */
  onDeselect?: (element: ElementRef) => void;
  /**
   * Fired when a "you draw it" (`youDrawIt`) drawing is revealed (button click
   * or programmatic reveal), with the reader's guess in data coordinates,
   * ordered by x. For newsrooms aggregating reader guesses.
   */
  onReveal?: (guess: Array<{ x: string | number; y: number }>) => void;
}
