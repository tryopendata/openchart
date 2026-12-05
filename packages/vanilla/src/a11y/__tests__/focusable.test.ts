import { describe, expect, it } from 'vitest';
import { hasFocusableDescendant } from '../focusable';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgWith(inner: string): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.innerHTML = inner;
  return svg;
}

describe('hasFocusableDescendant', () => {
  it.each([
    ['a link with href', '<a href="https://example.com"><text>Source</text></a>'],
    ['a roving mark at tabindex -1', '<g><rect tabindex="-1"/></g>'],
    ['a tabbable mark', '<rect tabindex="0"/>'],
    ['a role=button element', '<g role="button"/>'],
    ['a navigable mark without tabindex yet', '<rect data-navigation-key="a"/>'],
  ])('finds %s', (_name, inner) => {
    expect(hasFocusableDescendant(svgWith(inner))).toBe(true);
  });

  it.each([
    ['plain marks and text', '<g><rect/><text>2015</text></g>'],
    ['an anchor without href', '<a><text>Not a link</text></a>'],
  ])('ignores %s', (_name, inner) => {
    expect(hasFocusableDescendant(svgWith(inner))).toBe(false);
  });

  it('does not count the element itself', () => {
    const svg = svgWith('<rect/>');
    svg.setAttribute('tabindex', '0');
    expect(hasFocusableDescendant(svg)).toBe(false);
  });
});
