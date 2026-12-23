import type { RaceFrame, RaceSpec } from '@opendata-ai/openchart-core';
import { migrateRaceTiming } from '@opendata-ai/openchart-engine';
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { expect, it, onTestFinished } from 'vitest';
import { installFrameClock } from '../../../vanilla/src/__test-fixtures__/graph-frame-clock';
import { createFakeObserver } from '../../../vanilla/src/__test-fixtures__/visibility';
import { setObserverFactory } from '../../../vanilla/src/visibility';
import { DARK_MODE_KEY, THEME_KEY } from '../context.js';
import { Race, Visualization } from '../index';
import RaceSpecHarness from './RaceSpecHarness.svelte';

const spec: RaceSpec = {
  type: 'race',
  mark: 'bar',
  data: [
    { year: 2020, name: 'Alpha', value: 10 },
    { year: 2021, name: 'Alpha', value: 20 },
    { year: 2022, name: 'Alpha', value: 30 },
  ],
  encoding: {
    time: { field: 'year', type: 'ordinal' },
    key: { field: 'name', type: 'nominal' },
    value: { field: 'value', type: 'quantitative' },
  },
  race: { top: 1, autoplay: false },
  chrome: { title: 'Annual leaders' },
};

const updated: RaceSpec = { ...spec, chrome: { title: 'Updated leaders' } };
const playbackSpec: RaceSpec = { ...spec, race: { ...spec.race, duration: 400, holdEnd: 0 } };

it.each([
  false,
  true,
])('replays from the start after a completed race changes theme with autoplay=%s', async (autoplay) => {
  const clock = installFrameClock();
  onTestFinished(clock.restore);
  const replaySpec: RaceSpec = { ...playbackSpec, race: { ...playbackSpec.race, autoplay } };
  const { component, rerender, getByRole } = render(Race, { props: { spec: replaySpec } });
  const previous = component.getInstance();
  if (!previous) throw new Error('Race did not mount');
  previous.setSpeed(2);
  if (!autoplay) await fireEvent.click(getByRole('button', { name: 'Play' }));
  clock.pump(0);
  clock.pump(200);
  expect(previous.getState()).toMatchObject({ t: 2, playing: false, ended: true });

  await rerender({ theme: { fonts: { sizes: { title: 32 } } } });
  const current = component.getInstance();
  expect(current).toBe(previous);
  expect(current?.getState()).toMatchObject({ t: 2, playing: false, ended: true, speed: 2 });
  await fireEvent.click(getByRole('button', { name: 'Play' }));
  expect(current?.getState()).toMatchObject({ t: 0, playing: true, speed: 2 });

  clock.pump(300);
  clock.pump(400);
  expect(current?.getState().t).toBe(1);
});

it('replays from the start after a completed race remounts', async () => {
  const clock = installFrameClock();
  onTestFinished(clock.restore);
  const replaySpec: RaceSpec = { ...playbackSpec, race: { ...playbackSpec.race, autoplay: true } };
  const { component, rerender, getByRole } = render(Race, { props: { spec: replaySpec } });
  const previous = component.getInstance();
  if (!previous) throw new Error('Race did not mount');
  previous.setSpeed(2);
  clock.pump(0);
  clock.pump(200);
  expect(previous.getState()).toMatchObject({ t: 2, playing: false, ended: true });

  await rerender({ watermark: false });
  const current = component.getInstance();
  expect(current).not.toBe(previous);
  expect(current?.getState()).toMatchObject({ t: 2, playing: false, ended: true, speed: 2 });
  await fireEvent.click(getByRole('button', { name: 'Play' }));
  expect(current?.getState()).toMatchObject({ t: 0, playing: true, speed: 2 });

  clock.pump(300);
  clock.pump(400);
  expect(current?.getState().t).toBe(1);
});

it('keeps the playhead and speed when a recreated race moves to a migrated spec', async () => {
  const { component, rerender } = render(Race, { props: { spec: playbackSpec } });
  const previous = component.getInstance();
  previous?.seek(1.25);
  previous?.setSpeed(2);
  const migrated = migrateRaceTiming(playbackSpec).spec as RaceSpec;
  expect(migrated).toMatchObject({
    race: { top: 1 },
    playback: { duration: 400, holdEnd: 0, autoplay: false },
  });

  await rerender({ spec: migrated, watermark: false });

  expect(component.getInstance()).not.toBe(previous);
  expect(component.getInstance()?.getState()).toMatchObject({ t: 1.25, playing: false, speed: 2 });
  expect(screen.getByRole('slider', { name: 'Time' })).toHaveAttribute('aria-valuetext', '2021');
});

it('preserves the speed set before playback starts after a theme change', async () => {
  const { component, rerender } = render(Race, { props: { spec } });
  const previous = component.getInstance();
  previous?.setSpeed(2);

  await rerender({ theme: { fonts: { sizes: { title: 32 } } } });

  expect(component.getInstance()).toBe(previous);
  expect(component.getInstance()?.getState()).toMatchObject({ t: 0, playing: false, speed: 2 });
});

