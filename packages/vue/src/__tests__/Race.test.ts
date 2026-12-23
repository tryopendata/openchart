import type { RaceFrame, RaceSpec } from '@opendata-ai/openchart-core';
import { migrateRaceTiming } from '@opendata-ai/openchart-engine';
import type { RaceInstance } from '@opendata-ai/openchart-vanilla';
import { enableAutoUnmount, mount } from '@vue/test-utils';
import { afterEach, expect, it, onTestFinished } from 'vitest';
import { defineComponent, h, nextTick, shallowRef } from 'vue';
import { installFrameClock } from '../../../vanilla/src/__test-fixtures__/graph-frame-clock';
import { createFakeObserver } from '../../../vanilla/src/__test-fixtures__/visibility';
import { setObserverFactory } from '../../../vanilla/src/visibility';
import { Race, type RaceProps, Visualization, VizThemeProvider } from '../index';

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
  const { wrapper, getInstance, setProps } = renderRace({ spec: replaySpec });
  const previous = getInstance();
  previous.setSpeed(2);
  if (!autoplay) await wrapper.get('button[aria-label="Play"]').trigger('click');
  clock.pump(0);
  clock.pump(200);
  expect(previous.getState()).toMatchObject({ t: 2, playing: false, ended: true });

  await setProps({ theme: { fonts: { sizes: { title: 32 } } } });
  const current = getInstance();
  expect(current).toBe(previous);
  expect(current.getState()).toMatchObject({ t: 2, playing: false, ended: true, speed: 2 });
  await wrapper.get('button[aria-label="Play"]').trigger('click');
  expect(current.getState()).toMatchObject({ t: 0, playing: true, speed: 2 });

  clock.pump(300);
  clock.pump(400);
  expect(current.getState().t).toBe(1);
});

it('replays from the start after a completed race remounts', async () => {
  const clock = installFrameClock();
  onTestFinished(clock.restore);
  const replaySpec: RaceSpec = { ...playbackSpec, race: { ...playbackSpec.race, autoplay: true } };
  const { wrapper, getInstance, setProps } = renderRace({ spec: replaySpec });
  const previous = getInstance();
  previous.setSpeed(2);
  clock.pump(0);
  clock.pump(200);
  expect(previous.getState()).toMatchObject({ t: 2, playing: false, ended: true });

  await setProps({ autoResize: false });
  const current = getInstance();
  expect(current).not.toBe(previous);
  expect(current.getState()).toMatchObject({ t: 2, playing: false, ended: true, speed: 2 });
  await wrapper.get('button[aria-label="Play"]').trigger('click');
  expect(current.getState()).toMatchObject({ t: 0, playing: true, speed: 2 });

  clock.pump(300);
  clock.pump(400);
  expect(current.getState().t).toBe(1);
});

it('keeps the playhead and speed when a recreated race moves to a migrated spec', async () => {
  const { wrapper, getInstance, setProps } = renderRace({ spec: playbackSpec });
  const previous = getInstance();
  previous.seek(1.25);
  previous.setSpeed(2);
  const migrated = migrateRaceTiming(playbackSpec).spec as RaceSpec;
  expect(migrated).toMatchObject({
    race: { top: 1 },
    playback: { duration: 400, holdEnd: 0, autoplay: false },
  });

  await setProps({ spec: migrated, watermark: false });

  expect(getInstance()).not.toBe(previous);
  expect(getInstance().getState()).toMatchObject({ t: 1.25, playing: false, speed: 2 });
  expect(wrapper.get('input[type="range"]').attributes('aria-valuetext')).toBe('2021');
});

it('reuses the chart, controls and Play focus for an equal inline spec', async () => {
  // top: 2 over one key warns on every compile, so a redundant update would warn again.
  const warns: RaceSpec = { ...spec, race: { ...spec.race, top: 2 } };
  const warnings: string[] = [];
  const onWarn = (message: string) => warnings.push(message);
  const { getInstance, setProps, wrapper } = renderRace({ spec: warns, onWarn });
  document.body.append(wrapper.element);
  const chart = wrapper.get('svg[role="group"]').element;
  const play = wrapper.get<HTMLButtonElement>('button[aria-label="Play"]').element;
  play.focus();
  getInstance().seek(1.25);
  const warning = 'race.top is 2 but the data has 1 distinct keys. Showing at most 1.';
  expect(warnings).toEqual([warning]);

  await setProps({ spec: structuredClone(warns) });

  expect(wrapper.get('svg[role="group"]').element).toBe(chart);
  expect(wrapper.get('button[aria-label="Play"]').element).toBe(play);
  expect(document.activeElement).toBe(play);
  expect(wrapper.get('input[type="range"]').attributes('aria-valuetext')).toBe('2021');
  expect(warnings).toEqual([warning]);
});

