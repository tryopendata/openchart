import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { OcModeContext } from '../components/mode-context';
import { DeltaChip, Panel } from '../gallery/dashboards.layouts';

describe('dashboard surfaces on a page without publisher CSS', () => {
  it.each([
    ['light', '#ffffff', '#15803d', '#ffffff'],
    ['dark', '#111113', '#4ade80', '#09090b'],
  ] as const)('keeps the %s card and its delta legible', (mode, card, up, background) => {
    const html = renderToStaticMarkup(
      createElement(
        OcModeContext.Provider,
        { value: mode },
        createElement(Panel, null, createElement(DeltaChip, { tone: 'up', text: '+14%' })),
      ),
    );
    expect(html).toContain(`var(--oc-card, ${card})`);
    expect(html).toContain('var(--oc-radius-lg, var(--oc-border-radius, 8px))');
    expect(html).toContain(
      `color-mix(in srgb, var(--oc-positive, ${up}) 10%, var(--oc-bg, ${background}))`,
    );
    expect(html).not.toMatch(/var\(--oc-[\w-]+\)/);
  });
});
