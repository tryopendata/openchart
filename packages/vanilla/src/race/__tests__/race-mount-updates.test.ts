import { adaptTheme, DEFAULT_THEME, type RaceSpec } from '@opendata-ai/openchart-core';
import * as engine from '@opendata-ai/openchart-engine';
import { describe, expect, it, vi } from 'vitest';
import type { RaceMountOptions } from '../../race-mount';
import { RACE_RENDERERS } from '../renderers';
import {
  activeResizeObservers,
  barFills,
  button,
  frames,
  host,
  mount,
  observeVisibility,
  race,
  resizeObservers,
  rowKeys,
  scrub,
  spec,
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
  it('adopts a different top and draws at the same running playhead without resetting timing', () => {
    const chart = mount();
    chart.setSpeed(2);
    chart.play();
    tick(0);
    tick(625);
    expect(rowKeys()).toEqual(['B', 'A']);
    chart.update({ ...spec, race: { ...spec.race, top: 1 } });
    expect(chart.getState()).toMatchObject({ t: 1.25, playing: true, speed: 2 });
    expect(rowKeys()).toEqual(['B']);
    expect(scrub().value).toBe('1.25');
    expect(button().getAttribute('aria-label')).toBe('Pause');
    tick(750);
    expect(chart.getState().t).toBe(1.5);
  });

  it('clamps to the new last period, preserving speed and playing state when timing changes', () => {
    const chart = mount();
    chart.seek(1.75);
    chart.setSpeed(2);
    chart.play();
    chart.update({
      ...spec,
      data: spec.data.filter((row) => row.year !== 2022),
      race: { ...spec.race, top: 1 },
    });
    expect(chart.getState()).toEqual({
      t: 1,
      playing: true,
      speed: 2,
      ended: false,
      period: { index: 1, value: 2021, label: '2021' },
    });
    expect(scrub().value).toBe('1');
    expect(scrub().max).toBe('1');
    expect(rowKeys()).toEqual(['B']);
  });

  it('adopts a change to duration alone', () => {
    const chart = mount();
    chart.update({ ...spec, race: { ...spec.race, duration: 1000 } });
    chart.play();
    tick(0);
    tick(500);
    expect(chart.getState().t).toBe(1);
  });

  it('adopts a change to the end hold alone', () => {
    const chart = mount();
    chart.update({ ...spec, race: { ...spec.race, holdEnd: 250 } });
    chart.play();
    tick(0);
    tick(2000);
    tick(2249);
    expect(chart.getState()).toMatchObject({ t: 2, playing: true });
    tick(2250);
    expect(chart.getState()).toMatchObject({ t: 2, playing: false });
  });

  it('adopts a change to looping alone', () => {
    const chart = mount();
    chart.update({ ...spec, race: { ...spec.race, loop: true } });
    chart.play();
    tick(0);
    tick(2000);
    tick(3500);
    expect(chart.getState()).toMatchObject({ t: 0, playing: true });
  });

  it('replays from the start after natural completion and a duration update', () => {
    const chart = mount();
    chart.play();
    tick(0);
    tick(2000);
    tick(3500);
    expect(chart.getState()).toMatchObject({ t: 2, playing: false, ended: true });
    chart.update({ ...spec, race: { ...spec.race, duration: 3000 } });
    expect(chart.getState()).toMatchObject({ t: 2, playing: false, ended: true });
    button().click();
    expect(chart.getState()).toMatchObject({ t: 0, playing: true, ended: false });
    expect(rowKeys()).toEqual(['A', 'B']);
  });

  it('adopts a paused update without triggering the new spec’s autoplay setting', () => {
    const chart = mount();
    chart.seek(1.5);
    chart.update({
      ...spec,
      race: { ...spec.race, duration: 5000, autoplay: true, controls: false },
    });
    tick(2500);
    expect(chart.getState()).toMatchObject({ t: 1.5, playing: false });
    expect(host.querySelector('input, button')).toBeNull();
    expect(svg().getAttribute('viewBox')).toBe('0 0 640 520');
  });

  it('leaves the rendered race and running clock intact when a spec or its data is rejected', () => {
    const chart = mount();
    chart.play();
    tick(0);
    tick(500);
    const initialSvg = svg();
    const initialState = chart.getState();
    expect(() => chart.update({ ...spec, race: { ...spec.race, top: 0 } })).toThrow(/top/);
    expect(() => chart.update({ ...spec, data: [...spec.data, spec.data[0]] })).toThrow(
      engine.RaceDataError,
    );
    expect(svg()).toBe(initialSvg);
    expect(chart.getState()).toEqual(initialState);
    expect(scrub().value).toBe('0.5');
    tick(1500);
    expect(chart.getState()).toMatchObject({ t: 1.5, playing: true });
    expect(rowKeys()).toEqual(['B', 'A']);
  });

  it('reports an engine mark that has no mounted renderer without inserting a partial race', () => {
    const renderer = RACE_RENDERERS.bar;
    delete RACE_RENDERERS.bar;
    try {
      const initialState = { t: 0.5, playing: true, ended: false, speed: 1 };
      expect(() => mount(spec, { initialState })).toThrow(
        /^Race mark "bar" is not registered\. Registered: /,
      );
      expect(frames.size).toBe(0);
    } finally {
      RACE_RENDERERS.bar = renderer;
    }
    expect(host.children).toHaveLength(0);
    expect(frames.size).toBe(0);
  });

  it('leaves the host empty when a warning listener destroys the race during update', () => {
    const chart = mount(spec, { onWarn: () => race?.destroy() });
    chart.play();
    chart.update({ ...spec, race: { ...spec.race, top: 20 } });
    expect(host.children).toHaveLength(0);
    expect(resizeObservers.size).toBe(0);
    expect(frames.size).toBe(0);
  });

  it('draws the mount theme palette in light mode', () => {
    mount(spec, { theme: { colors: { categorical: ['#aabbaa', '#eebbee'] } } });
    expect(barFills()).toEqual(['#aabbaa', '#eebbee']);
    expect(host.querySelector('.oc-race-root.oc-dark')).toBeNull();
  });

  it('keeps existing key colors when appending a period and changing top', () => {
    const keys = Array.from({ length: 20 }, (_, index) => `Team ${index + 1}`);
    const period = (index: number, names = keys) =>
      names.map((key, order) => ({
        key,
        year: 2000 + index,
        value: names.length - ((order + 3 * index) % names.length),
      }));
    const data = keys.flatMap((_, index) => period(index));
    const initial = { ...spec, data, race: { ...spec.race, top: 10 } };
    const chart = mount(initial, {
      theme: { colors: { categorical: ['red', 'orange', 'green'] } },
    });

    function readColors() {
      const colors = new Map<string, string | null>();
      for (let t = 0; t < keys.length; t++) {
        chart.seek(t);
        for (const row of host.querySelectorAll('.oc-race-rows [data-key]:not([display="none"])')) {
          const key = row.getAttribute('data-key');
          if (key) colors.set(key, row.querySelector('rect')?.getAttribute('fill') ?? null);
        }
      }
      return colors;
    }

    const colors = readColors();
    expect([...colors.keys()].sort()).toEqual([...keys].sort());
    expect(new Set(colors.values())).toEqual(new Set(['red', 'orange', 'green']));

    const extended = { ...initial, data: [...data, ...period(keys.length, [...keys, 'New team'])] };
    chart.update(extended);
    expect(readColors()).toEqual(colors);
    chart.update({ ...extended, race: { ...extended.race, top: 8 } });
    expect(readColors()).toEqual(colors);
  });

  it('maps the default palette to dark variants in forced dark mode', () => {
    mount(spec, { darkMode: 'force' });
    expect(host.querySelector('.oc-race-root')?.classList.contains('oc-dark')).toBe(true);
    expect(barFills()).toEqual(adaptTheme(DEFAULT_THEME).colors.categorical.slice(0, 2));
    expect(barFills()).not.toEqual(DEFAULT_THEME.colors.categorical.slice(0, 2));
  });

  it('keeps mount options on resize and accepts a new theme through the instance', () => {
    const options: RaceMountOptions = { darkMode: 'off' };
    const chart = mount(spec, options);
    const initialFills = barFills();
    options.darkMode = 'force';
    options.theme = { colors: { categorical: ['#aabbaa', '#eebbee'] } };
    chart.resize();
    expect(barFills()).toEqual(initialFills);
    expect(host.querySelector('.oc-race-root.oc-dark')).toBeNull();
    chart.setTheme(options);
    expect(barFills()).toEqual(['#aabbaa', '#eebbee']);
    expect(host.querySelector('.oc-race-root.oc-dark')).not.toBeNull();
    chart.setTheme({});
    expect(barFills()).toEqual(initialFills);
    expect(host.querySelector('.oc-race-root.oc-dark')).toBeNull();
  });

  it('keeps a completed race on the last period until Play restarts it after a theme change', () => {
    const chart = mount({ ...spec, race: { ...spec.race, holdEnd: 0 } });
    chart.setSpeed(2);
    button().click();
    tick(0);
    tick(1000);
    const ended = { t: 2, playing: false, ended: true, speed: 2 };
    expect(chart.getState()).toMatchObject(ended);

    button().focus();
    chart.setTheme({ darkMode: 'force' });

    expect(host.querySelector('.oc-race-root.oc-dark')).not.toBeNull();
    expect(chart.getState()).toMatchObject(ended);
    expect(scrub().getAttribute('aria-valuetext')).toBe('2022');
    expect(document.activeElement).toBe(button());
    button().click();
    expect(scrub().getAttribute('aria-valuetext')).toBe('2020');
    expect(chart.getState()).toMatchObject({ t: 0, playing: true, ended: false, speed: 2 });
  });

  it('applies a spec theme update at the current playhead', () => {
    const chart = mount();
    chart.seek(1);
    chart.update({ ...spec, theme: { colors: { categorical: ['#aabbaa', '#eebbee'] } } });
    expect(chart.getState()).toMatchObject({ t: 1, playing: false });
    expect(barFills()).toEqual(['#eebbee', '#aabbaa']);
  });

  it('leaves one race and one observer of each kind after a StrictMode-style remount', () => {
    const intersection = observeVisibility();
    const visibleSpec: RaceSpec = { ...spec, race: { ...spec.race, autoplay: 'visible' } };
    const first = mount(visibleSpec);
    first.destroy();
    const second = mount(visibleSpec);
    expect(host.querySelectorAll('.oc-race-root')).toHaveLength(1);
    expect([...intersection.observed]).toEqual([host]);
    expect(intersection.created - intersection.disconnected).toBe(1);
    expect(activeResizeObservers.size).toBe(1);
    intersection.fire(host, 1);
    expect(first.getState().playing).toBe(false);
    expect(second.getState().playing).toBe(true);
    expect(frames.size).toBe(1);
  });

  it('clears a pending visibility start and resize without removing host content', () => {
    const intersection = observeVisibility();
    const sibling = document.createElement('span');
    host.append(sibling);
    const chart = mount({ ...spec, race: { ...spec.race, autoplay: 'visible' } });
    expect(intersection.observed.has(host)).toBe(true);
    width = 360;
    resizeObservers.get(host)!();
    expect(frames.size).toBe(1);
    chart.destroy();
    expect(intersection.observed.has(host)).toBe(false);
    expect(resizeObservers.has(host)).toBe(false);
    expect(frames.size).toBe(0);
    intersection.fire(host, 1);
    tick(500);
    expect(Array.from(host.children)).toEqual([sibling]);
    expect(chart.getState()).toMatchObject({ t: 0, playing: false });
  });

  it('stops playback, detaches controls, and ignores calls after being destroyed', () => {
    const chart = mount();
    const oldButton = button();
    chart.play();
    tick(0);
    tick(500);
    chart.destroy();
    chart.destroy();
    oldButton.click();
    chart.play();
    chart.pause();
    chart.seek(2);
    chart.setSpeed(2);
    chart.update({ ...spec, data: [] });
    chart.resize();
    expect(() => chart.seek(NaN)).toThrow(RangeError);
    expect(() => chart.setSpeed(NaN)).toThrow(RangeError);
    expect(() => chart.setSpeed(0)).toThrow(RangeError);
    expect(frames.size).toBe(0);
    tick(2000);
    expect(host.children).toHaveLength(0);
    expect(chart.getState()).toMatchObject({ t: 0.5, speed: 1, playing: false });
  });

  it('restores a completed race and replays at its previous speed', () => {
    const replay = { ...spec, race: { ...spec.race, autoplay: true as const, holdEnd: 0 } };
    const previous = mount(replay);
    previous.setSpeed(2);
    tick(0);
    tick(1000);
    const initialState = previous.getState();
    expect(initialState).toMatchObject({ t: 2, playing: false, ended: true, speed: 2 });
    previous.destroy();

    const chart = mount(replay, { initialState });
    expect(chart.getState()).toEqual(initialState);
    expect(scrub().getAttribute('aria-valuetext')).toBe('2022');
    button().click();
    expect(chart.getState()).toMatchObject({ t: 0, playing: true, ended: false, speed: 2 });
    tick(1100);
    tick(1600);
    expect(chart.getState().t).toBe(1);
  });

  it('uses the motion preference at Play and redraws only at whole periods', () => {
    const chart = mount();
    const value = () => host.querySelector('[data-key="A"] text:last-child')?.textContent;
    chart.seek(0.25);
    window.happyDOM.settings.device.prefersReducedMotion = 'reduce';
    button().click();
    tick(0);
    expect(chart.getState().t).toBe(0);
    const firstValue = value();
    tick(500);
    expect(chart.getState().t).toBe(0);
    expect(value()).toBe(firstValue);
    tick(1000);
    expect(chart.getState().t).toBe(1);
    expect(value()).not.toBe(firstValue);
    tick(1500);
    expect(chart.getState().t).toBe(1);
    chart.pause();

    window.happyDOM.settings.device.prefersReducedMotion = 'no-preference';
    button().click();
    tick(1500);
    tick(1625);
    expect(chart.getState().t).toBeGreaterThan(1);
    expect(chart.getState().t).toBeLessThan(2);
  });

  it('never draws an earlier period after a fractional seek during stepped playback', () => {
    const chart = mount();
    window.happyDOM.settings.device.prefersReducedMotion = 'reduce';
    button().click();
    tick(0);
    chart.seek(1.5);
    const seeked = chart.getState().t;
    tick(400);
    expect(seeked).toBe(1);
    expect(chart.getState().t).toBeGreaterThanOrEqual(seeked);
    chart.pause();
  });

  it('keeps its position before a following sibling when changing timing', () => {
    const chart = mount();
    const following = document.createElement('p');
    following.textContent = 'After the race';
    host.append(following);
    chart.seek(0.5);
    chart.update({ ...spec, race: { ...spec.race, duration: 500 } });

    expect(host.firstElementChild).toBe(host.querySelector('.oc-race-root'));
    expect(host.lastElementChild).toBe(following);
    expect(chart.getState().t).toBe(0.5);
  });

  it('rejects an unrecognized event name', () => {
    const chart = mount();
    expect(() => chart.on('end' as 'period', () => {})).toThrow(
      new TypeError('Unknown race event "end". Supported: "period".'),
    );
  });

  it('rejects GIF export after the race is destroyed', async () => {
    const chart = mount();
    chart.destroy();
    await expect(chart.export('gif')).rejects.toThrow(
      new Error('This race was destroyed. Create a new race to export.'),
    );
  });
});