it('keeps the instance and Play focus for an equal inline theme', async () => {
  const theme = { fonts: { sizes: { title: 32 } } };
  const { getInstance, setProps, wrapper } = renderRace({ spec, theme });
  document.body.append(wrapper.element);
  const instance = getInstance();
  const play = wrapper.get<HTMLButtonElement>('button[aria-label="Play"]').element;
  play.focus();
  expect(document.activeElement).toBe(play);

  await setProps({ theme: structuredClone(theme) });

  expect(getInstance()).toBe(instance);
  expect(wrapper.get('button[aria-label="Play"]').element).toBe(play);
  expect(document.activeElement).toBe(play);
});

it('preserves the speed set before playback starts after a theme change', async () => {
  const { getInstance, setProps } = renderRace({ spec });
  const previous = getInstance();
  previous.setSpeed(2);

  await setProps({ theme: { fonts: { sizes: { title: 32 } } } });

  expect(getInstance()).toBe(previous);
  expect(getInstance().getState()).toMatchObject({ t: 0, playing: false, speed: 2 });
});

it('moves the initial period subscription to the new instance on remount', async () => {
  const periods: RaceFrame['period'][] = [];
  const onPeriod = (period: RaceFrame['period']) => periods.push(period);
  const { getInstance, setProps, wrapper } = renderRace({ spec, onPeriod });
  const previous = getInstance();
  previous.seek(1);
  const period2021 = { index: 1, value: 2021, label: '2021' };
  expect(periods).toEqual([period2021]);

  await setProps({ watermark: false });

  const current = getInstance();
  expect(current).not.toBe(previous);
  expect(wrapper.findAll('svg[role="group"]')).toHaveLength(1);
  current.seek(2);
  previous.seek(0);
  expect(periods).toEqual([period2021, { index: 2, value: 2022, label: '2022' }]);
});

enableAutoUnmount(afterEach);

type VueRaceProps = RaceProps & { onPeriodOnce?: RaceProps['onPeriod'] };

function renderRace(
  initialProps: VueRaceProps,
  provider?: { theme: RaceProps['theme']; darkMode: 'force' },
) {
  const props = shallowRef(initialProps);
  const race = shallowRef<{ readonly instance: RaceInstance | null } | null>(null);
  const errors: unknown[] = [];
  const wrapper = mount(
    defineComponent(() => {
      const child = () => h(Race, { ...props.value, ref: race });
      return () => (provider ? h(VizThemeProvider, provider, { default: child }) : child());
    }),
    { global: { config: { errorHandler: (error) => errors.push(error) } } },
  );

  return {
    wrapper,
    errors,
    getInstance() {
      const instance = race.value?.instance;
      if (!instance) throw new Error('Race did not mount');
      return instance;
    },
    async setProps(next: Partial<VueRaceProps>) {
      props.value = { ...props.value, ...next };
      await nextTick();
    },
  };
}

it('mounts a playable race and forwards the wrapper props', () => {
  const { wrapper, getInstance } = renderRace({
    spec,
    class: 'reader-race',
    style: { width: '420px' },
    watermark: false,
  });

  expect(wrapper.get('svg[role="group"]').text()).toContain('Annual leaders');
  expect(wrapper.get('svg[role="group"]').text()).toContain('Alpha');
  expect(wrapper.get('input[type="range"]').attributes('aria-valuetext')).toBe('2020');
  expect(wrapper.classes()).toContain('reader-race');
  expect(wrapper.attributes('style')).toContain('width: 420px');
  expect(wrapper.text()).not.toContain('OpenChart');
  expect(getInstance().getState()).toMatchObject({ t: 0, playing: false });
});

