/** The mounted race behaves the same with timing in `race` and after `migrateRaceTiming`. */
import type { RaceConfig, RaceMarkType, RaceSpec } from '@opendata-ai/openchart-core';
import { migrateRaceTiming } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import type { RaceMountOptions } from '../../race-mount';
import {
  button,
  frames,
  host,
  mount,
  observeVisibility,
  scrub,
  spec,
  tick,
  useRaceHost,
} from './race-mount.test-support';

useRaceHost({ read: () => [640, 520], reset() {} });

const marks: RaceMarkType[] = ['bar', 'line', 'table'];

interface Form {
  form: 'legacy' | 'migrated';
  mark: RaceMarkType;
}
const forms: Form[] = marks.flatMap((mark) => [
  { form: 'legacy', mark },
  { form: 'migrated', mark },
]);

/** Mounts the form under test, checking that a migrated spec has no timing left in `race`. */
function mountForm(
  { form, mark }: Form,
  timing: RaceConfig,
  extra: Partial<RaceSpec> = {},
  options?: RaceMountOptions,
) {
  const legacy: RaceSpec = { ...spec, ...extra, mark, race: { top: 2, swap: 0, ...timing } };
  if (form === 'legacy') return { chart: mount(legacy, options), authored: legacy };
  const migrated = migrateRaceTiming(legacy).spec as RaceSpec;
  expect(migrated.race).toEqual({ top: 2, swap: 0 });
  expect(migrated.playback).toEqual(timing);
  return { chart: mount(migrated, options), authored: migrated };
}

/** What the control strip shows. */
function shown() {
  return {
    button: button().getAttribute('aria-label'),
    scrubber: scrub().value,
    period: scrub().getAttribute('aria-valuetext'),
  };
}

describe('createRace with migrated timing', () => {
  it.each(forms)('waits for Play, pauses and scrubs a $form $mark race', (form) => {
    const intersection = observeVisibility();
    const { chart } = mountForm(form, { duration: 2000, autoplay: false });
    intersection.fire(host, 1);
    expect(shown()).toEqual({ button: 'Play', scrubber: '0', period: '2020' });
    expect(frames.size).toBe(0);

    button().click();
    tick(0);
    tick(1250);
    expect(shown()).toEqual({ button: 'Pause', scrubber: '1.25', period: '2021' });
    button().click();
    tick(1900);
    expect(chart.getState()).toMatchObject({ t: 1.25, playing: false });

    scrub().value = '0.5';
    scrub().dispatchEvent(new Event('input', { bubbles: true }));
    expect(shown()).toEqual({ button: 'Play', scrubber: '0.5', period: '2020' });
    expect(chart.getState()).toMatchObject({ t: 0.5, playing: false });
  });

  it.each(forms)('starts a $form $mark race when it comes into view', (form) => {
    const intersection = observeVisibility();
    const { chart } = mountForm(form, { step: 1000, autoplay: 'visible' });
    expect(chart.getState()).toMatchObject({ t: 0, playing: false });
    intersection.fire(host, 0.5);
    tick(0);
    tick(500);
    expect(chart.getState()).toMatchObject({ t: 0.5, playing: true });
  });

  it.each(forms)('holds the last frame of a $form $mark race, then loops', (form) => {
    const { chart } = mountForm(form, {
      duration: 2000,
      holdEnd: 250,
      loop: true,
      autoplay: false,
    });
    chart.play();
    tick(0);
    tick(2000);
    tick(2249);
    expect(chart.getState()).toMatchObject({ t: 2, playing: true });
    tick(2250);
    expect(chart.getState()).toMatchObject({ t: 0, playing: true });
  });

  it.each(
    forms.flatMap((form) => [
      { ...form, mode: 'reduced motion' },
      { ...form, mode: 'animation: false' },
    ]),
  )('opens a $form $mark race paused on the last frame with $mode', ({ mode, ...form }) => {
    if (mode === 'reduced motion') window.happyDOM.settings.device.prefersReducedMotion = 'reduce';
    const extra: Partial<RaceSpec> = mode === 'animation: false' ? { animation: false } : {};
    const { chart } = mountForm(form, { duration: 2000, autoplay: true }, extra);
    expect(chart.getState()).toMatchObject({ t: 2, playing: false, ended: false });
    expect(shown()).toEqual({ button: 'Play', scrubber: '2', period: '2022' });
    expect(frames.size).toBe(0);
  });

  it.each(
    forms,
  )('keeps the playhead of a running $form $mark race through a theme change', (form) => {
    const { chart, authored } = mountForm(form, { duration: 2000, autoplay: false });
    chart.play();
    tick(0);
    tick(750);
    chart.setTheme({ darkMode: 'force' });
    expect(host.querySelector('.oc-race-root.oc-dark')).not.toBeNull();
    chart.update({ ...authored, theme: { fonts: { sizes: { title: 32 } } } });
    expect(chart.getState()).toMatchObject({ t: 0.75, playing: true });
    tick(1000);
    expect(chart.getState()).toMatchObject({ t: 1, playing: true });
  });

  it.each(marks)('swaps a running %s race to its migrated spec without a jump', (mark) => {
    const { chart, authored } = mountForm(
      { form: 'legacy', mark },
      { duration: 2000, holdEnd: 0, autoplay: false },
    );
    chart.setSpeed(2);
    chart.play();
    tick(0);
    tick(250);
    chart.update(migrateRaceTiming(authored).spec as RaceSpec);
    expect(chart.getState()).toMatchObject({ t: 0.5, playing: true, speed: 2 });
    tick(500);
    expect(chart.getState()).toMatchObject({ t: 1, playing: true, speed: 2 });
  });

  it.each(marks)('restores a recreated %s race at the saved playhead', (mark) => {
    const { chart, authored } = mountForm(
      { form: 'legacy', mark },
      { duration: 2000, autoplay: true },
    );
    chart.pause();
    chart.seek(1.25);
    const { t, playing, speed, ended } = chart.getState();
    chart.destroy();
    const next = mount(migrateRaceTiming(authored).spec as RaceSpec, {
      initialState: { t, playing, speed, ended },
    });
    expect(next.getState()).toMatchObject({ t: 1.25, playing: false });
    expect(shown()).toEqual({ button: 'Play', scrubber: '1.25', period: '2021' });
  });

  it.each(forms)('omits the control strip of a $form $mark race with controls off', (form) => {
    const warnings: string[] = [];
    mountForm(
      form,
      { controls: false, autoplay: false },
      {},
      {
        onWarn: (message) => warnings.push(message),
      },
    );
    expect(host.querySelector('button, input')).toBeNull();
    expect(warnings).toEqual([]);
  });
});
