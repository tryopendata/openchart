import { layoutSize } from './layout-size';
/**
 * Host-side sizing for chart mounts: how big the container is, whether the
 * host constrains its height, and how an auto-height figure grows with its
 * chrome. The engine sizes the figure inside the box this module measures.
 */

import type {
  ChartInput,
  ChartLayout,
  CompileOptions,
  LayerInput,
} from '@opendata-ai/openchart-core';
import { isLayerSpec } from '@opendata-ai/openchart-core';
import { compileChart, compileLayer, legendGap } from '@opendata-ai/openchart-engine';

/**
 * Fallback height when the container doesn't constrain height. For
 * auto-height ChartInput mounts this is the fixed budget for the
 * visualization itself (padding + axes + plot); chrome, the top legend
 * block, and the metrics bar grow the figure on top of it.
 */
export const FALLBACK_HEIGHT = 400;

type MountSpec = ChartInput | LayerInput;

/** Measurement state for one mounted chart. */
export interface ChartSizer {
  /** Inputs used by the last pass of auto-height convergence. */
  readonly options: CompileOptions;
  /** Restore the measurements associated with the last accepted layout. */
  restore(): void;
  /** Container size to compile against. Latches auto-height on first real measure. */
  dimensions(candidate: MountSpec): { width: number; height: number };
  /** The width `dimensions` would return, without recording a host height no render will use. */
  peekWidth(candidate: MountSpec): number;
  /**
   * Compile at the container size, growing auto-height figures by their chrome.
   * `compileSpec` replaces `compileChart` for charts (the playback mount compiles
   * time specs through it); layers always use `compileLayer`.
   */
  compile(
    candidate: MountSpec,
    options: Omit<CompileOptions, 'width' | 'height'>,
    compileSpec?: ChartCompiler,
  ): ChartLayout;
  /** Record the rendered size for the self-induced-resize guard. */
  rendered(layout: ChartLayout): void;
  /**
   * Deliver the warnings and diagnostics of the pass that produced `layout`, once. Earlier
   * auto-height passes and layouts that are never shown report nothing.
   */
  report(layout: ChartLayout): void;
  /**
   * Whether a ResizeObserver fire should re-render. An echo of our own SVG
   * height at an unchanged width is ignored; any other height change on an
   * auto-height mount un-latches it so the next measure re-derives.
   */
  shouldResize(width: number, height: number): boolean;
}

/** Compiles one ChartInput at a size; `compileChart` by default. */
export type ChartCompiler = (spec: ChartInput, options: CompileOptions) => ChartLayout;

export interface ChartSizerOptions {
  /**
   * Height below the SVG that the mount fills itself (the 44px playback controls strip).
   * Explicit-height hosts compile at `height - reservedHeight`, and the own-height echo check
   * compares the host against `svgHeight + reservedHeight`. Defaults to 0. A function is
   * read on every measure, for mounts whose spec decides whether the strip exists.
   */
  reservedHeight?: number | ((candidate: MountSpec) => number);
}

/**
 * Create the sizer one chart mount measures and compiles through. It owns the auto-height
 * latch and the self-induced-resize guard, both of which count `reservedHeight` as part of
 * the mount's own output.
 */