it('updates the chart on the same instance and keeps the fractional playhead', async () => {
  const { wrapper, getInstance, setProps } = renderRace({ spec });
  const instance = getInstance();
  instance.seek(1.25);

  await setProps({ spec: updated });

  expect(wrapper.get('svg[role="group"] > .oc-graphic[role="img"]').attributes('aria-label')).toBe(
    'Updated leaders',
  );
  expect(wrapper.get('.oc-title').text()).toBe('Updated leaders');
  expect(getInstance()).toBe(instance);
  expect(instance.getState()).toMatchObject({ t: 1.25, playing: false });
});

it.each([true, false])('keeps t and playing=%s after a theme change', async (playing) => {
  const raceSpec = { ...spec, race: { ...spec.race, autoplay: !playing } };
  const { wrapper, getInstance, setProps } = renderRace({ spec: raceSpec });
  const previous = getInstance();
  previous.seek(1.25);
  previous.setSpeed(2);
  if (playing) previous.play();
  else previous.pause();

  await setProps({ theme: { fonts: { sizes: { title: 32 } } } });

  expect(getInstance()).toBe(previous);
  expect(getInstance().getState()).toMatchObject({ t: 1.25, playing, speed: 2 });
  expect(wrapper.get('.oc-title').attributes('style')).toContain('font-size: 32px');
});

it('keeps visibility autoplay pending after a dark mode change', async () => {
  const observer = createFakeObserver();
  setObserverFactory(observer.factory);
  try {
    const visible: RaceSpec = { ...spec, race: { ...spec.race, autoplay: 'visible' } };
    const { wrapper, getInstance, setProps } = renderRace({ spec: visible });
    const host = wrapper.element;
    const playing = () => getInstance().getState().playing;
    expect(playing()).toBe(false);

    await setProps({ darkMode: 'force' });

    expect(playing()).toBe(false);
    observer.fire(host, 0.5);
    expect(playing()).toBe(true);
  } finally {
    setObserverFactory(null);
  }
});

it('merges context theme and redraws when the resolved dark mode changes', async () => {
  const raceSpec = { ...spec, chrome: { title: 'Annual leaders', source: 'Annual survey' } };
  const { wrapper, getInstance, setProps } = renderRace(
    { spec: raceSpec, theme: { fonts: { sizes: { title: 28 } } } },
    { theme: { fonts: { sizes: { title: 34, small: 17 } } }, darkMode: 'force' },
  );
  const previous = getInstance();
  previous.seek(1.25);
  expect(wrapper.find('.oc-dark').exists()).toBe(true);
  expect(wrapper.get('.oc-title').attributes('style')).toContain('font-size: 28px');
  expect(wrapper.get('.oc-source').attributes('style')).toContain('font-size: 17px');

  await setProps({ darkMode: 'off' });

  expect(wrapper.find('.oc-dark').exists()).toBe(false);
  expect(getInstance()).toBe(previous);
  expect(getInstance().getState().t).toBe(1.25);
});

it('delivers period crossings in order and stops notifying a removed callback', async () => {
  const clock = installFrameClock();
  onTestFinished(clock.restore);
  const first: RaceFrame['period'][] = [];
  const second: RaceFrame['period'][] = [];
  const { getInstance, setProps, wrapper } = renderRace({
    spec: playbackSpec,
    onPeriod: (period) => first.push(period),
  });
  const instance = getInstance();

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

  await setProps({ onPeriod: (period) => second.push(period) });
  expect(getInstance()).toBe(instance);
  instance.seek(0);
  const period2020 = { index: 0, value: 2020, label: '2020' };
  expect(second).toEqual([period2020]);
  await setProps({ onPeriod: undefined });
  instance.seek(1);
  expect(second).toEqual([period2020]);
  await setProps({ onPeriod: (period) => first.push(period) });
  wrapper.unmount();
  instance.seek(2);
  expect(first).toEqual([period2021, period2022]);
});

it('stops and destroys the real instance on unmount', () => {
  const { wrapper, getInstance } = renderRace({ spec });
  const host = wrapper.element;
  const instance = getInstance();
  instance.seek(1.25);
  instance.play();

  wrapper.unmount();
  instance.play();
  instance.seek(0);

  expect(host.querySelector('svg')).toBeNull();
  expect(instance.getState()).toMatchObject({ t: 1.25, playing: false });
});

