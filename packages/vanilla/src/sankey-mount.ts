/**
 * Sankey mount API: the main entry point for vanilla JS sankey usage.
 *
 * createSankey() takes a container, SankeySpec, and options, compiles the
 * sankey, renders it as SVG, sets up responsive resizing, tooltip interaction,
 * hover highlighting, and returns a SankeyInstance with update/resize/export/destroy.
 */

import type {
  CompileOptions,
  DarkMode,
  SankeyLayout,
  SankeyLinkMark,
  SankeySpec,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import { compileSankey } from '@opendata-ai/openchart-engine';
import { cancelAnimations } from './animation';
import { createEntranceLifecycle } from './entrance-lifecycle';
import {
  exportJPG,
  exportPNG,
  exportSVG,
  exportSVGWithFonts,
  type JPGExportOptions,
  type SVGExportOptions,
} from './export';
import type { GIFExportOptions } from './export-gif';
import { exportEntranceGIF } from './export-gif-lazy';
import {
  captureMarkFocus,
  type NavigableMark,
  restoreMarkFocus,
  wireMarkNavigation,
} from './interactions/mark-navigation';
import {
  createMeasureText,
  resolveFontFamily,
  scheduleFontReload,
  themeFontFamilies,
} from './measure-text';
import {
  currentOffset,
  type ElementTween,
  type ElementTweenHandle,
  makeGhost,
  numAttr,
  runElementTweens,
} from './motion/element-tween';
import { observeResize } from './resize-observer';
import { resolveDarkMode } from './resolve-dark-mode';
import { renderSankeySVG } from './sankey-renderer';
import { prepareSettledExportTheme } from './theme-style-block';
import { createTooltipManager, type TooltipManager } from './tooltip';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SankeyMountOptions {
  /** Theme overrides. */
  theme?: ThemeConfig;
  /** Dark mode setting: "auto" (system pref), "force", or "off". */
  darkMode?: DarkMode;
  /** Observe container resizing. Defaults to true. */
  autoResize?: boolean;
  /** Show the OpenChart watermark. Defaults to true. */
  watermark?: boolean;
  /** Show tooltips on hover. Defaults to true. */
  tooltip?: boolean;
  /** Callback when a node is clicked. */
  onNodeClick?: (node: Record<string, unknown>) => void;
  /** Callback when a link is clicked. */
  onLinkClick?: (link: Record<string, unknown>) => void;
  /** Callback when a node is hovered (null on mouse leave). */
  onNodeHover?: (node: Record<string, unknown> | null) => void;
  /** Callback when a link is hovered (null on mouse leave). */
  onLinkHover?: (link: Record<string, unknown> | null) => void;
}

export interface SankeyInstance {
  /** Re-compile and re-render with a new spec. */
  update(spec: SankeySpec): void;
  /** Re-compile at current container dimensions. */
  resize(): void;
  /** Export the sankey diagram. */
  export(
    format: 'svg' | 'svg-with-fonts' | 'png' | 'jpg' | 'gif',
    options?: JPGExportOptions | SVGExportOptions | GIFExportOptions,
  ): string | Promise<Blob> | Promise<string>;
  /** Remove all DOM elements and disconnect observers. */
  destroy(): void;
  /** The current compiled layout. */
  readonly layout: SankeyLayout;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Opacity for links on the hovered node's path. */
const HIGHLIGHT_OPACITY = 0.7;
/** Opacity for links off the path. Low enough to read as context, not flow. */
const DIM_OPACITY = 0.12;
/** Opacity for nodes and labels off the path. */
const NODE_DIM_OPACITY = 0.3;

/**
 * Seeds for a trace: which nodes to walk upstream from, which to walk
 * downstream from, plus any link keys that are on the path by construction.
 *
 * A node hover seeds both directions from that node. A link hover seeds
 * upstream from the source and downstream from the target, so the highlight
 * is the one path running through the hovered link rather than every sibling
 * ribbon out of the source and into the target.
 */
interface TraceSeeds {
  up: string[];
  down: string[];
  links?: string[];
}

// ---------------------------------------------------------------------------
// Update tween
// ---------------------------------------------------------------------------

const RECT_ATTRS = ['x', 'y', 'width', 'height'] as const;
const GRADIENT_ATTRS = ['x1', 'x2'] as const;
type NumberMap = Partial<Record<string, number>>;

interface DrawnNode {
  el: Element;
  rect: NumberMap;
  fill: string | null;
}
interface DrawnLink {
  el: Element;
  d: string | null;
  fill: string | null;
  gradient: NumberMap | null;
}
interface DrawnLabel {
  el: Element;
  x: number;
  y: number;
  placement: string;
}

/**
 * Where a label sits relative to its node: its anchor side and whether it is
 * drawn on the flow (the narrow-width layout, which carries a halo). A label
 * that changes either crossfades instead of sliding, since sliding would drag
 * the text across its own node.
 */
function labelPlacement(el: Element): string {
  const onFlow = el.hasAttribute('paint-order') ? 'flow' : 'outside';
  return `${el.getAttribute('text-anchor') ?? 'start'}:${onFlow}`;
}

/** The sankey as drawn right now (mid-tween values included), keyed for matching. */
interface SankeySnapshot {
  nodes: Map<string, DrawnNode>;
  links: Map<string, DrawnLink>;
  labels: Map<string, DrawnLabel>;
}

function numbersOf(el: Element, attrs: readonly string[]): NumberMap {
  const out: NumberMap = {};
  for (const attr of attrs) out[attr] = numAttr(el, attr);
  return out;
}

/** The `<linearGradient>` a link path paints with, if any. */
function gradientOf(svg: Element, path: Element | null): Element | null {
  const id = /^url\(\s*#([^)\s]+)\s*\)$/.exec(path?.getAttribute('fill')?.trim() ?? '')?.[1];
  if (!id) return null;
  for (const grad of svg.querySelectorAll('linearGradient')) {
    if (grad.getAttribute('id') === id) return grad;
  }
  return null;
}

/**
 * Links keyed `source->target`; repeats of one pair get an occurrence suffix
 * so each still matches its counterpart in order.
 */
function linksByKey(svg: Element): Map<string, Element> {
  const out = new Map<string, Element>();
  const seen = new Map<string, number>();
  for (const el of svg.querySelectorAll('.oc-sankey-link[data-source][data-target]')) {
    const pair = `${el.getAttribute('data-source')}->${el.getAttribute('data-target')}`;
    const n = seen.get(pair) ?? 0;
    seen.set(pair, n + 1);
    out.set(n === 0 ? pair : `${pair}#${n}`, el);
  }
  return out;
}

function byNodeId(svg: Element, selector: string): Map<string, Element> {
  const out = new Map<string, Element>();
  for (const el of svg.querySelectorAll(`${selector}[data-node-id]`)) {
    out.set(el.getAttribute('data-node-id')!, el);
  }
  return out;
}

function captureSankey(svg: SVGSVGElement): SankeySnapshot {
  const nodes = new Map<string, DrawnNode>();
  for (const [id, el] of byNodeId(svg, '.oc-sankey-node')) {
    const rect = el.querySelector('rect');
    nodes.set(id, {
      el,
      rect: rect ? numbersOf(rect, RECT_ATTRS) : {},
      fill: rect?.getAttribute('fill') ?? null,
    });
  }
  const links = new Map<string, DrawnLink>();
  for (const [key, el] of linksByKey(svg)) {
    const path = el.querySelector('path');
    const gradient = gradientOf(svg, path);
    links.set(key, {
      el,
      d: path?.getAttribute('d') ?? null,
      fill: path?.getAttribute('fill') ?? null,
      gradient: gradient ? numbersOf(gradient, GRADIENT_ATTRS) : null,
    });
  }
  const labels = new Map<string, DrawnLabel>();
  for (const [id, el] of byNodeId(svg, '.oc-sankey-label')) {
    const offset = currentOffset(el);
    labels.set(id, {
      el,
      x: (numAttr(el, 'x') ?? 0) + offset.x,
      y: (numAttr(el, 'y') ?? 0) + offset.y,
      placement: labelPlacement(el),
    });
  }
  return { nodes, links, labels };
}

function pushNumbers(
  tweens: ElementTween[],
  el: Element,
  from: NumberMap,
  attrs: readonly string[],
): void {
  for (const attr of attrs) {
    const a = from[attr];
    const b = numAttr(el, attr);
    if (a !== undefined && b !== undefined && a !== b) {
      tweens.push({ kind: 'number', el, attr, from: a, to: b });
    }
  }
}

/**
 * A removal ghost that no longer answers to the hover code's selectors or to
 * the sankey's opacity transition (which would lag the fade), and drops any
 * hover opacity it was cloned with.
 */
function sankeyGhost(source: Element, parent: Element, cls: string): Element {
  const ghost = makeGhost(source, parent);
  ghost.classList.remove(cls);
  for (const node of [ghost, ...ghost.querySelectorAll('*')]) {
    (node as Element & ElementCSSInlineStyle).style?.removeProperty('opacity');
  }
  return ghost;
}

/**
 * Nodes move and resize, link ribbons morph (their gradient endpoints follow
 * the nodes), labels slide. New nodes and links fade in; removed ones leave
 * fading ghosts, their gradients re-homed into the new SVG.
 */
function buildSankeyTweens(prev: SankeySnapshot, svg: SVGSVGElement): ElementTween[] {
  const tweens: ElementTween[] = [];

  const nodes = byNodeId(svg, '.oc-sankey-node');
  for (const [id, el] of nodes) {
    const rect = el.querySelector('rect');
    if (!rect) continue;
    const before = prev.nodes.get(id);
    if (!before) {
      // The rect, not the group: the group's opacity carries a hover transition.
      tweens.push({ kind: 'enter', el: rect });
      continue;
    }
    pushNumbers(tweens, rect, before.rect, RECT_ATTRS);
    const fill = rect.getAttribute('fill');
    if (before.fill && fill && before.fill !== fill) {
      tweens.push({ kind: 'color', el: rect, attr: 'fill', from: before.fill, to: fill });
    }
  }

  const labels = byNodeId(svg, '.oc-sankey-label');
  const labelParent = svg.querySelector('.oc-sankey-labels');
  for (const [id, el] of labels) {
    const before = prev.labels.get(id);
    if (!before) {
      tweens.push({ kind: 'enter', el });
      continue;
    }
    if (before.placement !== labelPlacement(el) && labelParent) {
      tweens.push({ kind: 'exit', ghost: sankeyGhost(before.el, labelParent, 'oc-sankey-label') });
      tweens.push({ kind: 'enter', el });
      continue;
    }
    const dx = before.x - (numAttr(el, 'x') ?? 0);
    const dy = before.y - (numAttr(el, 'y') ?? 0);
    if (dx !== 0 || dy !== 0) tweens.push({ kind: 'offset', el, dx, dy });
  }

  const links = linksByKey(svg);
  for (const [key, el] of links) {
    const before = prev.links.get(key);
    if (!before) {
      tweens.push({ kind: 'enter', el });
      continue;
    }
    const path = el.querySelector('path');
    if (!path) continue;
    const d = path.getAttribute('d');
    if (before.d && d && before.d !== d) {
      tweens.push({ kind: 'path', el: path, attr: 'd', from: before.d, to: d });
    }
    const fill = path.getAttribute('fill');
    if (before.fill && fill && before.fill !== fill) {
      tweens.push({ kind: 'color', el: path, attr: 'fill', from: before.fill, to: fill });
    }
    const gradient = gradientOf(svg, path);
    if (gradient && before.gradient) pushNumbers(tweens, gradient, before.gradient, GRADIENT_ATTRS);
  }

  const groups = (cls: string) => svg.querySelector(`.${cls}`);
  const nodeParent = groups('oc-sankey-nodes');
  const linkParent = groups('oc-sankey-links');
  for (const [id, before] of prev.nodes) {
    if (nodes.has(id) || !nodeParent) continue;
    tweens.push({ kind: 'exit', ghost: sankeyGhost(before.el, nodeParent, 'oc-sankey-node') });
  }
  for (const [id, before] of prev.labels) {
    if (labels.has(id) || !labelParent) continue;
    tweens.push({ kind: 'exit', ghost: sankeyGhost(before.el, labelParent, 'oc-sankey-label') });
  }
  for (const [key, before] of prev.links) {
    if (links.has(key) || !linkParent) continue;
    tweens.push({ kind: 'exit', ghost: sankeyGhost(before.el, linkParent, 'oc-sankey-link') });
  }
  return tweens;
}

// ---------------------------------------------------------------------------
// Main API
// ---------------------------------------------------------------------------

/**
 * Create a sankey instance from a spec and mount it into a container.
 */
export function createSankey(
  container: HTMLElement,
  spec: SankeySpec,
  options?: SankeyMountOptions,
): SankeyInstance {
  let currentSpec = spec;
  let currentLayout: SankeyLayout;
  let destroyed = false;

  // DOM
  let svgElement: SVGSVGElement | null = null;

  // Subsystems
  let tooltipManager: TooltipManager | null = null;
  let cleanupTooltipEvents: (() => void) | null = null;
  let disconnectResize: (() => void) | null = null;

  // Animation state
  // Owed until a render has nodes: a sankey mounted before its data arrives
  // enters on the first update that brings some.
  // Waiting (held until seen): every re-render re-arms it on the new SVG.
  // Playing: resizes defer and replay after it settles; updates snap.
  const entrance = createEntranceLifecycle({ onDeferredResize: () => resize() });
  // In-flight data-update tween; every render() and destroy() snaps it.
  let updateTween: ElementTweenHandle | null = null;

  // Set when webfonts have loaded and a recompile is owed. The next render()
  // that recompiles flips data-oc-fonts-state to 'ready' and clears this, so
  // the attribute stays honest when resize() defers to pendingResize during
  // the entrance animation.
  let fontsReloadPending = false;

  // Apply the root class up front so getComputedStyle sees --oc-font-family
  // before the text measurer is built.
  container.classList.add('oc-sankey-root');

  // Resolve the effective font the way compile() will: compile merges
  // { ...spec.theme, ...options.theme }, so options.theme wins over the
  // spec-level theme; fall back to the container's computed font. Measuring a
  // different font than gets rendered desyncs layout metrics and the reload watcher.
  function resolveEffectiveFont(candidate = currentSpec): string {
    return (
      options?.theme?.fonts?.family ??
      candidate.theme?.fonts?.family ??
      resolveFontFamily(container)
    );
  }
  let fontFamily = resolveEffectiveFont();
  let measureText = createMeasureText(fontFamily);
  let renderGen = 0;

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  function getContainerDimensions(): { width: number; height: number } {
    const rect = container.getBoundingClientRect();
    return {
      width: Math.max(rect.width || 600, 100),
      height: Math.max(rect.height || 400, 100),
    };
  }

  function compile(candidate = currentSpec, measure = measureText): SankeyLayout {
    const { width, height } = getContainerDimensions();
    const darkMode = resolveDarkMode(options?.darkMode);

    const compileOpts: CompileOptions = {
      width,
      height,
      theme: options?.theme,
      darkMode,
      watermark: options?.watermark,
      measureText: measure,
    };

    return compileSankey(candidate, compileOpts);
  }

  // ---------------------------------------------------------------------------
  // Tooltip and interaction wiring
  // ---------------------------------------------------------------------------

  function wireTooltipAndInteraction(svg: SVGSVGElement, layout: SankeyLayout): () => void {
    const cleanups: Array<() => void> = [];
    const navigation: NavigableMark[] = [];
    let activeLeave: (() => void) | null = null;

    const nodesById = new Map<string, (typeof layout.nodes)[number]>();
    for (const n of layout.nodes) {
      if (!nodesById.has(n.nodeId)) nodesById.set(n.nodeId, n);
    }

    // Wire tooltip on node elements
    const nodeElements = svg.querySelectorAll('.oc-sankey-node');
    for (const el of nodeElements) {
      const markId = el.getAttribute('data-mark-id');
      if (!markId) continue;

      const content = layout.tooltipDescriptors.get(markId);
      const nodeId = el.getAttribute('data-node-id');
      const nodeData = nodeId ? (nodesById.get(nodeId)?.data ?? {}) : {};

      const handleMouseEnter = (e: Event) => {
        activeLeave?.();
        activeLeave = handleMouseLeave;
        const mouseEvent = e as MouseEvent;
        if (content && tooltipManager) {
          const svgRect = svg.getBoundingClientRect();
          const x = mouseEvent.clientX - svgRect.left;
          const y = mouseEvent.clientY - svgRect.top;
          tooltipManager.show(content, x, y);
        }
        options?.onNodeHover?.(nodeData);
        if (nodeId) highlightPath(svg, { up: [nodeId], down: [nodeId] }, layout);
      };

      const handleMouseMove = (e: Event) => {
        if (content && tooltipManager) {
          const mouseEvent = e as MouseEvent;
          const svgRect = svg.getBoundingClientRect();
          const x = mouseEvent.clientX - svgRect.left;
          const y = mouseEvent.clientY - svgRect.top;
          tooltipManager.show(content, x, y);
        }
      };

      const handleMouseLeave = () => {
        if (activeLeave !== handleMouseLeave) return;
        activeLeave = null;
        tooltipManager?.hide();
        options?.onNodeHover?.(null);
        resetLinkOpacity(svg, layout);
      };

      const handleClick = () => {
        options?.onNodeClick?.(nodeData);
      };

      navigation.push({
        element: el,
        key: nodeId ? `node:${nodeId}` : markId,
        enter: handleMouseEnter,
        leave: handleMouseLeave,
        activate: handleClick,
      });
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

    // Wire tooltip on link elements
    const linkElements = svg.querySelectorAll('.oc-sankey-link');
    for (const [index, el] of linkElements.entries()) {
      const markId = el.getAttribute('data-mark-id');
      if (!markId) continue;

      const content = layout.tooltipDescriptors.get(markId);
      const sourceId = el.getAttribute('data-source');
      const targetId = el.getAttribute('data-target');
      const linkData = layout.links[index]?.data ?? {};

      const handleMouseEnter = (e: Event) => {
        activeLeave?.();
        activeLeave = handleMouseLeave;
        const mouseEvent = e as MouseEvent;
        if (content && tooltipManager) {
          const svgRect = svg.getBoundingClientRect();
          const x = mouseEvent.clientX - svgRect.left;
          const y = mouseEvent.clientY - svgRect.top;
          tooltipManager.show(content, x, y);
        }
        options?.onLinkHover?.(linkData);
        if (sourceId && targetId) {
          highlightPath(
            svg,
            { up: [sourceId], down: [targetId], links: [`${sourceId}->${targetId}`] },
            layout,
          );
        }
      };

      const handleMouseMove = (e: Event) => {
        if (content && tooltipManager) {
          const mouseEvent = e as MouseEvent;
          const svgRect = svg.getBoundingClientRect();
          const x = mouseEvent.clientX - svgRect.left;
          const y = mouseEvent.clientY - svgRect.top;
          tooltipManager.show(content, x, y);
        }
      };

      const handleMouseLeave = () => {
        if (activeLeave !== handleMouseLeave) return;
        activeLeave = null;
        tooltipManager?.hide();
        options?.onLinkHover?.(null);
        resetLinkOpacity(svg, layout);
      };

      const handleClick = () => {
        options?.onLinkClick?.(linkData);
      };

      navigation.push({
        element: el,
        key: JSON.stringify(['link', sourceId, targetId]),
        enter: handleMouseEnter,
        leave: handleMouseLeave,
        activate: handleClick,
      });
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

    cleanups.push(wireMarkNavigation(svg, navigation));
    return () => {
      activeLeave?.();
      for (const cleanup of cleanups) {
        cleanup();
      }
    };
  }

  /**
   * Trace the path through a set of seed nodes: everything upstream of the
   * `up` seeds and everything downstream of the `down` seeds, links included.
   *
   * A sankey answers "where did this come from and where does it go", so
   * lighting only the direct neighbors stops the answer one hop short. Returns
   * the node ids and the "source->target" link keys on the path.
   */
  function tracePath(
    layout: SankeyLayout,
    seeds: TraceSeeds,
  ): { nodes: Set<string>; links: Set<string> } {
    const out = new Map<string, typeof layout.links>();
    const inn = new Map<string, typeof layout.links>();
    for (const link of layout.links) {
      const o = out.get(link.sourceId);
      if (o) o.push(link);
      else out.set(link.sourceId, [link]);
      const i = inn.get(link.targetId);
      if (i) i.push(link);
      else inn.set(link.targetId, [link]);
    }

    const nodes = new Set<string>([...seeds.up, ...seeds.down]);
    const links = new Set<string>(seeds.links ?? []);

    const walk = (
      adjacency: Map<string, typeof layout.links>,
      seedIds: string[],
      nextId: (l: SankeyLinkMark) => string,
    ) => {
      const queue = [...seedIds];
      const seen = new Set<string>(seedIds);
      while (queue.length > 0) {
        const id = queue.shift() as string;
        for (const link of adjacency.get(id) ?? []) {
          links.add(`${link.sourceId}->${link.targetId}`);
          const next = nextId(link);
          nodes.add(next);
          if (!seen.has(next)) {
            seen.add(next);
            queue.push(next);
          }
        }
      }
    };

    walk(out, seeds.down, (l) => l.targetId);
    walk(inn, seeds.up, (l) => l.sourceId);

    return { nodes, links };
  }

  /**
   * Dim everything that is not on the traced path: off-path links go to a whisper,
   * off-path nodes and their labels to the shared hover dim.
   */
  function highlightPath(svg: SVGSVGElement, seeds: TraceSeeds, layout: SankeyLayout): void {
    const { nodes: onNodes, links: onLinks } = tracePath(layout, seeds);

    for (const el of svg.querySelectorAll('.oc-sankey-link')) {
      const path = el.querySelector('path');
      if (!path) continue;
      const source = el.getAttribute('data-source');
      const target = el.getAttribute('data-target');
      const onPath = onLinks.has(`${source}->${target}`);
      path.setAttribute('fill-opacity', String(onPath ? HIGHLIGHT_OPACITY : DIM_OPACITY));
    }

    for (const el of svg.querySelectorAll('.oc-sankey-node, .oc-sankey-label')) {
      const nid = el.getAttribute('data-node-id');
      if (!nid) continue;
      (el as SVGElement).style.opacity = onNodes.has(nid) ? '1' : String(NODE_DIM_OPACITY);
    }
  }

  /**
   * Reset all link opacities and node opacities to their original values.
   */
  function resetLinkOpacity(svg: SVGSVGElement, layout: SankeyLayout): void {
    const linkElements = svg.querySelectorAll('.oc-sankey-link');
    for (const [index, el] of linkElements.entries()) {
      const path = el.querySelector('path');
      if (!path) continue;
      const link = layout.links[index];
      path.setAttribute('fill-opacity', String(link?.fillOpacity ?? 0.5));
    }

    // Restore all node and label opacities
    for (const el of svg.querySelectorAll('.oc-sankey-node, .oc-sankey-label')) {
      (el as SVGElement).style.opacity = '1';
    }
  }

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  /**
   * Hold the entrance paused until the chart scrolls into view, then start
   * the cleanup. Under reduced motion nothing plays, so no entrance window
   * opens.
   */
  function armEntrance(svg: SVGSVGElement): void {
    const enter = currentLayout.animation?.enter;
    if (!enter) return;
    entrance.arm({ container, root: svg, trigger: enter.trigger });
  }

  /** Whether the entrance should play on a render of `layout`. */
  function claimEntrance(layout: SankeyLayout): boolean {
    return entrance.claim(layout.nodes.length > 0, !!layout.animation?.enter);
  }

  /**
   * A render while the entrance still waits to be seen (resize, font reload,
   * update) re-arms it on the new SVG.
   */
  function render(prepared?: SankeyLayout): void {
    if (destroyed) return;
    const nextLayout = prepared ?? compile();
    const focusedMark = captureMarkFocus(svgElement);
    tooltipManager?.hide();

    // Cancel the in-progress entrance and update tween before tearing down
    updateTween?.cancel();
    updateTween = null;
    entrance.reset();
    if (svgElement) {
      cancelAnimations(svgElement);
    }

    // Clean up previous tooltip listeners
    if (cleanupTooltipEvents) {
      cleanupTooltipEvents();
      cleanupTooltipEvents = null;
    }

    // Remove old SVG
    if (svgElement?.parentNode) {
      svgElement.parentNode.removeChild(svgElement);
    }

    currentLayout = nextLayout;

    // Determine if we should animate
    const shouldAnimate = claimEntrance(currentLayout);

    // Render
    const animation = shouldAnimate ? currentLayout.animation : undefined;
    svgElement = renderSankeySVG(currentLayout, animation);
    container.appendChild(svgElement);

    // Dark mode class on container
    const isDark = resolveDarkMode(options?.darkMode);
    if (isDark) {
      container.classList.add('oc-dark');
    } else {
      container.classList.remove('oc-dark');
    }

    // Wire tooltip + interaction events
    if (options?.tooltip !== false && svgElement) {
      if (!tooltipManager) {
        tooltipManager = createTooltipManager(container);
      }
    }
    cleanupTooltipEvents = wireTooltipAndInteraction(svgElement, currentLayout);

    if (shouldAnimate && svgElement) armEntrance(svgElement);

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
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  function update(newSpec: SankeySpec): void {
    if (destroyed) return;
    // Compile before adopting an edit: a rejected spec must leave the last
    // valid view, its interactions, and future resize/export calls intact.
    const nextFont = resolveEffectiveFont(newSpec);
    const nextMeasure = nextFont === fontFamily ? measureText : createMeasureText(nextFont);
    const nextLayout = compile(newSpec, nextMeasure);
    currentSpec = newSpec;
    fontFamily = nextFont;
    measureText = nextMeasure;

    // Read the sankey as drawn before render() snaps any in-flight tween, so
    // an interrupting update continues from what is on screen.
    const update = nextLayout.animation?.update;
    const prev =
      update && svgElement && !entrance.playing && !entrance.waiting
        ? captureSankey(svgElement)
        : null;

    render(nextLayout);

    // No tween when this render armed the entrance (the sankey's first nodes).
    if (update && prev?.nodes.size && svgElement && !entrance.waiting && !entrance.playing) {
      updateTween = runElementTweens(buildSankeyTweens(prev, svgElement), {
        update,
        exit: nextLayout.animation?.exit,
        maxMarks: update.maxMarks,
      });
    }
  }

  function resize(): void {
    if (destroyed) return;
    // Skip resize during entrance animation to avoid tearing down the animated SVG.
    // Queued resizes replay once animation completes.
    if (!entrance.admitResize()) return;
    render();
  }

  function doExport(
    format: 'svg' | 'svg-with-fonts' | 'png' | 'jpg' | 'gif',
    exportOptions?: JPGExportOptions | SVGExportOptions | GIFExportOptions,
  ): string | Promise<Blob> | Promise<string> {
    if (!svgElement) {
      throw new Error('Sankey is not rendered yet');
    }

    // Export settled geometry, independent of transient hover and animation.
    // Only the GIF keeps the entrance stamps its frame sampler reads; it drops
    // `oc-animate` so nothing plays on the detached copy.
    const animate = format === 'gif';
    const terminalSvg = renderSankeySVG(
      currentLayout,
      animate ? currentLayout.animation : undefined,
    );
    if (animate) cancelAnimations(terminalSvg);
    const resolvedOptions = { theme: currentLayout.theme, ...exportOptions };
    prepareSettledExportTheme(
      svgElement,
      terminalSvg,
      resolvedOptions.theme,
      !!exportOptions?.theme,
    );

    switch (format) {
      case 'svg':
        return exportSVG(terminalSvg);
      case 'svg-with-fonts':
        return exportSVGWithFonts(terminalSvg, resolvedOptions);
      case 'png':
        return exportPNG(terminalSvg, resolvedOptions);
      case 'jpg':
        return exportJPG(terminalSvg, resolvedOptions);
      case 'gif':
        return exportEntranceGIF(terminalSvg, currentLayout.animation, resolvedOptions);
      default:
        throw new Error(`Unsupported export format: ${format}`);
    }
  }

  function destroy(): void {
    if (destroyed) return;
    destroyed = true;

    // Cancel entrance animations and any update tween
    entrance.destroy();
    updateTween?.cancel();
    updateTween = null;
    if (svgElement) {
      cancelAnimations(svgElement);
    }

    // Disconnect resize observer
    if (disconnectResize) {
      disconnectResize();
      disconnectResize = null;
    }

    // Clean up tooltip events
    if (cleanupTooltipEvents) {
      cleanupTooltipEvents();
      cleanupTooltipEvents = null;
    }

    // Destroy tooltip manager
    if (tooltipManager) {
      tooltipManager.destroy();
      tooltipManager = null;
    }

    // Remove SVG
    if (svgElement?.parentNode) {
      svgElement.parentNode.removeChild(svgElement);
    }
    svgElement = null;

    container.classList.remove('oc-dark');
    container.classList.remove('oc-sankey-root');
  }

  // ---------------------------------------------------------------------------
  // Initialize
  // ---------------------------------------------------------------------------

  try {
    currentLayout = compile();

    // Determine if we should animate
    const shouldAnimate = claimEntrance(currentLayout);

    // Render
    const animation = shouldAnimate ? currentLayout.animation : undefined;
    svgElement = renderSankeySVG(currentLayout, animation);
    container.appendChild(svgElement);

    // Dark mode class on container
    const isDark = resolveDarkMode(options?.darkMode);
    if (isDark) {
      container.classList.add('oc-dark');
    } else {
      container.classList.remove('oc-dark');
    }

    // Wire tooltip + interaction events
    if (options?.tooltip !== false && svgElement) {
      tooltipManager = createTooltipManager(container);
    }
    cleanupTooltipEvents = wireTooltipAndInteraction(svgElement, currentLayout);

    if (shouldAnimate && svgElement) armEntrance(svgElement);

    renderGen += 1;
    container.dataset.ocRenderGen = String(renderGen);
  } catch (err) {
    console.error('[viz] Sankey mount failed:', err);
    // Re-throw so callers can handle the error rather than silently returning a broken instance
    throw err;
  }

  // Recompile once after webfonts load so late-swapping fonts don't leave
  // node labels measured against fallback metrics.
  const fontsPending = scheduleFontReload(
    themeFontFamilies(fontFamily, currentLayout.theme),
    () => !destroyed,
    () => {
      // Mark the reload owed, then recompile. render() flips the attribute to
      // 'ready' once it actually recompiles, including the pendingResize replay
      // after the entrance animation finishes.
      fontsReloadPending = true;
      resize();
    },
  );
  container.dataset.ocFontsState = fontsPending ? 'pending' : 'ready';

  // Responsive resize
  if (options?.autoResize !== false) {
    disconnectResize = observeResize(container, () => {
      resize();
    });
  }

  return {
    update,
    resize,
    export: doExport,
    destroy,
    get layout() {
      return currentLayout;
    },
  };
}
