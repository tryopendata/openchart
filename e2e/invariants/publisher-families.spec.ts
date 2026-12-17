import { expect, test } from '@playwright/test';
import type * as Vanilla from '../../packages/vanilla/src';
import inputs from '../../scripts/verification/inputs.json';

const families = {
  'flow/graph-basic': 'createGraph',
  'flow/sankey-basic': 'createSankey',
  'maps/tile-basic': 'createTileMap',
  'comparison/barlist-groups': 'createBarList',
  'maps/choropleth-basic': 'createGeoMap',
  'change-over-time/race': 'createRace',
} as const;

for (const [id, factory] of Object.entries(families)) {
  test(`${id} follows its publisher through rejection, retry and theme removal`, async ({ page }) => {
    await page.goto('/?story=testing--fixtures--theme-chrome&mode=preview');
    await page.waitForSelector('[data-theme-chart] svg.oc-chart');
    await page.addStyleTag({ content: `
      .newsroom {
        --oc-title-size: 25px;
        --oc-text: #193646;
        --oc-font-family: Arial, sans-serif;
      }
      .newsroom.evening {
        --oc-title-size: 30px;
        --oc-text: #802040;
      }
    ` });
    const source = inputs.find(row => row.id === id)!.spec;
    const mount = await page.evaluateHandle(async ({ url, source, factory }) => {
      const api: typeof Vanilla = await import(url);
      const section = document.createElement('section');
      section.className = 'newsroom';
      const host = document.createElement('div');
      host.style.cssText = 'width: 680px; height: 480px';
      section.append(host);
      document.body.append(section);
      const spec = {
        ...source, animation: false, chrome: { title: 'Morning' },
        ...('race' in source ? { race: { ...source.race, autoplay: false } } : {}),
      };
      const view = api[factory](host, spec as never, { autoResize: false, darkMode: 'off' });
      const read = () => {
        const title = host.querySelector('.oc-title')!;
        const paint = getComputedStyle(title);
        return [title.textContent?.trim(), paint.fontSize, paint.fontFamily,
          title instanceof SVGElement ? paint.fill : paint.color];
      };
      return { read, spec, view, section, host };
    }, { url: `/@fs${process.cwd()}/packages/vanilla/src/index.ts`, source, factory });
    const read = () => mount.evaluate(({read}) => read());
    const morning = ['Morning', '25px', 'Arial, sans-serif', 'rgb(25, 54, 70)'];
    const evening = ['Morning', '30px', 'Arial, sans-serif', 'rgb(128, 32, 64)'];
    expect(await read()).toEqual(morning);
    await mount.evaluate(({section}) => section.classList.add('evening'));
    await expect.poll(read).toEqual(evening);
    const appearance = { theme: { chrome: { title: { fontSize: 32 } } } };
    await expect(mount.evaluate(({view, spec}, appearance) =>
      view.update({ ...spec, locale: 5 } as never, { appearance }), appearance)).rejects.toThrow(/\/locale/);
    expect(await read()).toEqual(evening);
    await mount.evaluate(({view, spec}, appearance) =>
      view.update({ ...spec, chrome: { title: 'Latest' } } as never, { appearance }), appearance);
    expect(await read()).toEqual(['Latest', '32px', ...evening.slice(2)]);
    await mount.evaluate(({view}) => view.setTheme({}));
    expect(await read()).toEqual(['Latest', ...evening.slice(1)]);
    expect(await mount.evaluate(({view, host}) => {
      view.destroy();
      return [host.querySelector('.oc-title'), host.style.getPropertyValue('--oc-title-size')];
    })).toEqual([null, '']);
  });
}
