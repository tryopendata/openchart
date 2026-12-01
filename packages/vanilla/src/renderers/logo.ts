import type { ResolvedChrome } from '@opendata-ai/openchart-core';
import { isSafeLogoSource } from '@opendata-ai/openchart-core';
import type { RenderContext } from '../render-context';
import { createSVGElement, setAttrs, XLINK_NS } from './svg-dom';

/** Paint the resolved theme logo after validating its source. */
export function renderChromeLogo(
  parent: SVGElement,
  chrome: ResolvedChrome,
  bottomOffset: number,
  ctx: RenderContext,
): void {
  const logo = chrome.logo;
  if (!logo || !isSafeLogoSource(logo.href)) return;
  const image = createSVGElement('image', ctx.factory);
  image.setAttribute('class', 'oc-chrome-logo');
  image.setAttribute('href', logo.href);
  image.setAttributeNS(XLINK_NS, 'xlink:href', logo.href);
  setAttrs(image, {
    x: logo.x,
    y: logo.y + (logo.position.startsWith('bottom') ? bottomOffset : 0),
    width: logo.width,
    height: logo.height,
    preserveAspectRatio: 'xMidYMid meet',
  });
  if (logo.alt) {
    const title = createSVGElement('title', ctx.factory);
    title.textContent = logo.alt;
    image.appendChild(title);
  }
  parent.appendChild(image);
}
