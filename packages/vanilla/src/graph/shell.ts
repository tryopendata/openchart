import { layoutSize } from '../layout-size';
/**
 * Shared graph mount shell.
 *
 * The wrapper, chrome band, legend slot, tooltip manager and resize wiring are
 * identical whether the graph paints on a 2D canvas or a WebGL scene, so they
 * live here and both renderers build on top. The renderer owns only the surface
 * it mounts between the chrome and the legend, plus its simulation, camera and
 * interaction state.
 *
 * See {@link GraphShell} in ./renderer-registry for the contract.
 */

import type { GraphSpec, ResolvedChromeElement } from '@opendata-ai/openchart-core';
import type { GraphCompilation } from '@opendata-ai/openchart-engine';
import type { GraphMountOptions } from '../graph-mount';
import { createRenderContext } from '../render-context';
import { createAttributionFooter } from '../renderers/attribution-footer';
import { chromeText } from '../renderers/chrome';
import { renderChromeLogo } from '../renderers/logo';
import { observeResize } from '../resize-observer';
import { resolveDarkMode } from '../resolve-dark-mode';
import { stampThemeProperties } from '../theme-tokens';
import { createTooltipManager } from '../tooltip';
import type { GraphShell } from './renderer-registry';

/** Minimum surface height, so a collapsed container still paints something. */
const MIN_SURFACE_HEIGHT = 200;

/**
 * Container size used for compilation. Falls back to 600x400 for an unmeasured
 * container (happy-dom, or a mount before first layout).
 */
export function getContainerDimensions(container: HTMLElement): {
  width: number;
  height: number;
} {
  const rect = layoutSize(container);
  return {
    width: Math.max(rect.width || 600, 100),
    height: Math.max(rect.height || 400, 100),
  };
}

/**
 * Build the wrapper/chrome/legend/tooltip scaffolding and mount it into the
 * container. The returned shell is handed to whichever renderer the compilation
 * selected.
 */