it('forwards compile warnings to the current callback and propagates invalid specs', async () => {
  const first: string[] = [];
  const second: string[] = [];
  const { errors, getInstance, setProps } = renderRace({
    spec,
    onWarn: (message) => first.push(message),
  });
  const instance = getInstance();
  const warns: RaceSpec = { ...spec, race: { ...spec.race, top: 2 } };
  await setProps({ spec: warns, onWarn: (message) => second.push(message) });

  expect(getInstance()).toBe(instance);
  expect(first).toEqual([]);
  expect(second).toEqual(['race.top is 2 but the data has 1 distinct keys. Showing at most 1.']);

  const invalid: RaceSpec = { ...spec, race: { top: 0 } };
  await setProps({ spec: invalid });
  expect(errors).toEqual([expect.objectContaining({ message: expect.stringContaining('top') })]);
});

it('routes race specs through Visualization', () => {
  const wrapper = mount(Visualization, {
    props: {
      spec,
      theme: { fonts: { sizes: { title: 32 } } },
      darkMode: 'force',
      class: 'routed-race',
      style: { width: '420px' },
    },
  });

  expect(wrapper.classes()).toContain('routed-race');
  expect(wrapper.attributes('style')).toContain('width: 420px');
  expect(wrapper.find('.oc-dark').exists()).toBe(true);
  expect(wrapper.get('svg[role="group"]').text()).toContain('Annual leaders');
  expect(wrapper.get('.oc-title').attributes('style')).toContain('font-size: 32px');
  expect(wrapper.text()).toContain('OpenChart');
  expect(wrapper.get('button').attributes('aria-label')).toBe('Play');
});

it('keeps a working race when a theme change comes with an invalid spec and applies both on recovery', async () => {
  const { wrapper, errors, getInstance, setProps } = renderRace({ spec });
  const instance = getInstance();
  instance.seek(1.25);

  const invalid: RaceSpec = { ...spec, race: { top: 0 } };
  await setProps({ spec: invalid, theme: { fonts: { sizes: { title: 32 } } } });

  expect(errors).toEqual([expect.objectContaining({ message: expect.stringContaining('top') })]);
  expect(getInstance()).toBe(instance);
  expect(wrapper.get('.oc-title').text()).toBe('Annual leaders');

  await setProps({ spec: updated });

  expect(getInstance()).toBe(instance);
  expect(getInstance().getState().t).toBe(1.25);
  expect(wrapper.get('.oc-title').text()).toBe('Updated leaders');
  expect(wrapper.get('.oc-title').attributes('style')).toContain('font-size: 32px');
});

it('applies the host style before a theme redraw with autoResize disabled', async () => {
  const { wrapper, setProps } = renderRace({ spec, style: { width: '400px' }, autoResize: false });
  const host = wrapper.element;
  if (!(host instanceof HTMLElement)) throw new Error('Race host did not mount');
  const widths: string[] = [];

  await setProps({
    spec: { ...spec, race: { ...spec.race, top: 2 } },
    theme: { fonts: { sizes: { title: 32 } } },
    style: { width: '500px' },
    onWarn: () => widths.push(host.style.width),
  });

  expect(widths).toEqual(['500px']);
});

const periodProps: Array<'onPeriod' | 'onPeriodOnce'> = ['onPeriod', 'onPeriodOnce'];

it.each(
  periodProps,
)('binds %s even when the same update contains an invalid spec', async (prop) => {
  const { errors, getInstance, setProps } = renderRace({ spec });
  const instance = getInstance();
  const periods: RaceFrame['period'][] = [];

  const invalid: RaceSpec = { ...spec, race: { top: 0 } };
  await setProps({ spec: invalid, [prop]: (value: RaceFrame['period']) => periods.push(value) });
  expect(errors).toHaveLength(1);

  await setProps({ spec: updated });

  expect(getInstance()).toBe(instance);
  const second = { index: 2, value: 2022, label: '2022' };
  const first = { index: 1, value: 2021, label: '2021' };
  instance.seek(1);
  instance.seek(2);
  expect(periods).toEqual(prop === 'onPeriodOnce' ? [first] : [first, second]);
});
