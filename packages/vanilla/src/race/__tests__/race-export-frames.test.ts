import type { RaceSpec } from '@opendata-ai/openchart-core';
import { layoutRace, prepareRace, raceGeometryAt } from '@opendata-ai/openchart-engine';
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import * as svgExport from '../../export';
import type { GIFExportOptions } from '../../export-gif';
import type { encodeSVGFrames } from '../../gif-frame-encoder';
import { createRace, type RaceInstance } from '../../race-mount';
import { injectThemeStyleBlock } from '../../theme-style-block';
import { RACE_RENDERERS } from '../renderers';
import {
  applyPalette,
  backgrounds,
  cssRules,
  encoder,
  frameDelays,
  frames,
  host,
  mount,
  options,
  quantize,
  raceRules,
  spec,
  tokenRules,
  useRaceExport,
} from './race-export.test-support';
import { drawnStandings } from './race-standings.test-support';

vi.mock('gifenc', async () => {
  const fake = await import('./race-export.test-support');
  return {
    GIFEncoder: () => fake.encoder,
    quantize: fake.quantize,
    applyPalette: fake.applyPalette,
  };
});

let race: RaceInstance | undefined;
useRaceExport(() => {
  race?.destroy();
  race = undefined;
});

/** A rasterized frame as a detached viewer computes it: its own markup and styles alone. */
function detachedView(frame: SVGSVGElement) {
  const viewer = document.createElement('iframe');
  host.append(viewer);
  const doc = viewer.contentDocument;
  const win = viewer.contentWindow;
  if (!doc || !win) throw new Error('Expected a viewer document');
  const root = doc.importNode(frame, true);
  doc.body.append(root);
  return {
    style(selector: string, property: string): string {
      const element = root.matches(selector) ? root : root.querySelector(selector);
      if (!element) throw new Error(`Expected ${selector} in the frame`);
      return win.getComputedStyle(element).getPropertyValue(property);
    },
  };
}