export function createChartSizer(
  container: HTMLElement,
  sizerOptions: ChartSizerOptions = {},
): ChartSizer {
  const { reservedHeight = 0 } = sizerOptions;
  const reservedFor = (candidate: MountSpec) =>
    typeof reservedHeight === 'function' ? reservedHeight(candidate) : reservedHeight;
  // Auto-height sizing state. `isAutoHeight` latches whether the host
  // constrains the container's height:
  //   null  = unknown — every measurement so far was an all-zero rect
  //           (display:none / detached); keep re-checking each measure.
  //   true  = auto-height — the figure grows with chrome (ChartInput only).
  //   false = explicit height — fit inside the host's box (today's behavior).
  // The latch matters because the SVG's own style.height gives the container
  // a nonzero rect after the first render, so auto-height cannot be
  // re-derived per measure.
  let isAutoHeight: boolean | null = null;
  let lastRenderedWidth: number | null = null;
  let lastRenderedSvgHeight: number | null = null;
  // Whether that render was auto-height. A host back at its height is auto-height again.
  let lastRenderedAuto = false;
  let lastHostHeight = FALLBACK_HEIGHT;
  // Strip height reserved at the last measure; the mount's output is SVG plus this.
  let lastReserved = 0;
  let finalOptions: CompileOptions;
  let restore = () => {};
  const reports = new WeakMap<ChartLayout, () => void>();

  /** Whether `height` is the mount's own output (the last SVG plus its strip). */
  function isOwnHeight(height: number): boolean {
    return (
      lastRenderedSvgHeight !== null &&
      Math.abs(height - (lastRenderedSvgHeight + lastReserved)) < 0.5
    );
  }

  function dimensions(candidate: MountSpec): { width: number; height: number } {
    const rect = layoutSize(container);
    const isSparkline = 'display' in candidate && candidate.display === 'sparkline';
    if (isSparkline) {
      let width = rect.width;
      let height = rect.height;
      if (!height && container.parentElement) {
        const parentRect = layoutSize(container.parentElement);
        height = parentRect.height;
        if (!width) width = parentRect.width;
      }
      return {
        width: Math.max(width || 200, 30),
        height: Math.max(height || 40, 20),
      };
    }
    // Latch auto-height on the first NONZERO measurement: height 0 with a
    // real width means the host doesn't constrain height. An all-zero rect
    // (display:none / detached) stays "unknown" — keep re-checking until the
    // container produces a real measurement.
    if (isAutoHeight === null && (rect.width > 0 || rect.height > 0)) {
      isAutoHeight =
        (rect.height === 0 && rect.width > 0) || (lastRenderedAuto && isOwnHeight(rect.height));
    }
    // A min-height host can start with a nonzero box and then grow with its
    // SVG. Do not feed that output height back into chromeLayout: 'grow'.
    lastReserved = reservedFor(candidate);
    const ownHeight = isOwnHeight(rect.height);
    if (!ownHeight && rect.height > 0) lastHostHeight = rect.height;
    // Our SVG can exactly fill a box the host sized itself. Only re-read the
    // minimum when our output differs from that independent height.
    if (ownHeight && Math.abs(rect.height - lastHostHeight) >= 0.5) {
      const style = getComputedStyle(container);
      let minHeight = style.minHeight.endsWith('px') ? Number.parseFloat(style.minHeight) : 0;
      if (style.boxSizing === 'border-box') {
        for (const side of [
          style.paddingTop,
          style.paddingBottom,
          style.borderTopWidth,
          style.borderBottomWidth,
        ]) {
          minHeight -= Number.parseFloat(side) || 0;
        }
      }
      if (minHeight > 0) lastHostHeight = minHeight;
    }
    const hostHeight = ownHeight ? lastHostHeight : rect.height;

    return {
      width: Math.max(rect.width || 600, 100),
      // Latched-auto mounts always compile against the fixed budget: after
      // the first render the container's measured height is just our own
      // SVG, so reading it back would re-pin whatever we rendered last.
      // An explicit host holds the chart and the reserved strip, so the chart gets the rest.
      height:
        isAutoHeight === true
          ? FALLBACK_HEIGHT
          : Math.max(hostHeight ? hostHeight - lastReserved : FALLBACK_HEIGHT, 100),
    };
  }

  function peekWidth(candidate: MountSpec): number {
    const [auto, hostHeight, reserved] = [isAutoHeight, lastHostHeight, lastReserved];
    const { width } = dimensions(candidate);
    isAutoHeight = auto;
    lastHostHeight = hostHeight;
    lastReserved = reserved;
    return width;
  }

  function compileAt(
    width: number,
    height: number,
    candidate: MountSpec,
    options: Omit<CompileOptions, 'width' | 'height'>,
    compileSpec: ChartCompiler,
  ): ChartLayout {
    const pass = recordSinks(options);
    const compileOpts: CompileOptions = { width, height, ...options, ...pass.sinks };
    finalOptions = compileOpts;
    let layout: ChartLayout;
    try {
      layout = isLayerSpec(candidate)
        ? compileLayer(candidate, compileOpts)
        : compileSpec(candidate, compileOpts);
    } catch (error) {
      restore();
      throw error;
    }
    reports.set(layout, pass.replay);
    return layout;
  }

  function compile(
    candidate: MountSpec,
    options: Omit<CompileOptions, 'width' | 'height'>,
    compileSpec: ChartCompiler = compileChart,
  ): ChartLayout {
    const { width, height } = dimensions(candidate);

    // Auto-height growth applies to ChartInput mounts only. LayerInput and
    // sparkline mounts keep the fixed-fallback behavior.
    const growsWithChrome =
      isAutoHeight === true && !isLayerSpec(candidate) && candidate.display !== 'sparkline';
    if (!growsWithChrome) {
      return compileAt(width, height, candidate, options, compileSpec);
    }

    // Bounded convergence loop, max 3 compiles. Chrome height depends on
    // width (text wrap), not height — but the engine's chrome-strip guardrail
    // strips chrome when the residual plot is too small, which makes chrome
    // height-dependent at the budget boundary: growing the figure can
    // un-strip chrome, changing the overheads once more. (Height classes are
    // not the issue — they only strip below 200/350px, and growing from 400
    // moves away from those thresholds.) Pass 3 is accepted unconditionally.
    let layout = compileAt(width, height, candidate, options, compileSpec);
    const overheads = verticalOverheads(layout, width);
    if (overheads > 0) {
      layout = compileAt(width, height + overheads, candidate, options, compileSpec);
      const overheads2 = verticalOverheads(layout, width);
      if (overheads2 !== overheads) {
        layout = compileAt(width, height + overheads2, candidate, options, compileSpec);
      }
    }
    return layout;
  }

  function rendered(layout: ChartLayout): void {
    const auto = isAutoHeight;
    const hostHeight = lastHostHeight;
    const reserved = lastReserved;
    restore = () => {
      isAutoHeight = auto;
      lastHostHeight = hostHeight;
      lastReserved = reserved;
    };
    lastRenderedWidth = layout.dimensions.width;
    lastRenderedSvgHeight = layout.dimensions.height;
    lastRenderedAuto = auto === true;
  }

  function shouldResize(width: number, height: number): boolean {
    const widthChanged = lastRenderedWidth === null || Math.abs(width - lastRenderedWidth) >= 0.5;
    const selfInducedHeight = isOwnHeight(height);
    if (!widthChanged && selfInducedHeight) return false;
    // Self-induced-resize guard, scoped to latched-auto mounts: growing
    // the SVG grows the container, which re-fires the observer. A fire
    // whose height matches the SVG we just rendered (and whose width is
    // unchanged) is our own echo — re-rendering on it would loop; the
    // 16ms debounce alone doesn't break the cycle. Any other height delta
    // is host-driven: un-latch so the next measure re-derives (and
    // re-latches explicit if the container now reports a height that
    // isn't ours). Explicit-height (and not-yet-latched) mounts re-render
    // on every fire.
    if (isAutoHeight === true && !selfInducedHeight) isAutoHeight = null;
    return true;
  }

  function report(layout: ChartLayout): void {
    const replay = reports.get(layout);
    reports.delete(layout);
    replay?.();
  }

  return {
    dimensions,
    peekWidth,
    compile,
    rendered,
    report,
    shouldResize,
    get options() {
      return finalOptions;
    },
    restore: () => restore(),
  };
}

