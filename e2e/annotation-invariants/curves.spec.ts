/** Check the rendered bends, callout gaps and exported geometry across themes and viewports. */
import type { ChartLayout } from '@opendata-ai/openchart-core';
import { expect, test } from '@playwright/test';
import { settleEntrances } from '../settle';

for (const width of [320, 390, 768, 1280])
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`${width} ${colorScheme}: bend and arrow matrix stays within the figure`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      await page.goto('/?story=features--annotation-curves&mode=preview');
      const charts = page.getByTestId('annotation-curve');
      await expect(charts).toHaveCount(10);
      await settleEntrances(page);
      for (const chart of await charts.all()) {
        await expect(chart).toHaveAttribute('data-oc-fonts-state', 'ready');
        if (colorScheme === 'dark') await expect(chart).toHaveClass(/oc-dark/);
        else await expect(chart).not.toHaveClass(/oc-dark/);
        await expect(chart.locator('.oc-annotation-label')).toBeVisible();
        await chart.dispatchEvent('fixture-layout');
        const layout: ChartLayout = JSON.parse((await chart.getAttribute('data-layout'))!);
        const annotation = layout.annotations[0];
        const bounds = annotation.bounds!;
        const connector = annotation.label!.connector!;
        // The matrix places a one-line subtitle above and left of the data point.
        const subtitle = annotation.subtitle!;
        const origin = {
          x: expect.closeTo(bounds.x + bounds.width + 6, 3),
          y: expect.closeTo(subtitle.y - 0.35 * subtitle.style.fontSize, 3),
        };
        expect(connector.exit).toBe('horizontal');
        expect(connector.from).toMatchObject(origin);
        const gapToPoint = Math.hypot(
          connector.to.x - connector.endpoint!.x,
          connector.to.y - connector.endpoint!.y,
        );
        const markerRadius = annotation.dot
          ? annotation.dot.radius + annotation.dot.strokeWidth / 2
          : 0;
        const expectedGap = connector.arrow
          ? Math.max(markerRadius + 2, 2)
          : Math.max(markerRadius + 3, 4);
        expect(gapToPoint).toBeCloseTo(expectedGap, 7);
        expect(bounds.x).toBeGreaterThanOrEqual(-1);
        expect(bounds.y).toBeGreaterThanOrEqual(-1);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(layout.dimensions.width + 1);
        expect(bounds.y + bounds.height).toBeLessThanOrEqual(layout.dimensions.height + 1);
        const geometry = await chart.evaluate((host) => {
          const svg = host.querySelector('svg')!;
          const path = svg.querySelector<SVGPathElement>('path.oc-annotation-connector')!;
          const start = path.getPointAtLength(0);
          return {
            start: { x: start.x, y: start.y },
            height: svg.getBoundingClientRect().height,
            path: path.getAttribute('d'),
            inline: host.querySelectorAll('.oc-annotation-label').length,
            notes: host.querySelectorAll('.oc-annotation-footnote-marker').length,
          };
        });
        expect(geometry.start).toEqual(origin);
        expect(geometry.height).toBeCloseTo(layout.dimensions.height, 1);
        expect(geometry.path).toContain(' Q ');
        expect(geometry.path).not.toMatch(/NaN|Infinity/);
        // One eligible callout per matrix panel; no possible pairwise overlap.
        expect(geometry.inline + geometry.notes).toBe(1);
        await chart.dispatchEvent('fixture-export');
        expect(
          await chart.evaluate((host) => {
            const exported = new DOMParser().parseFromString(host.dataset.export!, 'image/svg+xml');
            return [
              '.oc-annotation-connector',
              '.oc-annotation-arrowhead',
              '.oc-annotation-dot',
            ].every((selector) => {
              const attrs = (el: Element | null) =>
                el && [...el.attributes].map((a) => [a.name, a.value]).sort();
              return (
                JSON.stringify(attrs(host.querySelector(selector))) ===
                JSON.stringify(attrs(exported.querySelector(selector)))
              );
            });
          }),
        ).toBe(true);
      }
    });
  }
