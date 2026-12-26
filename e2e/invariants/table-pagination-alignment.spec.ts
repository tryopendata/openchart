/**
 * The pagination row's text starts where the first column's does, and its last button ends
 * where the last column's content does, at every density and in the compact layouts.
 */

import { expect, test } from '@playwright/test';
import type * as Vanilla from '../../packages/vanilla/src';

const layouts = [
  { name: 'regular', width: 600, spec: {} },
  { name: 'condensed', width: 600, spec: { density: 'condensed' } },
  { name: 'relaxed', width: 600, spec: { density: 'relaxed' } },
  { name: 'cards', width: 340, spec: { mobileLayout: 'cards' } },
  { name: 'priority', width: 340, spec: { mobileLayout: 'priority' } },
];

for (const { name, width, spec } of layouts) {
  test(`pagination lines up with the cells (${name})`, async ({ page }) => {
    await page.goto('/?story=testing--fixtures--theme-chrome&mode=preview');
    const result = await page.evaluate(
      async ({ url, width, spec }) => {
        const { createTable } = (await import(url)) as typeof Vanilla;
        const host = document.createElement('div');
        host.style.width = `${width}px`;
        document.body.replaceChildren(host);
        const table = createTable(
          host,
          {
            type: 'table',
            animation: false,
            columns: [
              { key: 'a', label: 'State' },
              { key: 'v', label: 'Value' },
            ],
            data: Array.from({ length: 51 }, (_, i) => ({ a: `S${i}`, v: i })),
            pagination: { pageSize: 5 },
            ...spec,
          } as never,
          { autoResize: false },
        );
        await document.fonts.ready;
        const box = (selector: string) => {
          const element = host.querySelector(selector)!;
          const range = document.createRange();
          range.selectNodeContents(element);
          return range.getBoundingClientRect();
        };
        // The box that pads the last value: its cell, or the whole row once rows become cards.
        const row = host.querySelector<HTMLElement>('tbody tr')!;
        const cells = [...row.children].filter((cell) => cell.getBoundingClientRect().width > 0);
        const last = getComputedStyle(row).display === 'grid' ? row : cells.at(-1)!;
        const measured = {
          classes: host.querySelector('.oc-table-wrapper')!.className,
          infoLeft: box('.oc-table-pagination-info').left,
          cellLeft: box('tbody tr:first-child td:first-child').left,
          nextRight: host
            .querySelector('.oc-table-pagination-btns button:last-child')!
            .getBoundingClientRect().right,
          cellRight: last.getBoundingClientRect().right - parseFloat(getComputedStyle(last).paddingRight),
        };
        table.destroy();
        return measured;
      },
      { url: `/@fs${process.cwd()}/packages/vanilla/src/index.ts`, width, spec },
    );
    expect(result.classes).toContain(`oc-table--${name}`);
    expect(result.infoLeft).toBeCloseTo(result.cellLeft, 0);
    expect(result.nextRight).toBeCloseTo(result.cellRight, 0);
  });
}
