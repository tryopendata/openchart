/** createRace playback: first render, visibility autoplay, the clock, announcements, scrubbing and period events. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import type { RaceInstance } from '../../race-mount';
import {
  button,
  frames,
  graphic,
  host,
  liveRegion,
  mount,
  observeVisibility,
  resizeObservers,
  rowKeys,
  scrub,
  spec,
  svg,
  tick,
  useRaceHost,
} from './race-mount.test-support';
import { drawnStandings } from './race-standings.test-support';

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
  it('renders chrome, the visible rows and working controls with fallback dimensions', () => {
    const chart = mount();
    expect(svg().getAttribute('role')).toBe('group');
    expect(svg().getAttribute('aria-label')).toBeNull();
    expect(graphic().getAttribute('aria-label')).toBe('Annual standings');
    expect(svg().getAttribute('viewBox')).toBe('0 0 640 476');
    expect(host.querySelector('.oc-race-period')?.textContent).toBe('2020');
    expect(rowKeys()).toEqual(['A', 'B']);
    expect(button().getAttribute('aria-label')).toBe('Play');
    expect(scrub().getAttribute('aria-label')).toBe('Time');
    expect(scrub().value).toBe('0');
    expect(scrub().max).toBe('2');
    expect(chart.getState()).toEqual({
      t: 0,
      playing: false,
      speed: 1,
      ended: false,
      period: { index: 0, value: 2020, label: '2020' },
    });
    expect(frames.size).toBe(0);
  });

  it('uses the resolved ink for progress until the publisher supplies a track color', () => {
    const css = readFileSync(
      resolve(import.meta.dirname, '../../../../core/src/styles/playback.css'),
      'utf8',
    );
    const style = document.createElement('style');
    // Happy DOM needs the rules inside the cascade layer.
    style.textContent = css.slice(css.indexOf('{') + 1, css.lastIndexOf('}'));
    document.head.append(style);
    onTestFinished(() => style.remove());
    const chart = mount(spec, { darkMode: 'off' });
    chart.seek(1);
    const track = () =>
      getComputedStyle(scrub()).getPropertyValue('--oc-playback-track-fill').replace(/\s+/g, ' ');
    expect(track()).toBe('linear-gradient( to right, #09090b 50%, rgba(0, 0, 0, 0.08) 50% )');
    chart.setTheme({ darkMode: 'force' });
    expect(track()).toBe('linear-gradient( to right, #f7f8f8 50%, rgba(255, 255, 255, 0.1) 50% )');
    host.style.setProperty('--oc-race-progress-color', '#924877');
    expect(track()).toBe('linear-gradient( to right, #924877 50%, rgba(255, 255, 255, 0.1) 50% )');
  });

  it('omits controls and uses the full authored size when controls are disabled', () => {
    width = 800;
    height = 540;
    const warnings: string[] = [];
    const chart = mount(
      { ...spec, width: 480, height: 300, race: { ...spec.race, controls: false, autoplay: true } },
      { autoResize: false, onWarn: (message) => warnings.push(message) },
    );
    expect(svg().getAttribute('viewBox')).toBe('0 0 480 300');
    expect(host.querySelector<HTMLElement>('.oc-race-root')?.style.width).toBe('480px');
    expect(host.querySelector('button, input, .oc-race-controls-slot > *')).toBeNull();
    expect(resizeObservers.size).toBe(0);
    expect(warnings).toEqual([expect.stringContaining('controls disabled')]);
    expect(chart.getState().playing).toBe(true);
  });

  it('waits until visible, then autoplays only once', () => {
    const intersection = observeVisibility();
    const chart = mount({ ...spec, race: { ...spec.race, autoplay: 'visible' } });
    expect(chart.getState().playing).toBe(false);
    expect(frames.size).toBe(0);
    intersection.fire(host, 0.1);
    expect(button().getAttribute('aria-label')).toBe('Play');
    intersection.fire(host, 0.5);
    expect(button().getAttribute('aria-label')).toBe('Pause');
    expect(frames.size).toBe(1);
    chart.pause();
    intersection.fire(host, 1);
    expect(chart.getState()).toMatchObject({ t: 0, playing: false });
    expect(frames.size).toBe(0);
  });

  it('starts immediately when visibility cannot be measured', () => {
    const chart = mount({ ...spec, race: { ...spec.race, autoplay: 'visible' } });
    expect(chart.getState()).toMatchObject({ playing: true, t: 0 });
    expect(button().getAttribute('aria-label')).toBe('Pause');
  });

  it('keeps an explicitly paused and sought frame when visibility arrives later', () => {
    const intersection = observeVisibility();
    const chart = mount({ ...spec, race: { ...spec.race, autoplay: 'visible' } });
    chart.pause();
    chart.seek(1);
    intersection.fire(host, 1);
    tick(0);
    tick(500);
    expect(chart.getState()).toMatchObject({ t: 1, playing: false });
    expect(host.querySelector('.oc-race-period')?.textContent).toBe('2021');
  });

  it('disarms visibility autoplay when a reader seeks before the chart is seen', () => {
    const intersection = observeVisibility();
    const chart = mount({ ...spec, race: { ...spec.race, autoplay: 'visible' } });
    expect(() => chart.seek(NaN)).toThrow(RangeError);
    expect(intersection.observed.has(host)).toBe(true);
    chart.seek(1);
    intersection.fire(host, 1);
    tick(0);
    tick(500);
    expect(chart.getState()).toMatchObject({ t: 1, playing: false });
    expect(scrub().value).toBe('1');
    expect(frames.size).toBe(0);
  });

  it('starts autoplay true at mount even while offscreen', () => {
    const intersection = observeVisibility();
    const chart = mount({ ...spec, race: { ...spec.race, autoplay: true } });
    expect(intersection.observed.has(host)).toBe(false);
    expect(chart.getState()).toMatchObject({ playing: true, t: 0 });
    expect(button().getAttribute('aria-label')).toBe('Pause');
  });

  it.each([
    'animation disabled',
    'reduced motion',
  ])('opens paused on the last frame with %s', (mode) => {
    const intersection = observeVisibility();
    if (mode === 'reduced motion') window.happyDOM.settings.device.prefersReducedMotion = 'reduce';
    const chart = mount({
      ...spec,
      animation: mode !== 'animation disabled',
      race: { ...spec.race, autoplay: 'visible' },
    });
    intersection.fire(host, 1);
    expect(intersection.observed.size).toBe(0);
    expect(chart.getState()).toEqual({
      t: 2,
      playing: false,
      speed: 1,
      ended: false,
      period: { index: 2, value: 2022, label: '2022' },
    });
    expect(host.querySelector('.oc-race-period')?.textContent).toBe('2022');
    expect(rowKeys()).toEqual(['B', 'A']);
    expect(button().getAttribute('aria-label')).toBe('Play');
    expect(scrub().value).toBe('2');
    expect(frames.size).toBe(0);
  });

  it('updates the row order, period, scrubber and readout as the clock advances', () => {
    mount();
    expect(rowKeys()).toEqual(['A', 'B']);
    expect(drawnStandings(host)).toEqual([
      ['A', '100'],
      ['B', '40'],
    ]);
    button().click();
    tick(0);
    tick(1500);
    expect(rowKeys()).toEqual(['B', 'A']);
    expect(drawnStandings(host)).toEqual([
      ['B', '165'],
      ['A', '70'],
    ]);
    expect(host.querySelector('.oc-race-period')?.textContent).toBe('2021');
    expect(host.querySelector('.oc-race-readout')?.textContent).toBe('2021');
    expect(scrub().value).toBe('1.5');
    expect(scrub().getAttribute('aria-valuetext')).toBe('2021');
    button().click();
    tick(1800);
    expect(scrub().value).toBe('1.5');
    expect(button().getAttribute('aria-label')).toBe('Play');
  });

  it.each([
    ['ArrowRight', 'ArrowLeft'],
    ['ArrowUp', 'ArrowDown'],
  ])('seeks when scrubbing and steps a period with %s and %s', (forward, backward) => {
    const chart = mount();
    button().click();
    const input = scrub();
    input.value = '0.5';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(chart.getState()).toMatchObject({ t: 0.5, playing: true });
    input.dispatchEvent(new KeyboardEvent('keydown', { key: forward, bubbles: true }));
    expect(chart.getState()).toMatchObject({ t: 1, playing: false });
    expect(rowKeys()).toEqual(['B', 'A']);
    expect(input.getAttribute('aria-valuetext')).toBe('2021');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: backward, bubbles: true }));
    expect(chart.getState()).toMatchObject({ t: 0, playing: false });
    expect(rowKeys()).toEqual(['A', 'B']);
  });

  it('announces pause, paused scrubbing and arrow steps while playback stays quiet', () => {
    const chart = mount();
    expect(liveRegion()?.textContent).toBe('');
    button().click();
    tick(0);
    tick(1000);
    expect(scrub().getAttribute('aria-valuetext')).toBe('2021');
    expect(liveRegion()?.textContent).toBe('');
    button().click();
    expect(liveRegion()?.textContent).toBe('2021: B, A lead');

    const input = scrub();
    input.focus();
    for (const value of ['0.5', '0']) {
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      expect(chart.getState().t).toBe(Number(value));
      expect(liveRegion()?.textContent).toBe('2021: B, A lead');
    }
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(liveRegion()?.textContent).toBe('A, B lead');
    expect(input.getAttribute('aria-valuetext')).toBe('2020');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(liveRegion()?.textContent).toBe('B, A lead');
    expect(input.getAttribute('aria-valuetext')).toBe('2021');

    button().focus();
    button().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(liveRegion()?.textContent).toBe('2020: A, B lead');
    chart.seek(1);
    expect(liveRegion()?.textContent).toBe('2021: B, A lead');
    expect(input.getAttribute('aria-valuetext')).toBe('2021');

    chart.play();
    chart.seek(2);
    input.dispatchEvent(new Event('change', { bubbles: true }));
    tick(1500);
    tick(3000);
    expect(chart.getState()).toMatchObject({ t: 2, playing: false });
    expect(liveRegion()?.textContent).toBe('2021: B, A lead');
    chart.pause();
    expect(liveRegion()?.textContent).toBe('2022: B, A lead');
  });

  it('scrubs by whole periods in reduced motion and keeps the API seek continuous', () => {
    window.happyDOM.settings.device.prefersReducedMotion = 'reduce';
    const chart = mount();
    const input = scrub();
    input.value = '0.75';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(chart.getState()).toMatchObject({ t: 1, playing: false });
    expect(input.getAttribute('aria-valuetext')).toBe('2021');
    expect(liveRegion()?.textContent).toBe('');
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(liveRegion()?.textContent).toBe('2021: B, A lead');
    chart.seek(0.25);
    expect(chart.getState().t).toBe(0.25);
    expect(liveRegion()?.textContent).toBe('2020: A, B lead');
  });

  it('uses the scrubber value text for the period when seeking or stepping with focus there', () => {
    const chart = mount();
    const input = scrub();
    input.focus();
    chart.seek(1);
    expect(input.getAttribute('aria-valuetext')).toBe('2021');
    expect(liveRegion()?.textContent).toBe('B, A lead');

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(input.getAttribute('aria-valuetext')).toBe('2020');
    expect(liveRegion()?.textContent).toBe('A, B lead');
  });

  it('reports a throwing listener and continues playback, seek and update dispatch', () => {
    const chart = mount();
    const failure = new Error('listener failed');
    const reported: unknown[] = [];
    const periods: number[] = [];
    vi.stubGlobal('reportError', (error: unknown) => reported.push(error));
    chart.on('period', () => {
      throw failure;
    });
    chart.on('period', ({ index }) => periods.push(index));

    chart.play();
    tick(0);
    expect(() => tick(2000)).not.toThrow();
    expect(chart.getState()).toMatchObject({ t: 2, playing: true });
    expect(frames.size).toBe(1);
    expect(periods).toEqual([1, 2]);
    expect(() => chart.seek(2)).not.toThrow();
    expect(() =>
      chart.update({ ...spec, data: spec.data.filter(({ year }) => year < 2022) }),
    ).not.toThrow();
    expect(chart.getState()).toMatchObject({ t: 1, playing: true });
    expect(periods).toEqual([1, 2, 2, 1]);
    expect(reported).toEqual(Array(4).fill(failure));
  });

  it('reports a listener failure in a microtask when reportError is unavailable', () => {
    const chart = mount();
    const failure = new Error('listener failed');
    const reportTasks: Array<() => void> = [];
    vi.stubGlobal('reportError', undefined);
    vi.stubGlobal('queueMicrotask', (callback: () => void) => reportTasks.push(callback));
    chart.on('period', () => {
      throw failure;
    });

    expect(() => chart.seek(1)).not.toThrow();
    expect(reportTasks).toHaveLength(1);
    expect(reportTasks[0]).toThrow(failure);
  });

  it('emits every crossed period once on a delayed frame and emits the loop destination', () => {
    const chart = mount({ ...spec, race: { ...spec.race, loop: true } });
    const periods: ReturnType<RaceInstance['getState']>['period'][] = [];
    chart.on('period', (period) => periods.push(period));
    chart.play();
    tick(0);
    tick(500);
    expect(periods).toEqual([]);
    tick(2000);
    expect(periods).toEqual([
      { index: 1, value: 2021, label: '2021' },
      { index: 2, value: 2022, label: '2022' },
    ]);
    tick(2250);
    tick(3500);
    expect(periods).toEqual([
      { index: 1, value: 2021, label: '2021' },
      { index: 2, value: 2022, label: '2022' },
      { index: 0, value: 2020, label: '2020' },
    ]);
  });

  it('emits the destination once for every seek, including seeks within the same period', () => {
    const chart = mount({
      ...spec,
      encoding: {
        ...spec.encoding,
        time: { field: 'year', type: 'quantitative', format: '.0f CE' },
      },
    });
    const periods: ReturnType<RaceInstance['getState']>['period'][] = [];
    chart.on('period', (period) => periods.push(period));
    chart.seek(0.5);
    chart.seek(20);
    chart.play();
    const input = scrub();
    input.value = '0.25';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(() => chart.seek(NaN)).toThrow(RangeError);
    expect(periods).toEqual([
      { index: 0, value: 2020, label: '2020 CE' },
      { index: 2, value: 2022, label: '2022 CE' },
      { index: 0, value: 2020, label: '2020 CE' },
      { index: 1, value: 2021, label: '2021 CE' },
    ]);
  });

  it('stops notifying unsubscribed listeners and clears listeners on destroy during dispatch', () => {
    const chart = mount();
    const calls: string[] = [];
    const unsubscribe = chart.on('period', () => calls.push('unsubscribed'));
    chart.seek(0);
    unsubscribe();
    unsubscribe();
    chart.on('period', (period) => {
      calls.push(period.label);
      chart.destroy();
    });
    chart.on('period', () => calls.push('after destroy'));
    chart.play();
    tick(0);
    tick(2000);
    chart.seek(0);
    chart.on('period', () => calls.push('registered after destroy'));
    chart.seek(1);
    expect(calls).toEqual(['unsubscribed', '2021']);
    expect(host.children).toHaveLength(0);
  });

  it('drops undelivered crossings when a listener seeks away', () => {
    const chart = mount();
    const periods: number[] = [];
    chart.on('period', ({ index }) => {
      if (index === 1) chart.seek(0);
    });
    chart.on('period', ({ index }) => periods.push(index));
    chart.play();
    tick(0);
    tick(2000);
    expect(periods).toEqual([1, 0]);
    expect(chart.getState()).toMatchObject({ t: 0, playing: true });
  });

  it('drops undelivered crossings when a listener update clamps the playhead', () => {
    const chart = mount();
    const periods: number[] = [];
    const stop = chart.on('period', () => {
      stop();
      chart.update({ ...spec, data: spec.data.filter(({ year }) => year < 2022) });
    });
    chart.on('period', ({ index }) => periods.push(index));
    chart.play();
    tick(0);
    tick(2000);
    expect(periods).toEqual([1, 1]);
    expect(chart.getState()).toMatchObject({ t: 1, playing: true });
  });

  it('delivers every crossed period when a listener changes the theme', () => {
    const chart = mount();
    const periods: number[] = [];
    chart.on('period', ({ index }) => {
      if (index === 1) chart.update({ ...spec, theme: { spacing: { padding: 15 } } });
    });
    chart.on('period', ({ index }) => periods.push(index));
    chart.play();
    tick(0);
    tick(2000);
    expect(periods).toEqual([1, 2]);
  });

  it('keeps a new registration when an old unsubscribe handle is used again', () => {
    const chart = mount();
    const periods: number[] = [];
    const record: Parameters<RaceInstance['on']>[1] = ({ index }) => periods.push(index);
    const first = chart.on('period', record);
    first();
    const second = chart.on('period', record);
    first();
    chart.seek(1);
    second();
    chart.seek(2);
    expect(periods).toEqual([1]);
  });

  it('clamps finite seeks and advances from the current playhead at the requested speed', () => {
    const chart = mount({
      ...spec,
      encoding: {
        ...spec.encoding,
        time: { field: 'year', type: 'quantitative', format: '.0f CE' },
      },
    });
    chart.seek(10);
    expect(chart.getState()).toMatchObject({ t: 2, ended: false });
    chart.seek(-10);
    expect(chart.getState().t).toBe(0);
    expect(() => chart.seek(NaN)).toThrow(RangeError);
    expect(() => chart.setSpeed(0)).toThrow(RangeError);
    chart.seek(0.25);
    chart.setSpeed(2);
    chart.play();
    tick(0);
    tick(500);
    expect(chart.getState()).toEqual({
      t: 1.25,
      playing: true,
      speed: 2,
      ended: false,
      period: { index: 1, value: 2021, label: '2021 CE' },
    });
    chart.pause();
    tick(750);
    expect(chart.getState()).toMatchObject({ t: 1.25, playing: false });
  });
});
