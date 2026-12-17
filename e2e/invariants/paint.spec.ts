/**
 * Authored paint expressions resolved by the browser in a mount's publisher
 * scope, through a direct import of theme/paint.ts and a live chart: publisher
 * variables, currentColor, modern colors and mixes become concrete sRGB, page
 * rules on descendants cannot leak in, the host is never changed, probes are
 * bounded, and a change to a variable outside the theme roles repaints.
 */
import { expect, type Page, test } from '@playwright/test';
import type * as Host from '../../packages/vanilla/src/theme/host';
import type * as Paint from '../../packages/vanilla/src/theme/paint';
import type * as Vanilla from '../../packages/vanilla/src';

const source = (file: string) => `/@fs${process.cwd()}/packages/vanilla/src/${file}`;

const PUBLISHER_CSS = `
  .paint-pub {
    --brand: oklch(60% 0.15 250);
    --accent: #ffffff;
    --ink: var(--missing);
    --size: 12px;
    --cur: currentColor;
    /* Odd channels, so a 50% mix with white lands on whole numbers. */
    --oc-text: #173949;
    color: rgb(10, 20, 30);
  }
  .paint-pub[data-edition="evening"] { --brand: #98132a; }
  /* Page rules aimed at descendants must not reach the probe. */
  .paint-pub span {
    --brand: red !important;
    --ink: lime !important;
    color: lime !important;
    color-scheme: dark !important;
  }
`;

/** A publisher section holding an empty 480px host, with the paint and host modules loaded. */
async function publisherScope(page: Page) {
  await page.goto('/?story=testing--fixtures--theme-chrome&mode=preview');
  await page.waitForSelector('[data-theme-chart] svg.oc-chart');
  await page.addStyleTag({ content: PUBLISHER_CSS });
  return page.evaluateHandle(
    async ([paintUrl, hostUrl]) => {
      const { readPaint }: typeof Paint = await import(/* @vite-ignore */ paintUrl);
      const { readHostTheme }: typeof Host = await import(/* @vite-ignore */ hostUrl);
      const section = document.createElement('section');
      section.className = 'paint-pub';
      const host = document.createElement('div');
      host.style.width = '480px';
      section.append(host);
      document.body.append(section);
      /** The publisher sample the mount would take, outside any watched probe. */
      const sample = (darkMode?: 'force') => readHostTheme(host, darkMode);
      /** The annotation fills of a spec painted with `fills`, read in the host's scope. */
      const paint = (fills: string[], scope = sample()) => {
        const spec = {
          mark: 'bar',
          data: [{ x: 'A', y: 1 }],
          encoding: { x: { field: 'x', type: 'nominal' }, y: { field: 'y', type: 'quantitative' } },
          annotations: fills.map((fill) => ({ type: 'text', x: 'A', y: 1, text: 'T', fill })),
        };
        const result = readPaint(host, spec, undefined, scope);
        return {
          fills: result.spec.annotations.map((annotation) => annotation.fill),
          unresolved: result.unresolved.map(({ path }) => path),
          paintKey: result.paintKey,
          authoredKept: JSON.stringify(spec.annotations.map((a) => a.fill)) === JSON.stringify(fills),
        };
      };
      /** Mutations below the host during `action`, as added node names and changed attributes. */
      const watch = (action: () => void) => {
        const observer = new MutationObserver(() => {});
        observer.observe(host, { childList: true, attributes: true, subtree: true });
        const before = host.outerHTML;
        action();
        const records = observer.takeRecords();
        observer.disconnect();
        return {
          added: records.flatMap((record) => [...record.addedNodes].map((node) => node.nodeName)),
          attributes: records.filter((record) => record.type === 'attributes').length,
          unchanged: host.outerHTML === before,
        };
      };
      return { section, host, sample, paint, watch };
    },
    [source('theme/paint.ts'), source('theme/host.ts')],
  );
}

test('resolves publisher variables, currentColor and modern colors to sRGB in the host scope', async ({
  page,
}) => {
  const scope = await publisherScope(page);
  const result = await scope.evaluate(({ paint }) =>
    paint([
      'var(--brand)',
      'currentColor',
      'var(--cur)',
      'color-mix(in srgb, var(--accent) 50%, var(--oc-text))',
      'var(--ink, #224466)',
      'var(--size, #336699)',
      'var(--ink)',
      'var(--size)',
      'light-dark(#111111, var(--brand))',
      'oklch(50% 0 0)',
      'color-mix(in srgb, var(--oc-text) 50%, var(--oc-text))',
      'rgb(10 20 30 / 0.6)',
    ]),
  );
  expect(result).toEqual({
    fills: [
      '#2784d5',
      '#0a141e',
      '#0a141e',
      '#8b9ca4',
      '#224466',
      '#336699',
      'var(--ink)',
      'var(--size)',
      '#111111',
      '#636363',
      '#173949',
      'rgba(10, 20, 30, 0.6)',
    ],
    unresolved: ['/annotations/6/fill', '/annotations/7/fill'],
    paintKey: expect.any(String),
    authoredKept: true,
  });
});