type Sinks = Pick<CompileOptions, 'onWarn' | 'onDiagnostic'>;

/**
 * Hold one compile pass's warnings until its layout is shown. A sink the caller did not
 * supply stays absent, so the engine's own fallback (structured, then string) is unchanged.
 */
function recordSinks(options: Sinks): { sinks: Sinks; replay: () => void } {
  const calls: Array<() => void> = [];
  const { onWarn, onDiagnostic } = options;
  const sinks: Sinks = {};
  if (typeof onWarn === 'function') sinks.onWarn = (message) => calls.push(() => onWarn(message));
  if (typeof onDiagnostic === 'function')
    sinks.onDiagnostic = (diagnostic) => calls.push(() => onDiagnostic(diagnostic));
  return {
    sinks,
    replay: () => {
      for (const call of calls) call();
    },
  };
}

/**
 * Vertical overheads that grow an auto-height figure beyond the
 * FALLBACK_HEIGHT budget: top+bottom chrome (bottom chrome already includes
 * a bottom legend's reservation), the top legend block (height + gap), and
 * the KPI metrics bar. topPad and the axis gap are plot clearance, not
 * chrome — they stay inside the budget.
 *
 * A facet grid too tall for the budget needs nothing here: the engine grows
 * the grid to its panel minimum itself (compileFaceted) and returns the
 * figure at that height, so estimating rows again would count them twice.
 */
function verticalOverheads(layout: ChartLayout, width: number): number {
  // Sum EVERY top legend, not just the primary. A chart can carry a color
  // legend and a size legend; counting one and growing the container by its
  // height alone leaves the other squeezing the plot.
  let topLegendBlock = 0;
  for (const legend of layout.legends ?? [layout.legend]) {
    if (legend.position !== 'top') continue;
    const hasContent =
      legend.type === 'continuous' || legend.type === 'size'
        ? legend.bounds.height > 0
        : 'entries' in legend && legend.entries.length > 0;
    if (hasContent) topLegendBlock += legend.bounds.height + legendGap(width);
  }

  return Math.max(
    0,
    layout.chrome.topHeight +
      layout.chrome.bottomHeight +
      topLegendBlock +
      (layout.metrics?.height ?? 0) +
      (layout.chrome.grownHeight !== undefined ? (layout.chrome.noteBandHeight ?? 0) : 0) -
      (layout.chrome.grownHeight ?? 0),
  );
}