export function createGraphShell(
  container: HTMLElement,
  spec: GraphSpec,
  compilation: GraphCompilation,
  options: GraphMountOptions | undefined,
  warn: (message: string) => void,
): GraphShell {
  const isDark = resolveDarkMode(options?.darkMode);

  const wrapper = document.createElement('div');
  wrapper.className = isDark ? 'oc-graph-wrapper oc-dark' : 'oc-graph-wrapper';
  if (isDark) {
    container.classList.add('oc-dark');
  } else {
    container.classList.remove('oc-dark');
  }

  // Apply theme colors as CSS custom properties so chrome HTML picks them up.
  // Without this, consumer-supplied theme.colors.text only affects canvas-drawn
  // labels but not the HTML title/subtitle which read from --oc-text.
  const resolvedTheme = compilation.theme;
  if (resolvedTheme) stampThemeProperties(wrapper, resolvedTheme);

  const chromeEl = document.createElement('div');
  chromeEl.className = 'oc-graph-chrome';
  wrapper.appendChild(chromeEl);

  // The legend slot is created up front so `mountSurface` can insert the
  // renderer's surface before it and keep the chrome / surface / legend order.
  // The mount option wins over the spec, so a host can override a spec it
  // doesn't own.
  const legendSetting = options?.legend ?? spec.legend;
  let legendEl: HTMLElement | null = null;
  if (legendSetting !== false) {
    legendEl = document.createElement('div');
    legendEl.className = 'oc-graph-legend';
    wrapper.appendChild(legendEl);
  }

  container.appendChild(wrapper);

  const tooltipManager = options?.tooltip !== false ? createTooltipManager(wrapper) : null;

  let footerHeight = compilation.chrome.bottomHeight;
  let footer: SVGSVGElement | null = null;
  let surface: HTMLElement | null = null;

  const shell: GraphShell = {
    container,
    wrapper,
    chromeEl,
    legendEl,
    tooltipManager,
    isDark,

    mountSurface(el: HTMLElement): void {
      surface = el;
      el.style.height = `calc(100% - ${footerHeight}px)`;
      if (legendEl) wrapper.insertBefore(el, legendEl);
      else wrapper.appendChild(el);
    },

    renderChrome(next: GraphCompilation): void {
      chromeEl.replaceChildren();
      const topLogo = next.chrome.logo?.position.startsWith('top');
      if (topLogo && next.chrome.logo) {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('width', '100%');
        svg.setAttribute('height', String(next.chrome.topHeight + next.theme.spacing.padding));
        svg.setAttribute(
          'viewBox',
          `0 0 ${next.dimensions.width} ${next.chrome.topHeight + next.theme.spacing.padding}`,
        );
        svg.style.position = 'absolute';
        svg.style.top = '0';
        svg.style.left = '0';
        chromeEl.style.padding = '0';
        chromeEl.style.height = `${next.chrome.topHeight + next.theme.spacing.padding}px`;
        renderChromeLogo(svg, next.chrome, 0, createRenderContext());
        chromeEl.appendChild(svg);
      }
      if (!topLogo) {
        chromeEl.style.padding = '';
        chromeEl.style.height = '';
      }
      const addHeading = (element: ResolvedChromeElement, tag: 'h2' | 'p', className: string) => {
        const heading = document.createElement(tag);
        heading.className = className;
        heading.textContent = chromeText(element);
        if (element.style.fontFamily !== next.theme.fonts.family)
          heading.style.fontFamily = element.style.fontFamily;
        if (element.style.textAnchor === 'middle') heading.style.textAlign = 'center';
        else if (element.style.textAnchor === 'end') heading.style.textAlign = 'right';
        else if (
          next.theme.chrome[className === 'oc-title' ? 'title' : 'subtitle'].align === 'left'
        )
          heading.style.textAlign = 'left';
        if (topLogo) {
          heading.style.fontSize = `${element.style.fontSize}px`;
          heading.style.lineHeight = String(element.style.lineHeight);
          heading.style.position = 'absolute';
          heading.style.left = `${element.x}px`;
          heading.style.top = `${element.y}px`;
          heading.style.width = `${element.maxWidth}px`;
          heading.style.margin = '0';
          if (element.style.textAnchor === 'middle') heading.style.transform = 'translateX(-50%)';
          else if (element.style.textAnchor === 'end')
            heading.style.transform = 'translateX(-100%)';
        }
        chromeEl.appendChild(heading);
      };
      if (next.chrome.title) addHeading(next.chrome.title, 'h2', 'oc-title');
      if (next.chrome.subtitle) addHeading(next.chrome.subtitle, 'p', 'oc-subtitle');
      chromeEl.style.display = chromeEl.childElementCount ? '' : 'none';
      footer?.remove();
      const footerChrome = topLogo ? { ...next.chrome, logo: undefined } : next.chrome;
      footer = createAttributionFooter(
        footerChrome,
        next.dimensions.width,
        next.measureText,
        createRenderContext({ bodyFamily: next.theme.fonts.family }),
      );
      if (legendEl)
        legendEl.style.top = topLogo
          ? `${next.chrome.topHeight + next.theme.spacing.padding}px`
          : '';
      footerHeight = footer ? next.chrome.bottomHeight : 0;
      if (surface) surface.style.height = `calc(100% - ${footerHeight}px)`;
      if (footer) {
        footer.style.position = 'absolute';
        footer.style.bottom = '0';
        footer.style.left = '0';
        wrapper.appendChild(footer);
      }
    },

    /**
     * Keep the chrome block out of the legend's column: the title/subtitle wrap
     * before they reach the legend box instead of running underneath it. No-op
     * when there's no legend (or it has no measurable width, e.g. in happy-dom).
     */
    syncChromeInset(): void {
      const legendW = legendEl?.offsetWidth ?? 0;
      chromeEl.style.right = chromeEl.querySelector('.oc-chrome-logo')
        ? ''
        : legendW > 0
          ? `${legendW + 24}px`
          : '';
    },

    getSize(): { width: number; height: number } {
      const { width, height } = getContainerDimensions(container);
      return { width, height: Math.max(1, Math.max(height, MIN_SURFACE_HEIGHT) - footerHeight) };
    },

    observeResize(callback: () => void): () => void {
      if (options?.autoResize === false) return () => {};
      return observeResize(container, () => {
        callback();
      });
    },

    warn,

    destroy(): void {
      tooltipManager?.destroy();
      if (wrapper.parentNode) wrapper.parentNode.removeChild(wrapper);
      container.classList.remove('oc-dark');
    },
  };

  return shell;
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