test('follows the mount mode for light-dark(), not the page color scheme', async ({ page }) => {
  const scope = await publisherScope(page);
  const fills = await scope.evaluate(({ paint, sample }) => paint(['light-dark(#111111, var(--brand))'], sample('force')).fills);
  expect(fills).toEqual(['#2784d5']);
});

test('resolves light-dark publisher roles and authored paint in the same mount mode', async ({ page }) => {
  const scope = await publisherScope(page);
  const colors = await scope.evaluate(({ host, sample, paint }) => {
    const value = 'light-dark(#111111, #eeeeee)';
    host.style.setProperty('--oc-text', value);
    return [sample(), sample('force')].map((s) => [
      s.hostTheme['--oc-text'], ...paint([value], s).fills,
    ]);
  });
  expect(colors).toEqual([['#111111', '#111111'], ['#eeeeee', '#eeeeee']]);
});

test('leaves the host as it was and never probes unsafe text', async ({ page }) => {
  const scope = await publisherScope(page);
  const result = await scope.evaluate(({ paint, sample, watch }) => {
    const publisher = sample();
    let unsafe: ReturnType<typeof paint> | undefined;
    const unsafeWatch = watch(() => {
      unsafe = paint(['var(--brand); background: url(x)', 'var(--brand, red) </style>'], publisher);
    });
    const safeWatch = watch(() => paint(['var(--brand)', 'var(--brand)', 'currentColor'], publisher));
    return { unsafe, unsafeWatch, safeWatch };
  });
  expect(result.unsafe).toMatchObject({
    fills: ['var(--brand); background: url(x)', 'var(--brand, red) </style>'],
    unresolved: [],
  });
  expect(result.unsafeWatch).toEqual({ added: [], attributes: 0, unchanged: true });
  // One probe per distinct expression, each removed again.
  expect(result.safeWatch).toEqual({ added: ['SPAN', 'SPAN'], attributes: 0, unchanged: true });
});

test('bounds the probes one read makes', async ({ page }) => {
  const scope = await publisherScope(page);
  const result = await scope.evaluate(({ paint, sample, watch }) => {
    const publisher = sample();
    const many = Array.from({ length: 70 }, (_, index) => `var(--brand, rgb(${index} 0 0))`);
    let fills: string[] = [];
    const manyWatch = watch(() => {
      fills = paint(many, publisher).fills;
    });
    const long = `var(--brand, rgb(1 2 3${' '.repeat(520)}))`;
    const longWatch = watch(() => paint([long], publisher));
    return { probed: manyWatch.added.length, tail: fills.slice(62), long: longWatch.added };
  });
  expect(result).toEqual({
    probed: 64,
    tail: [
      '#2784d5',
      '#2784d5',
      'rgb(64 0 0)',
      'rgb(65 0 0)',
      'rgb(66 0 0)',
      'rgb(67 0 0)',
      'rgb(68 0 0)',
      'rgb(69 0 0)',
    ],
    long: [],
  });
});

test('a detached host resolves like a standalone file', async ({ page }) => {
  const scope = await publisherScope(page);
  const result = await scope.evaluate(({ section, paint }) => {
    section.remove();
    return paint(['var(--brand, #224466)', 'var(--brand)', 'currentColor']);
  });
  expect(result.fills).toEqual(['#224466', 'var(--brand)', 'currentColor']);
  expect(result.unresolved).toEqual(['/annotations/1/fill', '/annotations/2/fill']);
});

test('a publisher variable outside the theme roles changes the key and repaints a live chart', async ({
  page,
}) => {
  const scope = await publisherScope(page);
  const before = await scope.evaluate(({ paint, sample }) => ({
    ...paint(['var(--brand)']),
    hostTheme: JSON.stringify(sample().hostTheme),
  }));
  await scope.evaluate(({ section }) => {
    section.dataset.edition = 'evening';
  });
  const after = await scope.evaluate(({ paint, sample }) => ({
    ...paint(['var(--brand)']),
    hostTheme: JSON.stringify(sample().hostTheme),
  }));
  expect(after.fills).toEqual(['#98132a']);
  // The registered roles did not change, so only the paint key can notice.
  expect(after.hostTheme).toBe(before.hostTheme);
  expect(after.paintKey).not.toBe(before.paintKey);

  await scope.evaluate(({ section }) => {
    delete section.dataset.edition;
  });
  const fill = await scope.evaluateHandle(
    async ({ host }, url) => {
      const { createChart }: typeof Vanilla = await import(/* @vite-ignore */ url);
      createChart(
        host,
        {
          mark: 'bar',
          animation: false,
          data: [{ x: 'A', y: 1 }],
          encoding: {
            x: { field: 'x', type: 'nominal' },
            y: { field: 'y', type: 'quantitative' },
            color: { value: 'var(--brand)' },
          },
        },
        { autoResize: false },
      );
      return () => getComputedStyle(host.querySelector('.oc-mark-rect :is(rect, path)')!).fill;
    },
    source('index.ts'),
  );
  await expect.poll(() => fill.evaluate((read) => read())).toBe('rgb(39, 132, 213)');
  await scope.evaluate(({ section }) => {
    section.dataset.edition = 'evening';
  });
  await expect.poll(() => fill.evaluate((read) => read())).toBe('rgb(152, 19, 42)');
});
