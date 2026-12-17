import type { RaceSpec } from '@opendata-ai/openchart-core';
import * as engine from '@opendata-ai/openchart-engine';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { RACE_MARKS } from '../../../../engine/src/race/marks';
import { RACE_RENDERERS } from '../renderers';
import {
  button,
  frames,
  graphic,
  host,
  liveRegion,
  mount,
  resizeObservers,
  rowKeys,
  scrub,
  spec,
  stubFonts,
  svg,
  tick,
  useRaceHost,
} from './race-mount.test-support';

vi.mock('../renderers', async (importOriginal) => {
  const original = await importOriginal<typeof import('../renderers')>();
  return { ...original, RACE_RENDERERS: { ...original.RACE_RENDERERS } };
});

let width: number;
let height: number;
useRaceHost({
  read: () => [width, height],
  reset() {
    width = 0;
    height = 0;
  },
});

describe('createRace', () => {
  it('keeps the screen-reader table and live region mounted across a resize', () => {
    const chart = mount();
    chart.seek(1);
    const table = host.querySelector('table');
    const live = liveRegion();
    const description = graphic().getAttribute('aria-describedby') ?? '';
    width = 420;
    chart.resize();
    expect(svg().getAttribute('viewBox')).toBe('0 0 420 476');
    expect(graphic().getAttribute('aria-label')).toBe('Annual standings');
    expect(graphic().getAttribute('aria-describedby')).toBe(description);
    expect(document.getElementById(description)?.textContent).toContain('2020 to 2022');
    expect(table).toBeTruthy();
    expect(host.querySelector('table')).toBe(table);
    expect(liveRegion()).toBe(live);
    expect(live?.textContent).toBe('2021: B, A lead');
    chart.destroy();
    expect(table?.isConnected).toBe(false);
    expect(live?.isConnected).toBe(false);
  });

  it.each([{ mark: 'line' }, { mark: 'table' }] satisfies Pick<
    RaceSpec,
    'mark'
  >[])('keeps the existing fallback and live announcement when swapping to $mark', ({ mark }) => {
    const line = RACE_MARKS.line;
    const tableEntry = RACE_MARKS.table;
    const lineRenderer = RACE_RENDERERS.line;
    const tableRenderer = RACE_RENDERERS.table;
    onTestFinished(() => {
      RACE_MARKS.line = line;
      RACE_MARKS.table = tableEntry;
      RACE_RENDERERS.line = lineRenderer;
      RACE_RENDERERS.table = tableRenderer;
    });
    RACE_MARKS.line = {
      computeStatic(_model, { area }) {
        return {
          plot: area,
          xScale: { domain: [0, 2], range: [area.x, area.x + area.width] },
          yAxisX: area.x,
          labelGutter: 0,
          tickFontSize: 12,
        };
      },
      geometry() {
        return { mark: 'line', series: [], xTicks: [], yTicks: [], domain: [0, 200] };
      },
    };
    RACE_RENDERERS.line = () => ({ draw() {}, destroy() {} });
    RACE_MARKS.table = {
      computeStatic() {
        return {
          headerHeight: 20,
          rowHeight: 20,
          fontSize: 12,
          columns: [],
          labels: {
            rank: 'Rank',
            change: 'Change',
            name: 'Name',
            bar: '',
            value: 'Value',
            share: 'Share',
          },
        };
      },
      geometry() {
        return { mark: 'table', rows: [] };
      },
    };
    RACE_RENDERERS.table = (markHost) => {
      const table = markHost.ownerDocument.createElement('table');
      table.setAttribute('aria-label', 'Visible standings');
      markHost.append(table);
      return { draw() {}, destroy: () => table.remove() };
    };

    const chart = mount();
    chart.seek(1);
    const table = host.querySelector('table');
    const live = liveRegion();
    expect(table?.textContent).toContain('2020');
    expect(live?.textContent).toBe('2021: B, A lead');
    chart.play();
    chart.update({ ...spec, mark });
    expect(chart.getState()).toMatchObject({ t: 1, playing: true });
    expect(rowKeys()).toEqual([]);
    expect(host.querySelectorAll('table')).toHaveLength(mark === 'table' ? 2 : 1);
    const exposedTables = [...host.querySelectorAll('table')].filter(
      (candidate) => !candidate.closest('[aria-hidden="true"]'),
    );
    expect(exposedTables).toHaveLength(1);
    expect(exposedTables[0]).toBe(table);
    expect(host.querySelectorAll('[aria-live="polite"]')).toHaveLength(1);
    expect(liveRegion()).toBe(live);
    expect(liveRegion()?.textContent).toBe('2021: B, A lead');
    button().click();
    scrub().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(liveRegion()?.textContent).toBe('2022: B, A lead');

    chart.update({ ...spec, mark, a11y: { hidden: true } });
    expect(graphic().getAttribute('aria-hidden')).toBe('true');
    expect(table?.isConnected).toBe(false);
    expect(liveRegion()).toBeNull();
    if (mark === 'table') {
      const visible = host.querySelector('table[aria-label="Visible standings"]');
      expect(visible?.closest('[aria-hidden="true"]')).toBeTruthy();
    }
  });

  it('coalesces observed resizes, redraws at the running playhead and keeps the prepared model', () => {
    const prepare = vi.spyOn(engine, 'prepareRace');
    width = 800;
    height = 570;
    const chart = mount();
    expect(svg().getAttribute('viewBox')).toBe('0 0 800 526');
    chart.play();
    tick(0);
    tick(500);
    const original = svg();
    width = 420;
    resizeObservers.get(host)!();
    width = 360;
    height = 510;
    resizeObservers.get(host)!();
    expect(svg()).toBe(original);
    expect(frames.size).toBe(2);
    tick(750);
    expect(svg()).not.toBe(original);
    expect(svg().getAttribute('viewBox')).toBe('0 0 360 466');
    expect(scrub().value).toBe('0.75');
    expect(button().getAttribute('aria-label')).toBe('Pause');
    width = 680;
    chart.resize();
    expect(svg().getAttribute('viewBox')).toBe('0 0 680 466');
    tick(1250);
    expect(chart.getState()).toMatchObject({ t: 1.25, playing: true });
    expect(scrub().value).toBe('1.25');
    expect(prepare).toHaveBeenCalledTimes(1);
  });

  it('keeps the measured height stable when the host contains in-flow content', () => {
    height = 320;
    width = 640;
    const clientHeight = () => {
      const root = host.querySelector<HTMLElement>('.oc-race-root');
      const inFlow =
        root &&
        !['absolute', 'fixed'].includes(getComputedStyle(root).position) &&
        getComputedStyle(root).display !== 'none';
      const chartHeight = inFlow
        ? parseFloat(root.querySelector<SVGSVGElement>('svg')?.style.height ?? '0') +
          parseFloat(root.querySelector<HTMLElement>('.oc-race-controls-slot')?.style.height ?? '0')
        : 0;
      return height + chartHeight;
    };
    vi.spyOn(host, 'clientHeight', 'get').mockImplementation(clientHeight);
    vi.mocked(host.getBoundingClientRect).mockImplementation(
      () => new DOMRect(0, 0, width, clientHeight()),
    );
    const chart = mount();
    expect(svg().getAttribute('viewBox')).toBe('0 0 640 276');
    resizeObservers.get(host)!();
    tick(0);
    expect(svg().getAttribute('viewBox')).toBe('0 0 640 276');
    height = 360;
    chart.resize();
    expect(svg().getAttribute('viewBox')).toBe('0 0 640 316');
  });

  it('uses the fallback height when an auto-height host only has padding', () => {
    host.style.padding = '16px';
    width = 392;
    height = 32;
    const chart = mount();
    expect(svg().getAttribute('viewBox')).toBe('0 0 360 476');
    chart.resize();
    expect(svg().getAttribute('viewBox')).toBe('0 0 360 476');
  });

  it('fits the content box of a padded fixed-height host on mount and resize', () => {
    host.style.padding = '12px 16px 20px 8px';
    width = 824;
    height = 552;
    const chart = mount();
    expect(svg().getAttribute('viewBox')).toBe('0 0 800 476');
    width = 384;
    height = 452;
    chart.resize();
    expect(svg().getAttribute('viewBox')).toBe('0 0 360 376');
  });

  it('checks the publisher font and relayouts once when the pending font loads', async () => {
    host.style.setProperty('--oc-font-family', 'Georgia, serif');
    const fonts = stubFonts();
    const chart = mount();
    chart.seek(1.5);
    const before = svg();
    expect(before.style.getPropertyValue('--_oc-font-family')).toBe('Georgia, serif');
    const observer = new MutationObserver(() => {});
    observer.observe(host, { childList: true });
    onTestFinished(() => observer.disconnect());
    expect(fonts.check).toHaveBeenCalledWith('12px "Georgia"');
    fonts.resolve();
    await fonts.ready;
    const newShells = observer.takeRecords().flatMap((record) => [...record.addedNodes]);
    expect(newShells).toEqual([host.firstElementChild]);
    expect(svg()).not.toBe(before);
    expect(chart.getState()).toMatchObject({ t: 1.5, playing: false });
  });

  it('keeps its current view when the font is already loaded', async () => {
    const fonts = stubFonts(true);
    mount(spec, { theme: { fonts: { family: 'Georgia' } } });
    const before = svg();
    fonts.resolve();
    await fonts.ready;
    expect(fonts.check).toHaveBeenCalledWith('12px "Georgia"');
    expect(svg()).toBe(before);
  });

  it('never rebuilds after destruction when a pending font loads', async () => {
    const fonts = stubFonts();
    const chart = mount(spec, { theme: { fonts: { family: 'Georgia' } } });
    chart.destroy();
    fonts.resolve();
    await fonts.ready;
    expect(fonts.check).toHaveBeenCalledWith('12px "Georgia"');
    expect(host.children).toHaveLength(0);
  });

  it('restores keyboard focus after relayout and disconnects the old controls', () => {
    const chart = mount();
    const oldButton = button();
    const original = scrub();
    original.focus();
    chart.resize();
    expect(scrub()).not.toBe(original);
    expect(document.activeElement).toBe(scrub());
    oldButton.click();
    expect(chart.getState().playing).toBe(false);
    scrub().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(chart.getState().t).toBe(1);
    button().focus();
    chart.update({ ...spec, race: { ...spec.race, duration: 1000 } });
    expect(document.activeElement).toBe(button());
  });
});