describe('race GIF export', () => {
  it('reads the finished encoder bytes through its view', async () => {
    const blob = await mount().export('gif', { fps: 1 });
    expect(await blob.text()).toBe('GIF89a');
    expect(encoder.bytesView).toHaveBeenCalled();
    expect(encoder.bytes).not.toHaveBeenCalled();
  });

  it('rasterizes race frames at their CSS size', async () => {
    await mount().export('gif', { fps: 2 });
    const calls = vi.mocked(svgExport.rasterizeSVGToCanvas).mock.calls;
    expect(
      calls
        .filter(([, , height]) => height === options.height)
        .map(([, width, height, dpi]) => [width, height, dpi]),
    ).toEqual(Array(4).fill([options.width, options.height, 1]));
  });

  it('samples each frame at the elapsed GIF delay', async () => {
    await mount().export('gif', { fps: 12 });
    const model = prepareRace(spec, {});
    const layout = layoutRace(model, options);
    const delays = frameDelays();
    expect(delays.slice(0, 3)).toEqual([80, 90, 80]);
    let elapsed = 0;
    for (const [index, delay] of delays.entries()) {
      const geometry = raceGeometryAt(model, layout, elapsed / 500);
      if (geometry.mark !== 'bar') throw new Error('Expected bar geometry');
      for (const row of geometry.rows) {
        const bar = frames[index + 1].querySelector(`[data-key="${row.key}"] rect`);
        expect(Number(bar?.getAttribute('width'))).toBeCloseTo(row.bar.width, 2);
      }
      elapsed += delay ?? 0;
    }
  });

  it('shares the theme selector between race and chart exports', () => {
    const { theme } = layoutRace(prepareRace(spec, {}), options);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.classList.add('oc-race');
    injectThemeStyleBlock(svg, theme);
    const block = () => svg.querySelector('style[data-oc-theme]')?.textContent;
    const raceBlock = block();
    expect(raceBlock).toMatch(
      /^svg\.oc-chart, svg\.oc-map, svg\.oc-tilemap, svg\.oc-barlist, svg\.oc-race \{/,
    );
    svg.classList.replace('oc-race', 'oc-chart');
    injectThemeStyleBlock(svg, theme);
    expect(block()).toBe(raceBlock);
  });

  it('draws every raster declaration in race.css in the detached frame as the live race does', async () => {
    const stylesheet = document.createElement('style');
    stylesheet.textContent = `${tokenRules}
      ${raceRules}
      .oc-race-root {
        --oc-gridline: #123456;
        --oc-text-muted: #234567;
        --oc-text: #345678;
        --oc-text-faint: #456789;
        --oc-source-size: 12px;
        --oc-body-size: 13px;
      }
    `;
    document.head.append(stylesheet);
    try {
      const expected = cssRules(raceRules).flatMap(({ selectorText, style }) =>
        selectorText
          .split(',')
          .map((selector) => selector.trim())
          .filter(
            (selector) =>
              selector === '.oc-race' ||
              /\.oc-race-(axis|rows?|period|summary|line-)/.test(selector),
          )
          .flatMap((selector) =>
            Array.from(style)
              .filter((property) => property !== 'will-change')
              .map((property) => ({ selector, property })),
          ),
      );
      expect(expected.length).toBeGreaterThan(8);
      const checked = new Set<(typeof expected)[number]>();
      for (const mark of ['bar', 'line'] as const) {
        const instance = mount({ ...spec, mark, race: { ...spec.race, summary: 'sum' } });
        const firstFrame = frames.length + 1;
        const live = host.querySelector('svg.oc-race');
        if (!live) throw new Error('Expected a live race SVG');
        await instance.export('gif', { fps: 1 });
        const view = detachedView(frames[firstFrame]);
        for (const declaration of expected) {
          const { selector, property } = declaration;
          const sample = live.matches(selector) ? live : live.querySelector(selector);
          if (!sample) continue;
          const value = getComputedStyle(sample).getPropertyValue(property);
          expect(value, `${selector} ${property}`).toBeTruthy();
          expect(view.style(selector, property), `${selector} ${property}`).toBe(value);
          checked.add(declaration);
        }
        expect(
          frames[firstFrame].querySelector('.oc-race-period')?.hasAttribute('font-weight') ?? false,
        ).toBe(false);
        instance.destroy();
      }
      expect([...checked]).toEqual(expect.arrayContaining(expected));
    } finally {
      stylesheet.remove();
    }
  });

  describe('with a publisher restyle no render has committed', () => {
    // Library CSS on the page, as a publisher loads it.
    let library: HTMLStyleElement;
    beforeEach(() => {
      library = document.createElement('style');
      library.textContent = `${tokenRules}\n${raceRules}`;
      document.head.append(library);
    });
    afterEach(() => library.remove());

    /** Restyle the race's roles and host tokens on the page after the race rendered. */
    function restyleRace() {
      const sheet = document.createElement('style');
      sheet.textContent = `
        .oc-race-root { --oc-text: #246802; --oc-text-faint: #246802; --oc-body-size: 31px; }
        .oc-race, .oc-race * {
          font-size: 31px; font-weight: 900; letter-spacing: 7px; opacity: 0.3;
          fill: #246802; stroke: #246802; font-family: Pending;
        }
        .oc-race-period { font-weight: 800; }
      `;
      document.head.append(sheet);
      return () => sheet.remove();
    }

    /** The settled final frame's markup, and the detached view of it. */
    async function exportFinalFrame(instance: RaceInstance) {
      await instance.export('gif', { fps: 1 });
      const frame = frames.at(-1);
      if (!frame) throw new Error('Expected a rasterized frame');
      return { markup: new XMLSerializer().serializeToString(frame), view: detachedView(frame) };
    }

    it.each([
      ['light', 'off', undefined],
      ['dark', 'force', undefined],
      ['explicitly themed', 'off', { colors: { text: '#abcdef' } }],
    ] as const)('leaves a %s race GIF as the race committed it', async (_name, darkMode, theme) => {
      const instance = createRace(host, spec, { autoResize: false, darkMode, theme });
      race = instance;
      const committed = await exportFinalFrame(instance);
      const restore = restyleRace();
      try {
        const restyled = await exportFinalFrame(instance);
        expect(restyled.markup).toBe(committed.markup);
        expect(restyled.markup).not.toMatch(
          /#246802|31px|font-weight: [89]00|letter-spacing: 7px|opacity: 0\.3|Pending/,
        );
      } finally {
        restore();
      }
      // The race's own ink, in the theme the mount resolved.
      const { theme: resolved } = layoutRace(prepareRace(spec, {}), {
        ...options,
        theme,
        darkMode: darkMode === 'force',
      });
      const { view } = committed;
      expect(view.style('.oc-race-rows text', 'fill')).toBe(
        theme?.colors.text ?? resolved.colors.text,
      );
      expect(view.style('.oc-race-rows text', 'font-size')).toBe(`${resolved.fonts.sizes.body}px`);
      expect(view.style('.oc-race-period', 'fill')).toBe(resolved.colors.neutral.faint);
      expect(view.style('.oc-race-period', 'font-weight')).toBe('600');
      expect(view.style('.oc-race-axis line', 'stroke')).toBe(resolved.colors.gridline);
      expect(view.style('.oc-race-axis text', 'fill')).toBe(resolved.colors.axis);
    });
  });

  it('uses the selected mounted renderer throughout export', async () => {
    const instance = mount();
    const bar = RACE_RENDERERS.bar;
    delete RACE_RENDERERS.bar;
    try {
      await instance.export('gif', { fps: 1 });
      expect(frames[1].querySelector('.oc-race-period')?.textContent).toBe('2022');
    } finally {
      RACE_RENDERERS.bar = bar;
    }
  });

  it('types only the encoder settings read by the shared encoder', () => {
    expectTypeOf<Parameters<typeof encodeSVGFrames>[1]>().toEqualTypeOf<
      Pick<GIFExportOptions, 'dpi' | 'loop' | 'backgroundColor' | 'theme'> | undefined
    >();
  });

  it('plays the resolved step duration at 25 fps and holds the final frame for 1.5 seconds', async () => {
    const gif = await mount().export('gif');
    expect(gif.type).toBe('image/gif');
    expect(await gif.text()).toBe('GIF89a');
    expect(frameDelays()).toEqual([...Array(25).fill(40), 1500]);
    expect(frames).toHaveLength(27); // Palette source plus all encoded frames.
    expect(frames[0].querySelector('.oc-race-period')?.textContent).toBe('2024');
    expect(frames[1].querySelector('.oc-race-period')?.textContent).toBe('2022');
    expect(frames.at(-1)?.querySelector('.oc-race-period')?.textContent).toBe('2024');
    expect(quantize).toHaveBeenCalledTimes(1);
    for (const [, palette] of applyPalette.mock.calls)
      expect(palette).toBe(quantize.mock.results[0].value);
  });

  it.each([
    { duration: 1000, fps: 60, delays: Array(50).fill(20) },
    { duration: 900_000, fps: 0.001, delays: [450_000, 450_000] },
    { duration: 5, fps: 25, delays: [20] },
  ])('uses playable GIF delay fields for $duration ms at $fps fps', async ({
    duration,
    fps,
    delays,
  }) => {
    await mount({ ...spec, race: { ...spec.race, duration, step: undefined } }).export('gif', {
      fps,
    });
    expect(frameDelays()).toEqual([...delays, 1500]);
    expect(frames[1].querySelector('.oc-race-period')?.textContent).toBe('2022');
    expect(frames.at(-1)?.querySelector('.oc-race-period')?.textContent).toBe('2024');
  });

  it('rejects a duration beyond the GIF frame and delay limits', async () => {
    await expect(
      mount({ ...spec, race: { ...spec.race, duration: 800_000_000, step: undefined } }).export(
        'gif',
      ),
    ).rejects.toThrow(/duration.*GIF/i);
    expect(frames).toHaveLength(0);
  });

  it('keeps a departing leader color in the shared palette without writing local color tables', async () => {
    const candidate: RaceSpec = {
      ...spec,
      race: { ...spec.race, top: 1 },
      theme: { colors: { categorical: ['#ff0000', '#00ff00'] } },
    };
    await mount(candidate).export('gif', { fps: 2 });
    expect(frames[0].querySelector('.oc-race-rows rect')?.getAttribute('fill')).toBe('#00ff00');
    expect(frames[1].querySelector('.oc-race-rows rect')?.getAttribute('fill')).toBe('#ff0000');
    const [first, ...rest] = encoder.writeFrame.mock.calls.map(([, , , frame]) => frame?.palette);
    expect(first).toEqual(
      expect.arrayContaining([
        [255, 0, 0],
        [0, 255, 0],
      ]),
    );
    expect(rest).toEqual([undefined, undefined]);
    for (const [, palette] of applyPalette.mock.calls) expect(palette).toEqual(first?.slice(0, -1));
  });

  it('fills a transparent host token with the dark theme surface', async () => {
    race = createRace(host, spec, { autoResize: false, darkMode: 'force' });
    host.querySelector('svg')?.style.setProperty('--oc-bg', 'transparent');
    await race.export('gif', { fps: 2 });
    const model = prepareRace(spec, {});
    const expected = layoutRace(model, { ...options, darkMode: true }).theme.colors.neutral.surface;
    expect(backgrounds).toContain(expected);
    expect(backgrounds).not.toContain('transparent');
  });

  it('rejects unsupported formats from JavaScript', async () => {
    const instance = mount();
    await expect(Reflect.apply(instance.export, instance, ['png'])).rejects.toThrow(
      'Race export supports "gif" only, received "png".',
    );
    expect(frames).toHaveLength(0);
  });

  it('exports races mounted into an iframe document', async () => {
    const frame = document.createElement('iframe');
    host.append(frame);
    const iframeHost = frame.contentDocument?.body;
    if (!iframeHost) throw new Error('Expected an iframe document');
    race = createRace(iframeHost, spec, { autoResize: false });
    expect((await race.export('gif', { fps: 2 })).type).toBe('image/gif');
    expect(frames[1].querySelector('.oc-race-period')?.textContent).toBe('2022');
  });

  it('reduces the sampling rate to fit the complete timeline and end hold into 1200 frames', async () => {
    const duration = 47_960;
    await mount({ ...spec, race: { ...spec.race, duration, step: undefined } }).export('gif', {
      fps: 50,
    });
    expect(frameDelays()).toEqual([...Array(1199).fill(40), 1500]);
    expect(frames.at(-2)?.querySelector('.oc-race-period')?.textContent).toBe('2023');
    expect(frames.at(-1)?.querySelector('.oc-race-period')?.textContent).toBe('2024');
    const model = prepareRace(spec, {});
    const geometry = raceGeometryAt(model, layoutRace(model, options), (1198 / 1199) * 2);
    if (geometry.mark !== 'bar') throw new Error('Expected bar geometry');
    const lastMovingBar = frames.at(-2)?.querySelector('[data-key="A"] rect');
    const expectedWidth = geometry.rows.find((row) => row.key === 'A')?.bar.width;
    expect(Number(lastMovingBar?.getAttribute('width'))).toBeCloseTo(expectedWidth ?? NaN, 2);
  }, 20_000);

  // Draws 1200 frames; the default 5s budget fails under full-suite load.

  it.each([
    [false, -1],
    [true, 0],
  ])('writes GIF repeat %s as %s', async (loop, repeat) => {
    await mount({ ...spec, race: { ...spec.race, loop } }).export('gif', { fps: 2 });
    expect(encoder.writeFrame.mock.calls.map(([, , , frame]) => frame?.repeat)).toEqual([
      repeat,
      undefined,
      undefined,
    ]);
  });

  it('draws bar geometry with chrome, theme and no HTML controls in the frame', async () => {
    const themed: RaceSpec = { ...spec, theme: { colors: { background: '#101418' } } };
    await mount(themed).export('gif', { fps: 4 });
    const model = prepareRace(themed, {});
    const layout = layoutRace(model, options);
    expect(backgrounds).toEqual(Array(6).fill('#101418'));
    for (const [index, t] of [0, 0.5, 1, 1.5, 2].entries()) {
      const frame = frames[index + 1];
      const geometry = raceGeometryAt(model, layout, t);
      if (geometry.mark !== 'bar') throw new Error('Expected bar geometry');
      expect(frame.querySelector('.oc-title')?.textContent).toBe('Annual standings');
      expect(frame.querySelector('style[data-oc-theme]')?.textContent).toContain('.oc-title');
      expect(frame.querySelector('button, input, .oc-race-controls-slot')).toBeNull();
      expect(
        Array.from(frame.querySelectorAll('.oc-race-axis text'), (tick) => tick.textContent).sort(),
      ).toEqual(geometry.ticks.map((tick) => tick.label).sort());
      for (const tick of geometry.ticks) {
        const label = Array.from(frame.querySelectorAll('.oc-race-axis text')).find(
          (element) => element.textContent === tick.label,
        );
        expect(Number(label?.previousElementSibling?.getAttribute('x1'))).toBeCloseTo(
          tick.position,
          2,
        );
        expect(label?.parentElement?.hasAttribute('opacity')).toBe(false);
        expect(label?.hasAttribute('opacity')).toBe(false);
        expect(Number(label?.previousElementSibling?.getAttribute('opacity'))).toBeCloseTo(
          tick.opacity,
          2,
        );
      }
      expect(frame.querySelector('.oc-race-period')?.textContent).toBe(geometry.period?.text);
      const rows = Array.from(
        frame.querySelectorAll('.oc-race-rows [data-key]:not([display="none"])'),
      );
      expect(rows.map((row) => row.getAttribute('data-key'))).toEqual(
        geometry.rows.map((row) => row.key),
      );
      for (const [rowIndex, row] of rows.entries()) {
        const rect = row.querySelector('rect');
        const expected = geometry.rows[rowIndex];
        expect(rect?.getAttribute('fill')).toBe(expected.color);
        expect(Number(row.getAttribute('opacity'))).toBeCloseTo(expected.opacity, 2);
        expect(Array.from(row.querySelectorAll('text'), (text) => text.textContent)).toEqual([
          expected.name.text,
          expected.value.text,
        ]);
        for (const attr of ['x', 'y', 'width', 'height'] as const) {
          expect(Number(rect?.getAttribute(attr))).toBeCloseTo(expected.bar[attr], 2);
        }
      }
    }
    // The engine geometry above is the parity oracle; the standings come from the data itself.
    expect(drawnStandings(frames[1])).toEqual([
      ['A', '40'],
      ['B', '10'],
    ]);
    expect(drawnStandings(frames[5])).toEqual([
      ['B', '100'],
      ['A', '80'],
    ]);
  });

  it('embeds the mounted period label font in every rasterized frame', async () => {
    const fetchFont = vi.spyOn(globalThis, 'fetch');
    const stylesheet = document.createElement('style');
    stylesheet.textContent = `${raceRules}\n@font-face {
      font-family: 'RaceFont'; font-weight: 600;
      src: url('data:font/woff2;name=fixture.woff2;base64,AQID') format('woff2');
    }`;
    document.head.append(stylesheet);
    try {
      // The title draws at another weight and the watermark is off, so only the period label
      // uses the 600 face.
      const theme = {
        fonts: { family: 'RaceFont, sans-serif' },
        chrome: { title: { fontWeight: 700 } },
      };
      race = createRace(host, { ...spec, theme }, { autoResize: false, watermark: false });
      await race.export('gif', { fps: 2 });
      expect(frames).toHaveLength(4);
      expect(fetchFont).not.toHaveBeenCalled();
      for (const frame of frames) {
        expect(frame.querySelector('defs > style')?.textContent).toContain(
          'data:font/woff2;name=fixture.woff2;base64,AQID',
        );
      }
    } finally {
      stylesheet.remove();
    }
  });

  it('draws line geometry from the start after swapping a mounted bar race to line', async () => {
    const instance = mount();
    instance.seek(1.25);
    const line: RaceSpec = {
      ...spec,
      mark: 'line',
      data: [
        ...spec.data,
        { name: 'C', year: 2023, value: 300 },
        { name: 'C', year: 2024, value: 400 },
      ],
    };
    instance.update(line);
    await instance.export('gif', { fps: 4 });
    const model = prepareRace(line, {});
    const layout = layoutRace(model, options);
    for (const [index, t] of [0, 0.5, 1, 1.5, 2].entries()) {
      const geometry = raceGeometryAt(model, layout, t);
      if (geometry.mark !== 'line') throw new Error('Expected line geometry');
      const frame = frames[index + 1];
      const paths = Array.from(frame.querySelectorAll('path[data-key]'));
      const labels = Array.from(frame.querySelectorAll('.oc-race-line-labels > text'));
      expect(paths).toHaveLength(geometry.series.length);
      expect(labels).toHaveLength(paths.length);
      if (index === 0) {
        expect(paths.map((element) => element.getAttribute('data-key'))).toEqual(
          geometry.series.map((series) => series.key),
        );
      }
      for (const [selector, ticks, position] of [
        ['.oc-race-axis > g:first-child text', geometry.yTicks, 'y'],
        ['.oc-race-axis > g:last-child text', geometry.xTicks, 'x'],
      ] as const) {
        const actual = Array.from(frame.querySelectorAll(selector), (tick) => [
          tick.textContent,
          Number(
            position === 'y'
              ? tick.previousElementSibling?.getAttribute('y1')
              : tick.getAttribute('x'),
          ),
        ]);
        expect(actual).toEqual(
          expect.arrayContaining(
            ticks.map((tick) => [tick.label, Number(tick.position.toFixed(2))]),
          ),
        );
        expect(actual).toHaveLength(ticks.length);
      }
      for (const { key, points, color, opacity, endLabel } of geometry.series) {
        const seriesIndex = paths.findIndex((element) => element.getAttribute('data-key') === key);
        const path = paths[seriesIndex];
        expect(path?.getAttribute('stroke')).toBe(color);
        expect(Number(path?.getAttribute('opacity'))).toBeCloseTo(opacity, 2);
        const commands = points.map((point, position) =>
          point
            ? `${points[position - 1] ? 'L' : 'M'}${point.x.toFixed(2)},${point.y.toFixed(2)}`
            : '',
        );
        expect(path?.getAttribute('d')).toBe(commands.join(''));
        const label = labels[seriesIndex];
        expect(label?.textContent).toBe([endLabel.text, endLabel.value].filter(Boolean).join(' '));
        expect(Number(label?.getAttribute('x'))).toBeCloseTo(endLabel.x, 2);
        expect(Number(label?.getAttribute('y'))).toBeCloseTo(endLabel.y, 2);
        expect(Number(label?.getAttribute('opacity'))).toBeCloseTo(endLabel.opacity ?? opacity, 2);
      }
    }
  });

  it('rejects GIF export for a mounted table before encoding frames', async () => {
    const instance = mount({ ...spec, mark: 'table' });
    expect(host.querySelector('.oc-race-table table')).toBeTruthy();
    await expect(instance.export('gif')).rejects.toThrow(
      new Error('GIF export supports the bar and line marks'),
    );
    expect(frames).toHaveLength(0);
    expect(encoder.writeFrame).not.toHaveBeenCalled();
  });
});
