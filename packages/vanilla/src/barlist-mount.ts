import { layoutSize } from './layout-size';
import { createRenderContext, pageIdScope } from './render-context';
/**
 * BarList mount API: the main entry point for vanilla JS barlist usage.
 *
 * createBarList() takes a container, BarListSpec, and options, compiles the
 * barlist, renders it as SVG, sets up responsive resizing, tooltip interaction,
 * and returns a BarListInstance with update/resize/export/destroy.
 */

import type {
  BarListLayout,
  BarListSpec,
  CompileOptions,
  DarkMode,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import { compileBarList } from '@opendata-ai/openchart-engine';
import { cancelAnimations } from './animation';
import { renderBarListSVG } from './barlist-renderer';
import { createEntranceLifecycle } from './entrance-lifecycle';
import type { LossyExportOptions, SVGExportOptions } from './export';
import type { GIFExportOptions } from './export-gif';
import { createFlowAppearance, type FlowCompilation } from './flow-appearance';
import {
  captureMarkFocus,
  type NavigableMark,
  restoreMarkFocus,
  wireMarkNavigation,
} from './interactions/mark-navigation';
import { createFontWatch, layoutFontFamilies } from './measure-text';
import {
  currentOffset,
  type ElementTween,
  type ElementTweenHandle,
  makeGhost,
  numAttr,
  runElementTweens,
} from './motion/element-tween';
import { observeResize } from './resize-observer';
import { assertExportRequest, exportSettled } from './settled-export';
import { assertStaticPaintResolved } from './static-paint';
import {
  type AppearanceOptions,
  type AppearanceUpdate,
  appearanceOptions,
} from './theme/appearance';
import { createTooltipManager, type TooltipManager } from './tooltip';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface BarListMountOptions {
  /** Skip an entrance that already played on the instance being replaced. */
  suppressEntrance?: boolean;
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  /** Observe container resizing. Defaults to true. */
  autoResize?: boolean;
  watermark?: boolean;
  tooltip?: boolean;
  onRowClick?: (row: { label: string; value: number; data: Record<string, unknown> }) => void;
  onRowHover?: (
    row: { label: string; value: number; data: Record<string, unknown> } | null,
  ) => void;
  /** Structured theme and compile warnings, delivered once a render is accepted. */
  onDiagnostic?: CompileOptions['onDiagnostic'];
  /** Warning messages, used when `onDiagnostic` is absent. */
  onWarn?: CompileOptions['onWarn'];
}

export interface BarListInstance {
  /**
   * Re-compile and re-render with a new spec. A present `appearance` replaces the explicit
   * theme and mode together (`{}` clears both); an omitted one keeps them.
   *
   * @throws The spec validation error; the previous view, appearance and export stay.
   */
  update(spec: BarListSpec, options?: AppearanceUpdate): void;
  /** Replace the explicit theme and mode, keeping focus and a waiting entrance. */
  setTheme(options: AppearanceOptions): void;
  /** Re-read the publisher CSS now, for changes the host subscription cannot see. */
  refreshTheme(): void;
  /** Whether a replacement can skip the entrance. */
  hasEntered(): boolean;
  resize(): void;
  export(
    format: 'svg' | 'svg-with-fonts' | 'png' | 'jpg' | 'webp' | 'gif',
    options?: LossyExportOptions | SVGExportOptions | GIFExportOptions,
  ): string | Promise<Blob> | Promise<string>;
  destroy(): void;
  readonly layout: BarListLayout;
}

// ---------------------------------------------------------------------------
// Update tween
// ---------------------------------------------------------------------------

/** A rendered row as it is drawn right now (mid-tween values included). */
interface RowSnapshot {
  el: Element;
  /** Drawn bar top: its `y` plus any in-flight reorder offset. */
  y: number;
  width: number | undefined;
  fill: string | null;
}

function captureRows(svg: SVGSVGElement | null): Map<string, RowSnapshot> {
  const rows = new Map<string, RowSnapshot>();
  if (!svg) return rows;
  for (const row of svg.querySelectorAll('.oc-barlist-row[data-key]')) {
    const bar = row.querySelector('.oc-barlist-bar');
    if (!bar) continue;
    rows.set(row.getAttribute('data-key')!, {
      el: row,
      y: (numAttr(bar, 'y') ?? 0) + currentOffset(row).y,
      width: numAttr(bar, 'width'),
      fill: bar.getAttribute('fill'),
    });
  }
  return rows;
}

/**
 * Rows that stay slide to their new slot while the bar resizes and recolours
 * (the value text swaps at the start); new rows fade in; removed rows leave a
 * fading ghost.
 */
function buildRowTweens(prev: Map<string, RowSnapshot>, svg: SVGSVGElement): ElementTween[] {
  const tweens: ElementTween[] = [];
  const kept = new Set<string>();
  for (const row of svg.querySelectorAll('.oc-barlist-row[data-key]')) {
    const key = row.getAttribute('data-key')!;
    const before = prev.get(key);
    if (!before) {
      tweens.push({ kind: 'enter', el: row });
      continue;
    }
    kept.add(key);
    const bar = row.querySelector('.oc-barlist-bar');
    if (!bar) continue;
    const dy = before.y - (numAttr(bar, 'y') ?? 0);
    if (dy !== 0) tweens.push({ kind: 'offset', el: row, dx: 0, dy });
    const width = numAttr(bar, 'width');
    if (before.width !== undefined && width !== undefined && before.width !== width) {
      tweens.push({ kind: 'number', el: bar, attr: 'width', from: before.width, to: width });
    }
    const fill = bar.getAttribute('fill');
    if (before.fill && fill && before.fill !== fill) {
      tweens.push({ kind: 'color', el: bar, attr: 'fill', from: before.fill, to: fill });
    }
  }
  const ghostParent = svg.querySelector('.oc-barlist-rows');
  if (ghostParent) {
    for (const [key, before] of prev) {
      if (!kept.has(key)) tweens.push({ kind: 'exit', ghost: makeGhost(before.el, ghostParent) });
    }
  }
  return tweens;
}

// ---------------------------------------------------------------------------
// Main API
// ---------------------------------------------------------------------------

export function createBarList(
  container: HTMLElement,
  spec: BarListSpec,
  options?: BarListMountOptions,
): BarListInstance {
  let currentLayout: BarListLayout;
  let destroyed = false;

  let svgElement: SVGSVGElement | null = null;
  let tooltipManager: TooltipManager | null = null;
  let cleanupTooltipEvents: (() => void) | null = null;
  let disconnectResize: (() => void) | null = null;
  // Owed until a render has rows (entrance.claim): a bar list mounted before
  // its data arrives enters on the first update that brings some.
  // Waiting (held until seen): every re-render re-arms it on the new SVG.
  // Playing: resizes defer and replay after it settles; updates snap.
  const entrance = createEntranceLifecycle({
    suppressEntrance: options?.suppressEntrance,
    onDeferredResize: () => resize(),
  });
  // In-flight data-update tween; every render() and destroy() snaps it.
  let updateTween: ElementTweenHandle | null = null;

  // Set when webfonts have loaded and a recompile is owed. The next render()
  // that recompiles flips data-oc-fonts-state to 'ready' and clears this, so
  // the attribute stays honest when resize() defers to pendingResize during
  // the entrance animation.
  let fontsReloadPending = false;

  // Apply the root class up front so the first sample reads the cascade the
  // bar list paints in.
  container.classList.add('oc-barlist-root');

  const look = createFlowAppearance(
    container,
    spec,
    appearanceOptions(options),
    options ?? {},
    () => entrance.admitResize(),
    (candidate) => render(compile(candidate)),
  );
  let renderGen = 0;

  function getContainerDimensions(): { width: number; height: number } {
    const rect = layoutSize(container);
    return {
      width: Math.max(rect.width || 600, 100),
      height: Math.max(rect.height || 400, 100),
    };
  }

  /** Compile a candidate at the current size; nothing commits until it is drawn. */
  function compile(
    candidate = look.prepare(look.accepted.source),
    authoredUpdate = false,
  ): FlowCompilation<BarListSpec, BarListLayout> {
    const viewport = getContainerDimensions();
    return look.compile(
      candidate,
      viewport,
      (concrete, appearance) =>
        fitToRows(
          compileBarList(concrete, { ...viewport, ...appearance, watermark: options?.watermark }),
        ),
      authoredUpdate,
    );
  }

  /** Auto-size height to content so few-row lists don't leave empty space. */
  function fitToRows(layout: BarListLayout): BarListLayout {
    if (layout.rows.length > 0) {
      const lastRow = layout.rows[layout.rows.length - 1];
      const contentBottom =
        lastRow.y + lastRow.height + layout.chrome.bottomHeight + layout.theme.spacing.padding;
      if (contentBottom < layout.height) {
        layout.height = contentBottom;
        layout.area.height =
          contentBottom - layout.area.y - layout.chrome.bottomHeight - layout.theme.spacing.padding;
      }
    }

    return layout;
  }

  function wireTooltipAndInteraction(svg: SVGSVGElement, layout: BarListLayout): () => void {
    const cleanups: Array<() => void> = [];
    const navigation: NavigableMark[] = [];
    let activeLeave: (() => void) | null = null;

    const rowElements = svg.querySelectorAll('.oc-barlist-row');
    for (const el of rowElements) {
      const indexStr = el.getAttribute('data-row-index');
      if (indexStr === null) continue;

      const content = layout.tooltipDescriptors.get(indexStr);
      const row = layout.rows[Number(indexStr)];

      const handleMouseEnter = (e: Event) => {
        activeLeave?.();
        activeLeave = handleMouseLeave;
        const mouseEvent = e as MouseEvent;
        if (content && tooltipManager && options?.tooltip !== false) {
          const containerRect = container.getBoundingClientRect();
          const x = mouseEvent.clientX - containerRect.left;
          const y = mouseEvent.clientY - containerRect.top;
          tooltipManager.show(content, x, y);
        }
        if (row) {
          options?.onRowHover?.({
            label: row.label.text,
            value: row.value,
            data: row.data,
          });
        }
      };

      const handleMouseMove = (e: Event) => {
        if (content && tooltipManager && options?.tooltip !== false) {
          const mouseEvent = e as MouseEvent;
          const containerRect = container.getBoundingClientRect();
          const x = mouseEvent.clientX - containerRect.left;
          const y = mouseEvent.clientY - containerRect.top;
          tooltipManager.show(content, x, y);
        }
      };

      const handleMouseLeave = () => {
        if (activeLeave !== handleMouseLeave) return;
        activeLeave = null;
        tooltipManager?.hide();
        options?.onRowHover?.(null);
      };

      const handleClick = () => {
        if (row) {
          options?.onRowClick?.({
            label: row.label.text,
            value: row.value,
            data: row.data,
          });
        }
      };

      if (el.matches('[role="listitem"]')) {
        navigation.push({
          element: el,
          key: row?.label.text ?? indexStr,
          enter: handleMouseEnter,
          leave: handleMouseLeave,
          activate: handleClick,
        });
      }
      el.addEventListener('mouseenter', handleMouseEnter);
      el.addEventListener('mousemove', handleMouseMove);
      el.addEventListener('mouseleave', handleMouseLeave);
      el.addEventListener('click', handleClick);

      cleanups.push(() => {
        el.removeEventListener('mouseenter', handleMouseEnter);
        el.removeEventListener('mousemove', handleMouseMove);
        el.removeEventListener('mouseleave', handleMouseLeave);
        el.removeEventListener('click', handleClick);
      });
    }

    cleanups.push(wireMarkNavigation(navigation));
    return () => {
      activeLeave?.();
      for (const cleanup of cleanups) cleanup();
    };
  }

  const watchFonts = createFontWatch(
    container,
    () => !destroyed,
    () => {
      fontsReloadPending = true;
      resize();
    },
  );

  function render(next: FlowCompilation<BarListSpec, BarListLayout>): void {
    if (destroyed) return;
    currentLayout = next.layout;
    const focusedMark = captureMarkFocus(svgElement);
    tooltipManager?.hide();
    updateTween?.cancel();
    updateTween = null;
    entrance.reset();
    const animate = entrance.claim(currentLayout.rows.length > 0, !!currentLayout.animation?.enter);

    if (svgElement) {
      if (cleanupTooltipEvents) {
        cleanupTooltipEvents();
        cleanupTooltipEvents = null;
      }
      svgElement.remove();
    }

    const newSvg = renderBarListSVG(currentLayout, {
      context: createRenderContext({ ids: pageIdScope, navigable: true }),
      animate,
    });
    container.appendChild(newSvg);
    svgElement = newSvg;
    container.classList.toggle('oc-dark', next.appearance.darkMode);

    cleanupTooltipEvents = wireTooltipAndInteraction(newSvg, currentLayout);

    if (options?.tooltip !== false) {
      if (!tooltipManager) {
        tooltipManager = createTooltipManager(container);
      }
    }

    // The entrance holds paused until the chart scrolls into view; cleanup
    // starts when it plays. Under reduced motion nothing plays, so no
    // entrance window opens.
    if (animate && currentLayout.animation?.enter) {
      entrance.arm({ container, root: newSvg, trigger: currentLayout.animation.enter.trigger });
    }

    renderGen += 1;
    container.dataset.ocRenderGen = String(renderGen);

    // This render recompiled with the loaded webfonts; publish 'ready' now
    // rather than right after the fonts-ready resize() (which may have deferred
    // to pendingResize during the entrance animation).
    if (fontsReloadPending) {
      fontsReloadPending = false;
      container.dataset.ocFontsState = 'ready';
    }
    if (svgElement) restoreMarkFocus(svgElement, focusedMark);
    next.commit();
    watchFonts(layoutFontFamilies(next.appearance.family, currentLayout.chrome));
  }

  function update(newSpec: BarListSpec, updateOptions?: AppearanceUpdate): void {
    if (destroyed) return;
    // Compile before adopting an edit: a rejected spec must leave the last
    // valid view, its appearance, interactions, and future resize/export calls intact.
    const next = compile(
      look.prepare(newSpec, appearanceOptions(updateOptions?.appearance, look.accepted.options)),
      true,
    );
    const nextLayout = next.layout;

    // Read the rows as drawn before render() snaps any in-flight tween, so an
    // interrupting update continues from what is on screen.
    const update = nextLayout.animation?.update;
    const prevRows =
      update && !entrance.playing && !entrance.waiting ? captureRows(svgElement) : null;

    // An update while the entrance waits to be seen re-arms it on the new
    // data; one while it plays snaps.
    render(next);

    // No tween when this render armed the entrance (the list's first rows).
    if (update && prevRows?.size && svgElement && !entrance.waiting && !entrance.playing) {
      updateTween = runElementTweens(buildRowTweens(prevRows, svgElement), {
        update,
        exit: nextLayout.animation?.exit,
        maxMarks: update.maxMarks,
      });
    }
  }

  function resize(): void {
    if (destroyed) return;
    if (!entrance.admitResize()) return;
    render(compile());
  }

  /** Redraw with new appearance inputs; a played entrance stays played and nothing tweens. */
  function restyle(next: AppearanceOptions): void {
    if (destroyed) return;
    render(compile(look.prepare(look.accepted.source, next)));
  }

  function exportChart(
    format: 'svg' | 'svg-with-fonts' | 'png' | 'jpg' | 'webp' | 'gif',
    options_?: LossyExportOptions | SVGExportOptions | GIFExportOptions,
  ): string | Promise<Blob> | Promise<string> {
    assertExportRequest(format, svgElement);
    assertStaticPaintResolved(look.accepted.unresolved);
    // Export settled geometry, independent of transient hover and animation.
    // Only the GIF keeps the entrance stamps its frame sampler reads; it drops
    // `oc-animate` so nothing plays on the detached copy.
    const animate = format === 'gif';
    const terminalSvg = renderBarListSVG(currentLayout, {
      context: createRenderContext({ ids: pageIdScope }),
      animate,
    });
    if (animate) cancelAnimations(terminalSvg);
    return exportSettled(format, svgElement, terminalSvg, currentLayout, options_);
  }

  function destroy(): void {
    if (destroyed) return;
    destroyed = true;
    look.dispose();

    entrance.destroy();
    updateTween?.cancel();
    updateTween = null;

    if (cleanupTooltipEvents) {
      cleanupTooltipEvents();
      cleanupTooltipEvents = null;
    }

    if (svgElement) {
      svgElement.remove();
      svgElement = null;
    }

    if (tooltipManager) {
      tooltipManager.destroy();
      tooltipManager = null;
    }

    if (disconnectResize) {
      disconnectResize();
      disconnectResize = null;
    }

    container.classList.remove('oc-barlist-root', 'oc-dark');
  }

  // Initialize
  render(compile(look.accepted));

  if (options?.autoResize !== false) {
    disconnectResize = observeResize(container, () => resize());
  }

  return {
    update,
    setTheme: (next) => restyle(appearanceOptions(next, look.accepted.options)),
    hasEntered: () => entrance.entered,
    refreshTheme: look.refresh,
    resize,
    export: exportChart,
    destroy,
    get layout(): BarListLayout {
      return currentLayout;
    },
  };
}
