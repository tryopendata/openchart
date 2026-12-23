import { test } from '@playwright/test';

import { captureStory } from './capture';

/**
 * Mobile visual regression: pixel baselines at a 390x844 viewport (the
 * `visual-mobile` Playwright project). At this viewport the `.story-chart`
 * container renders at roughly ~358px after Ladle padding — inside the
 * compact (<400px) breakpoint band, which is where the 7.9.x dropped-label
 * bugs lived and which the desktop `visual` project (1280x900) never sees.
 * The race entries use 360x844 on purpose to capture the narrower bar and
 * table layouts.
 *
 * Story set: all mobile-regression stories plus three canonical chart types.
 * Screenshot names carry a `-mobile` suffix for readability; Playwright
 * already namespaces baselines per spec file and per project name.
 */

const stories = [
  { name: 'v10-annotation-hero', slug: 'features--annotation-hero' },
  { name: 'v10-annotation-events', slug: 'features--annotation-events' },
  { name: 'v10-annotation-forecast', slug: 'features--annotation-forecast' },
  { name: 'v10-annotation-compact', slug: 'features--annotation-compact' },
  { name: 'v10-annotation-facets', slug: 'features--annotation-facets' },
  { name: 'facet-layers', slug: 'features--layered-facets' },
  { name: 'v10-annotation-no-lane', slug: 'features--annotation-no-lane' },
  { name: 'v9-reference-labels', slug: 'features--annotation-reference-labels' },
  { name: 'v9-crowded-callouts', slug: 'features--annotation-crowded-callouts' },
  { name: 'v9-notes-sizing', slug: 'features--annotation-notes-sizing' },
  { name: 'v9-curves', slug: 'features--annotation-curves' },

  { name: 'overlaid-bars', slug: 'bar--overlaid-bars' },
  { name: 'independent-x', slug: 'layers--independent-x' },

  { name: 'mr-long-title', slug: 'testing--mobile-regression--long-title-mobile' },
  { name: 'mr-grouped-columns-labels-all', slug: 'testing--mobile-regression--grouped-columns-labels-all' },
  { name: 'mr-grouped-bars-many-rows', slug: 'testing--mobile-regression--grouped-bars-many-rows' },
  { name: 'mr-grouped-bars-sparse-ticks', slug: 'testing--mobile-regression--grouped-bars-sparse-ticks' },
  { name: 'mr-one-wide-x-label', slug: 'testing--mobile-regression--one-wide-x-label' },
  { name: 'mr-one-wide-x-label-large-ticks', slug: 'testing--mobile-regression--one-wide-x-label-large-ticks' },
  { name: 'mr-uniform-short-x-labels', slug: 'testing--mobile-regression--uniform-short-x-labels' },
  { name: 'mr-inline-y-title', slug: 'testing--mobile-regression--inline-y-title' },
  // Auto-height container (bare .story-chart): the only visual coverage for
  // the auto-height growth contract — 400px viz budget + chrome overheads.
  { name: 'mr-auto-height-chrome-growth', slug: 'testing--mobile-regression--auto-height-chrome-growth' },
  // chromeLayout: 'grow' — fixed 500px plot budget, SVG grows by chrome height
  // so a 4-line title doesn't compress the plot.
  { name: 'mr-chrome-layout-grow', slug: 'testing--mobile-regression--chrome-layout-grow' },
  // maxLines — the same runaway title capped at 2 lines with an ellipsis.
  { name: 'mr-chrome-max-lines', slug: 'testing--mobile-regression--chrome-max-lines' },
  // Outside reference lanes that cannot fit: labels must stay on canvas.
  { name: 'mr-reference-lane-overflow', slug: 'testing--mobile-regression--reference-lane-overflow' },
  { name: 'bar-vertical', slug: 'testing--fixtures--simple-columns' },
  { name: 'line-multi-series', slug: 'testing--fixtures--gdp-growth' },
  { name: 'stacked-column', slug: 'testing--fixtures--energy-mix' },
  // Design refresh (plan 25). The cards collapse only happens under 400px, so
  // this viewport is the only place it can be pinned; the KPI tile is here
  // because a dashboard tile is read on a phone more often than on a desktop.
  { name: 'table-cards', slug: 'testing--fixtures-tables--cards-mobile' },
  { name: 'dashboard-kpi-tile', slug: 'testing--fixtures-dashboards--kpi-tile' },
];

for (const story of stories) {
  test(`visual mobile: ${story.name}`, async ({ page }) => {
    await captureStory(page, story.slug, `${story.name}-mobile.png`);
  });
}

test.describe('flow map at 375px', () => {
  test.use({ viewport: { width: 375, height: 844 } });

  test('visual mobile: interstate-migration-flows', async ({ page }) => {
    await captureStory(page, 'maps--flow-lines', 'interstate-migration-flows-mobile.png');
  });
});

test.describe('race at 360px', () => {
  test.use({ viewport: { width: 360, height: 844 } });

  test('visual mobile: race-bar-mid', async ({ page }) => {
    await captureStory(page, 'testing--race--bar-mid', 'race-bar-mid-mobile.png');
  });

  test('visual mobile: race-table-end', async ({ page }) => {
    await captureStory(page, 'testing--race--table-end', 'race-table-end-mobile.png');
  });
});