it('updates on in-place spec edits and reuses the chart for equal snapshots', async () => {
  const { component, getByRole } = render(RaceSpecHarness, {
    props: { initialSpec: spec },
  });
  const instance = component.getInstance();
  if (!instance) throw new Error('Race did not mount');
  const corners = () => {
    const bar = getByRole('img').querySelector('.oc-race-rows rect');
    return [bar?.getAttribute('rx'), bar?.getAttribute('ry')];
  };
  instance.seek(1.25);
  expect(corners()).toEqual(['0', '0']);
  await fireEvent.click(getByRole('button', { name: 'Round bars' }));
  expect(corners()).toEqual(['8', '8']);
  expect(instance.getState()).toMatchObject({ t: 1.25, playing: false });

  instance.setSpeed(2);
  const chart = getByRole('img');
  const play = getByRole('button', { name: 'Play' });
  play.focus();
  const changes: MutationRecord[] = [];
  const observer = new MutationObserver((records) => changes.push(...records));
  observer.observe(chart.parentElement!, { childList: true, subtree: true });
  onTestFinished(() => observer.disconnect());
  await fireEvent.click(getByRole('button', { name: 'Render an equal spec' }));
  expect([...changes, ...observer.takeRecords()].map((r) => r.target.nodeName)).toEqual([]);
  expect(getByRole('img')).toBe(chart);
  expect(getByRole('button', { name: 'Play' })).toBe(play);
  expect(play).toHaveFocus();
  expect(corners()).toEqual(['8', '8']);
  expect(component.getInstance()?.getState()).toMatchObject({ t: 1.25, playing: false, speed: 2 });
});

it('moves the initial period subscription to the new instance on remount', async () => {
  const periods: RaceFrame['period'][] = [];
  const onperiod = (period: RaceFrame['period']) => periods.push(period);
  const { component, container, rerender } = render(Race, { props: { spec, onperiod } });
  const previous = component.getInstance();
  if (!previous) throw new Error('Race did not mount');
  previous.seek(1);
  const period2021 = { index: 1, value: 2021, label: '2021' };
  expect(periods).toEqual([period2021]);

  await rerender({ watermark: false });

  const current = component.getInstance();
  expect(current).not.toBe(previous);
  expect(container.querySelectorAll('svg[role="group"]')).toHaveLength(1);
  current?.seek(2);
  previous.seek(0);
  expect(periods).toEqual([period2021, { index: 2, value: 2022, label: '2022' }]);
});

it('mounts a playable race and forwards the wrapper props', () => {
  const { component, container } = render(Race, {
    props: { spec, class: 'reader-race', style: 'width: 420px', watermark: false },
  });

  const chart = within(screen.getByRole('img'));
  expect(chart.getByText('Annual leaders')).toBeInTheDocument();
  expect(chart.getByText('Alpha')).toBeInTheDocument();
  expect(screen.getByRole('slider', { name: 'Time' })).toHaveAttribute('aria-valuetext', '2020');
  expect(container.firstElementChild).toHaveClass('reader-race');
  expect(container.firstElementChild).toHaveStyle({ width: '420px' });
  expect(screen.queryByText('OpenChart')).not.toBeInTheDocument();
  expect(component.getInstance()?.getState()).toMatchObject({ t: 0, playing: false });
});

it('updates the chart on the same instance and keeps the fractional playhead', async () => {
  const { component, rerender } = render(Race, { props: { spec } });
  const instance = component.getInstance();
  expect(instance).toBeTruthy();
  instance?.seek(1.25);

  await rerender({ spec: updated });

  expect(screen.getByRole('img', { name: 'Updated leaders' })).toBeInTheDocument();
  expect(screen.getByText('Updated leaders')).toBeInTheDocument();
  expect(component.getInstance()).toBe(instance);
  expect(instance?.getState()).toMatchObject({ t: 1.25, playing: false });
});

it.each([true, false])('keeps t and playing=%s after a theme change', async (playing) => {
  const raceSpec = { ...spec, race: { ...spec.race, autoplay: !playing } };
  const { component, rerender } = render(Race, { props: { spec: raceSpec } });
  const previous = component.getInstance();
  expect(previous).toBeTruthy();
  previous?.seek(1.25);
  previous?.setSpeed(2);
  if (playing) previous?.play();
  else previous?.pause();

  await rerender({ theme: { fonts: { sizes: { title: 32 } } } });

  expect(component.getInstance()).toBe(previous);
  expect(component.getInstance()?.getState()).toMatchObject({ t: 1.25, playing, speed: 2 });
  expect(screen.getByText('Annual leaders').style.fontSize).toBe('32px');
});

