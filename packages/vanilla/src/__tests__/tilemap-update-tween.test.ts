/**
 * Tile map data updates tween through the shared element tween (Seam B).
 * Geography is fixed, so tiles only recolour: fill, fill-opacity and the
 * labels' inline fill.
 */

import type { AnimationSpec, TileMapSpec } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { type FrameClock, installFrameClock } from '../__test-fixtures__/graph-frame-clock';
import { createTileMap, type TileMapInstance } from '../tilemap-mount';
import { stubReducedMotion } from './motion.test-support';

const MOTION: AnimationSpec = { enter: false, update: { duration: 400 } };
/** BEFORE -> AFTER recolours six elements (the CA and NY rects and their labels); one fewer snaps. */
const CAP = 5;

const spec = (
  data: Record<string, number | null>,
  animation: AnimationSpec = MOTION,
): TileMapSpec => ({ type: 'tilemap', animation, data });

const BEFORE = { CA: 1, TX: 5, NY: 9 };
const AFTER = { CA: 9, TX: 5, NY: 1 };

let clock: FrameClock;
const instances: TileMapInstance[] = [];

function mount(s: TileMapSpec): { container: HTMLElement; chart: TileMapInstance } {
  const container = createContainer();
  const chart = createTileMap(container, s, { autoResize: false });
  instances.push(chart);
  return { container, chart };
}

const tileRect = (c: HTMLElement, state: string) =>
  c.querySelector(`.oc-tilemap-tile[data-state="${state}"] rect`)!;
const codeLabel = (c: HTMLElement, state: string) =>
  c.querySelector<SVGTextElement>(`.oc-tilemap-tile[data-state="${state}"] text`)!;

// The default encoding is one hue at a value-scaled fill-opacity.
const opacity = (c: HTMLElement, state: string) =>
  Number(tileRect(c, state).getAttribute('fill-opacity'));

const markup = (c: HTMLElement) =>
  c.querySelector('svg')!.outerHTML.replace(/oc-[a-z-]+-\d+/g, 'ID');

/** Every tile's fill, fill-opacity and label colour, in drawing order. */
const paint = (c: HTMLElement) =>
  [...c.querySelectorAll('.oc-tilemap-tile[data-state]')].map((tile) => {
    const rect = tile.querySelector('rect')!;
    return [
      tile.getAttribute('data-state'),
      rect.getAttribute('fill'),
      rect.getAttribute('fill-opacity'),
      tile.querySelector<SVGTextElement>('text')?.style.getPropertyValue('fill'),
    ].join(' ');
  });

/** CA, TX and NY over three months: CA falls while NY rises. */
const timed = (): TileMapSpec => ({
  type: 'tilemap',
  animation: MOTION,
  data: ['2020-01-01', '2020-02-01', '2020-03-01'].flatMap((month, period) => [
    { code: 'CA', month, rate: 9 - 4 * period },
    { code: 'TX', month, rate: 5 },
    { code: 'NY', month, rate: 1 + 4 * period },
  ]),
  encoding: {
    state: { field: 'code', type: 'nominal' },
    value: { field: 'rate', type: 'quantitative' },
    time: { field: 'month', type: 'temporal' },
  },
  playback: { autoplay: false },
});

beforeEach(() => {
  clock = installFrameClock();
});

afterEach(() => {
  for (const chart of instances.splice(0)) chart.destroy();
  clock.restore();
  document.body.innerHTML = '';
});

