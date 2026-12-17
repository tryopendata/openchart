import { computeChrome, type MeasureTextFn, resolveTheme } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { renderChromeElement } from '../renderers/chrome';
import { renderStaticSVG } from '../static';

// At 10px a character this fits on one line. A 2px gap forces two.
const phrase = 'Northern city shares';
const measure: MeasureTextFn = (text, _size, _weight, _family, _variant, spacing = 0) => ({
  width: text.length * (10 + spacing),
});

it.each([
  'title',
  'eyebrow',
] as const)('uses the same signed %s spacing to reserve and paint lines', (role) => {
  const render = (letterSpacing: number) => {
    const theme = resolveTheme({ chrome: { [role]: { letterSpacing } } });
    const chrome = computeChrome({ [role]: phrase }, theme, 215, measure, 'full', 0, false);
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    renderChromeElement(group, chrome[role]!, `oc-${role}`, role, measure);
    return {
      height: chrome.topHeight,
      spacing: group.querySelector('text')!.style.letterSpacing,
      lines: Array.from(group.querySelectorAll('tspan'), (line) => line.textContent),
      text: group.textContent,
    };
  };
  const compact = render(-0.5);
  const wide = render(2);
  expect(wide.height).toBeGreaterThan(compact.height);
  expect(wide.lines).toEqual(['Northern city', 'shares']);
  expect(wide.spacing).toBe('2px');
  expect(compact.spacing).toBe('-0.5px');
  expect(compact.text).toBe(phrase);
});

it('places explicit and zero tracking in standalone SVG, rejecting out-of-range spacing', () => {
  const bar = {
    mark: 'bar',
    data: [{ k: 'A', v: 10 }],
    encoding: { x: { field: 'k', type: 'nominal' }, y: { field: 'v', type: 'quantitative' } },
    chrome: { title: phrase, eyebrow: 'Industry' },
  };
  const svg = renderStaticSVG(bar as never, {
    width: 680,
    height: 400,
    hostTheme: { '--oc-title-tracking': -0.75, '--oc-eyebrow-tracking': 0 },
  });
  expect(svg).toMatch(/<text [^>]*letter-spacing: -0.75px;[^>]*class="oc-title"/);
  expect(svg).toMatch(/<text [^>]*letter-spacing: 0px;[^>]*class="oc-eyebrow"/);
  expect(() =>
    renderStaticSVG({ ...bar, theme: { chrome: { title: { letterSpacing: -1000 } } } } as never, {
      width: 680,
      height: 400,
    }),
  ).toThrow('/theme/chrome/title/letterSpacing');
});