it('keeps visibility autoplay pending after a dark mode change', async () => {
  const observer = createFakeObserver();
  setObserverFactory(observer.factory);
  try {
    const visible: RaceSpec = { ...spec, race: { ...spec.race, autoplay: 'visible' } };
    const { component, container, rerender } = render(Race, { props: { spec: visible } });
    const host = container.firstElementChild;
    if (!host) throw new Error('Race did not mount');
    const playing = () => component.getInstance()?.getState().playing;
    expect(playing()).toBe(false);

    await rerender({ darkMode: 'force' });

    expect(playing()).toBe(false);
    observer.fire(host, 0.5);
    expect(playing()).toBe(true);
  } finally {
    setObserverFactory(null);
  }
});

it('merges context theme and redraws when the resolved dark mode changes', async () => {
  const raceSpec = { ...spec, chrome: { title: 'Annual leaders', source: 'Annual survey' } };
  const { component, rerender, container } = render(Race, {
    props: { spec: raceSpec, theme: { fonts: { sizes: { title: 28 } } } },
    context: new Map<symbol, () => unknown>([
      [THEME_KEY, () => ({ fonts: { sizes: { title: 34, small: 17 } } })],
      [DARK_MODE_KEY, () => 'force'],
    ]),
  });
  const previous = component.getInstance();
  previous?.seek(1.25);
  expect(container.querySelector('.oc-dark')).toBeInTheDocument();
  expect(screen.getByText('Annual leaders').style.fontSize).toBe('28px');
  expect(screen.getByText('Annual survey').style.fontSize).toBe('17px');

  await rerender({ darkMode: 'off' });

  expect(container.querySelector('.oc-dark')).not.toBeInTheDocument();
  expect(component.getInstance()).toBe(previous);
  expect(component.getInstance()?.getState().t).toBe(1.25);
});

it('delivers period crossings in order and stops notifying a removed callback', async () => {
  const clock = installFrameClock();
  onTestFinished(clock.restore);
  const first: RaceFrame['period'][] = [];
  const second: RaceFrame['period'][] = [];
  const { component, rerender, unmount } = render(Race, {
    props: { spec: playbackSpec, onperiod: (period) => first.push(period) },
  });
  const instance = component.getInstance();
  if (!instance) throw new Error('Race did not mount');

  instance.play();
  clock.pump(0);
  clock.pump(100);
  expect(first).toEqual([]);
  clock.pump(200);
  const period2021 = { index: 1, value: 2021, label: '2021' };
  expect(first).toEqual([period2021]);
  clock.pump(400);
  const period2022 = { index: 2, value: 2022, label: '2022' };
  expect(first).toEqual([period2021, period2022]);

  await rerender({ onperiod: (period) => second.push(period) });
  expect(component.getInstance()).toBe(instance);
  instance.seek(0);
  const period2020 = { index: 0, value: 2020, label: '2020' };
  expect(second).toEqual([period2020]);
  await rerender({ onperiod: undefined });
  instance.seek(1);
  expect(second).toEqual([period2020]);
  await rerender({ onperiod: (period) => first.push(period) });
  unmount();
  instance.seek(2);
  expect(first).toEqual([period2021, period2022]);
});

it('stops and destroys the real instance on unmount', () => {
  const { component, container, unmount } = render(Race, { props: { spec } });
  const host = container.firstElementChild;
  const instance = component.getInstance();
  expect(screen.getByRole('img')).toBeInTheDocument();
  instance?.seek(1.25);
  instance?.play();

  unmount();
  instance?.play();
  instance?.seek(0);

  expect(component.getInstance()).toBeNull();
  expect(host?.querySelector('svg')).toBeNull();
  expect(instance?.getState()).toMatchObject({ t: 1.25, playing: false });
});

it('forwards compile warnings to the current callback and propagates invalid specs', async () => {
  const first: string[] = [];
  const second: string[] = [];
  const { component, rerender } = render(Race, {
    props: { spec, onWarn: (message) => first.push(message) },
  });
  const instance = component.getInstance();
  const warns: RaceSpec = { ...spec, race: { ...spec.race, top: 2 } };
  await rerender({ spec: warns, onWarn: (message) => second.push(message) });

  expect(component.getInstance()).toBe(instance);
  expect(first).toEqual([]);
  expect(second).toEqual(['race.top is 2 but the data has 1 distinct keys. Showing at most 1.']);

  const invalid: RaceSpec = { ...spec, race: { top: 0 } };
  await expect(rerender({ spec: invalid })).rejects.toThrow(/top/);
});

it('routes race specs through Visualization', () => {
  render(Visualization, {
    props: {
      spec,
      theme: { fonts: { sizes: { title: 32 } } },
      darkMode: 'force',
      class: 'routed-race',
      style: 'width: 420px',
    },
  });

  const graphic = screen.getByRole('img', { name: 'Annual leaders' });
  const chart = graphic.closest('svg[role="group"]')!;
  expect(chart.closest('.routed-race')).toHaveStyle({ width: '420px' });
  expect(chart.closest('.oc-dark')).toBeInTheDocument();
  expect(within(chart).getByText('Annual leaders').style.fontSize).toBe('32px');
  expect(within(chart).getByRole('link', { name: 'OpenChart' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
});