describe('tile map update tween', () => {
  it('writes the from-state synchronously, before the first frame', () => {
    const { container, chart } = mount(spec(BEFORE));
    const before = opacity(container, 'CA');
    chart.update(spec(AFTER));
    const fresh = mount(spec(AFTER)).container;
    expect(opacity(fresh, 'CA')).not.toBe(before);
    expect(opacity(container, 'CA')).toBe(before);
  });

  it('recolours tiles and labels through intermediate values, ending equal to a fresh render', () => {
    const { container, chart } = mount(spec(BEFORE));
    const from = opacity(container, 'CA');
    const fromLabel = codeLabel(container, 'CA').style.getPropertyValue('fill');
    chart.update(spec(AFTER));
    const fresh = mount(spec(AFTER)).container;
    const to = opacity(fresh, 'CA');

    clock.pump(0);
    clock.pump(200);
    const mid = opacity(container, 'CA');
    expect(mid).toBeGreaterThan(Math.min(from, to));
    expect(mid).toBeLessThan(Math.max(from, to));
    // The label flips from dark to light text as the tile darkens, passing
    // through the colours between.
    const toLabel = codeLabel(fresh, 'CA').style.getPropertyValue('fill');
    expect([fromLabel, toLabel]).toEqual(['#111111', '#ffffff']);
    const [r, g, b] = (
      codeLabel(container, 'CA').style.getPropertyValue('fill').match(/\d+/g) ?? []
    ).map(Number);
    expect(r).toBeGreaterThan(0x11);
    expect(r).toBeLessThan(0xff);
    expect([g, b]).toEqual([r, r]);

    clock.pump(5000);
    expect(markup(container)).toBe(markup(fresh));
  });

  it('recolours a categorical tile through the colours between', () => {
    const colors = { high: '#ee4a73', low: '#06b6d4' };
    const categorical = (data: Record<string, string>): TileMapSpec => ({
      ...spec({}),
      data,
      colors,
    });
    const { container, chart } = mount(categorical({ CA: 'high', TX: 'low' }));
    chart.update(categorical({ CA: 'low', TX: 'low' }));
    const fresh = mount(categorical({ CA: 'low', TX: 'low' })).container;
    const fill = (c: HTMLElement) => tileRect(c, 'CA').getAttribute('fill');
    expect(fill(fresh)).toBe(colors.low);
    // The from-state is the old colour, written in rgb() form.
    expect(fill(container)).toBe('rgb(238, 74, 115)');

    clock.pump(0);
    clock.pump(200);
    const [r, g, b] = (fill(container)!.match(/\d+/g) ?? []).map(Number);
    // Red falls from 0xee toward 0x06 while green and blue rise.
    expect(r).toBeLessThan(0xee);
    expect(r).toBeGreaterThan(0x06);
    expect(g).toBeGreaterThan(0x4a);
    expect(b).toBeGreaterThan(0x73);

    clock.pump(5000);
    expect(markup(container)).toBe(markup(fresh));
  });

  it('shows the playback frame at once when an update adds time, and its controls drive it', () => {
    const { container, chart } = mount(spec(BEFORE));
    const staticPaint = paint(container);
    chart.update(timed());
    const fresh = mount(timed());
    // A time spec's motion is the playback: no recolour from the static tiles.
    expect(paint(fresh.container)).not.toEqual(staticPaint);
    expect(paint(container)).toEqual(paint(fresh.container));
    const stateLabels = () =>
      ['CA', 'TX', 'NY'].map((state) =>
        container.querySelector(`[data-state="${state}"]`)?.getAttribute('aria-label'),
      );
    expect(stateLabels()).toEqual(['California: 9', 'Texas: 5', 'New York: 1']);
    expect(chart.playback).not.toBeNull();

    chart.playback!.seek(2);
    fresh.chart.playback!.seek(2);
    expect(stateLabels()).toEqual(['California: 1', 'Texas: 5', 'New York: 9']);
    clock.pump(0);
    clock.pump(200);
    expect(paint(container)).toEqual(paint(fresh.container));
    clock.pump(5000);
    expect(markup(container)).toBe(markup(fresh.container));
  });

  it('snaps when more tiles and labels would recolour than update.maxMarks allows', () => {
    const capped = (n: number): AnimationSpec => ({
      enter: false,
      update: { duration: 400, maxMarks: n },
    });
    const { container, chart } = mount(spec(BEFORE, capped(CAP)));
    chart.update(spec(AFTER, capped(CAP)));
    expect(markup(container)).toBe(markup(mount(spec(AFTER, capped(CAP))).container));

    // Near miss: one more slot and the same update tweens.
    const roomy = mount(spec(BEFORE, capped(CAP + 1)));
    const before = opacity(roomy.container, 'CA');
    roomy.chart.update(spec(AFTER, capped(CAP + 1)));
    expect(opacity(roomy.container, 'CA')).toBe(before);
  });

  it('snaps when update motion is off', () => {
    const off: AnimationSpec = { enter: false, update: false };
    const { container, chart } = mount(spec(BEFORE, off));
    chart.update(spec(AFTER, off));
    expect(markup(container)).toBe(markup(mount(spec(AFTER, off)).container));
  });

  it('snaps an update that lands while the entrance plays', () => {
    const animated: AnimationSpec = { update: { duration: 400 } };
    const { container, chart } = mount(spec(BEFORE, animated));
    expect(container.querySelector('svg.oc-animate')).not.toBeNull();
    chart.update(spec(AFTER, animated));
    const fresh = mount(spec(AFTER, MOTION)).container;
    expect(opacity(container, 'CA')).toBe(opacity(fresh, 'CA'));
  });

  it('snaps under reduced motion', () => {
    stubReducedMotion();
    const { container, chart } = mount(spec(BEFORE));
    chart.update(spec(AFTER));
    expect(markup(container)).toBe(markup(mount(spec(AFTER)).container));
  });

  it('snaps to the final state when destroy or a resize interrupts it', () => {
    const { container, chart } = mount(spec(BEFORE));
    chart.update(spec(AFTER));
    clock.pump(0);
    clock.pump(100);
    chart.resize();
    expect(markup(container)).toBe(markup(mount(spec(AFTER)).container));
  });
});
