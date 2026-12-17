import type { ChartSpec } from '@opendata-ai/openchart-core';
import { expect, test } from '@playwright/test';
import type { createChart as mountChart } from '../../packages/vanilla/src/mount';

const fixture = '/?story=testing--selection-and-placement--selection-and-placement&mode=preview';
const moduleUrl = `/@fs${process.cwd()}/packages/vanilla/src/mount.ts`;
const ordinary = [
  ['select', { type: 'series', series: null, path: '/mark' }],
  ['mark', { branch: 'Central', visits: 8700 }],
];

for (const change of ['initial', 'resize', 'update'] as const) {
  test(`placement owns native clicks over a bar and blank space after ${change} render`, async ({
    page,
  }) => {
    await page.goto(fixture);
    await expect(page.locator('.oc-chart')).toBeVisible();
    const mounted = await page.evaluateHandle(async (url) => {
      const { createChart }: { createChart: typeof mountChart } = await import(url);
      const host = document.createElement('div');
      host.style.cssText = 'width:768px;height:480px';
      document.body.replaceChildren(host);
      const events: unknown[] = [];
      const spec: ChartSpec = {
        mark: 'bar',
        animation: false,
        data: [
          { branch: 'Lake', visits: 3200 },
          { branch: 'Central', visits: 8700 },
        ],
        encoding: {
          x: { field: 'visits', type: 'quantitative' },
          y: { field: 'branch', type: 'nominal' },
        },
      };
      const chart = createChart(host, spec, {
        interaction: 'edit',
        autoResize: false,
        onSelect: (ref) => events.push(['select', ref]),
        onDeselect: (ref) => events.push(['deselect', ref]),
        onEdit: (edit) => events.push(['edit', edit]),
        onMarkClick: (event) => events.push(['mark', event.datum]),
      });
      return { chart, spec, host, events };
    }, moduleUrl);
    try {
      const bar = async () =>
        page.locator('.oc-mark-rect').evaluateAll((nodes) => {
          const b = nodes
            .map((node) => node.getBoundingClientRect())
            .sort((a, b) => b.width - a.width)[0];
          return { x: b.x + b.width / 2, y: b.y + b.height / 2, blank: b.y - 12 };
        });
      const before = await bar();
      await page.mouse.click(before.x, before.y);
      expect(await mounted.evaluate(({ events }) => events.splice(0))).toEqual(ordinary);
      await mounted.evaluate(({ chart, spec, host }, action) => {
        chart.setPlacementTool({ type: 'text' });
        if (action === 'resize') {
          host.style.width = '640px';
          chart.resize();
        }
        if (action === 'update') chart.update({ ...spec, chrome: { title: 'Library visits' } });
      }, change);
      const { x, y, blank } = await bar();
      const editor = page.locator('textarea');
      await page.mouse.click(x, y);
      await expect(editor).toBeFocused();
      await page.keyboard.type('Discard');
      await page.keyboard.press('Escape');
      await expect(editor).toHaveCount(0);
      expect(
        await mounted.evaluate(({ events, chart }) => [events, chart.getPlacementTool()]),
      ).toEqual([[], { type: 'text' }]);
      for (const [top, text] of [
        [y, 'Hello'],
        [blank, 'Note'],
      ] as const) {
        if (top === blank)
          await mounted.evaluate(({ chart }) => chart.setPlacementTool({ type: 'text' }));
        await page.mouse.click(x, top);
        await expect(editor).toBeFocused();
        await page.keyboard.type(text);
        await page.keyboard.press('Enter');
        await expect(editor).toHaveCount(0);
        expect(
          await mounted.evaluate(({ events, chart }) => [
            events.splice(0),
            chart.getPlacementTool(),
          ]),
        ).toEqual([
          [
            [
              'edit',
              {
                ops: [
                  {
                    op: 'add',
                    path: '/annotations/-',
                    value: {
                      type: 'text',
                      x: expect.closeTo(4350, -2),
                      y: 'Central',
                      text,
                    },
                  },
                ],
              },
            ],
          ],
          null,
        ]);
      }
      await page.mouse.click(x, y);
      expect(await mounted.evaluate(({ events }) => events)).toEqual(ordinary);
    } finally {
      await mounted.evaluate(({ chart }) => chart.destroy());
    }
  });
}
