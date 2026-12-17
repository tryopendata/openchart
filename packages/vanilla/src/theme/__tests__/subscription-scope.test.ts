/**
 * The OS color scheme, reparenting across ancestors and documents, and teardown of every signal.
 *
 * subscribeHostTheme through its public contract: real happy-dom windows and documents, real
 * MutationObserver and matchMedia, with only the animation frame clock held by the test.
 */
import type { DarkMode } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { element, mount, openPage, setColorScheme, usePages } from './subscription.test-support';

usePages();

describe('OS color scheme', () => {
  it('resamples only automatic mounts, in one frame, when the OS scheme flips', () => {
    const page = openPage();
    const log: string[] = [];
    mount('auto-a', element(page, page.document.body), log, { mode: 'auto' });
    mount('auto-b', element(page, page.document.body), log, { mode: 'auto' });
    mount('forced', element(page, page.document.body), log, { mode: 'force' });
    mount('light', element(page, page.document.body), log, { mode: 'off' });

    expect(page.colorSchemeListeners()).toBe(1);
    setColorScheme(page, 'dark');
    expect(page.pendingFrames()).toBe(1);
    page.runFrame();

    expect(log).toEqual([
      'sample auto-a none',
      'sample auto-b none',
      'commit auto-a 20 dark',
      'commit auto-b 20 dark',
    ]);
  });

  it('keeps listening while any automatic mount remains', () => {
    const page = openPage();
    const log: string[] = [];
    const first = mount('first', element(page, page.document.body), log, { mode: 'auto' });
    mount('second', element(page, page.document.body), log, { mode: 'auto' });

    first.subscription.dispose();
    setColorScheme(page, 'dark');
    page.runFrame();

    expect(log).toEqual(['sample second none', 'commit second 20 dark']);
  });

  it('starts and stops following the OS as the accepted mode changes through rebind', () => {
    const page = openPage();
    const log: string[] = [];
    const chart = mount('chart', element(page, page.document.body), log, { mode: 'off' });

    setColorScheme(page, 'dark');
    setColorScheme(page, 'light');
    expect(page.pendingFrames()).toBe(0);
    expect(page.colorSchemeListeners()).toBe(0);

    chart.setMode('auto');
    chart.subscription.rebind();
    expect(page.colorSchemeListeners()).toBe(1);
    setColorScheme(page, 'dark');
    page.runFrame();
    expect(log).toEqual(['sample chart none', 'commit chart 20 dark']);

    chart.setMode('force');
    chart.subscription.rebind();
    expect(page.colorSchemeListeners()).toBe(0);
    setColorScheme(page, 'light');
    expect(page.pendingFrames()).toBe(0);
  });

  it('treats an unknown mode value as not automatic', () => {
    const page = openPage();
    const log: string[] = [];
    mount('chart', element(page, page.document.body), log, {
      mode: 'sometimes' as unknown as DarkMode,
    });

    setColorScheme(page, 'dark');

    expect(page.pendingFrames()).toBe(0);
  });
});

describe('reparenting and documents', () => {
  it('follows the new ancestors after a reparent and rebind', async () => {
    const page = openPage();
    const before = element(page, page.document.body);
    const after = element(page, page.document.body);
    const host = element(page, before);
    const log: string[] = [];
    const chart = mount('chart', host, log);

    after.append(host);
    chart.subscription.rebind();
    before.dataset.edition = 'morning';
    await page.mutationsDelivered();
    expect(page.pendingFrames()).toBe(0);
    expect(page.watchedElements().has(before)).toBe(false);

    after.dataset.edition = 'evening';
    await page.mutationsDelivered();
    page.runFrame();
    expect(log).toEqual(['sample chart evening', 'commit chart 26']);
  });

  it('retargets on the next queued sample when the mount has not rebound since moving', async () => {
    const page = openPage();
    const before = element(page, page.document.body);
    const after = element(page, page.document.body);
    const host = element(page, before);
    const log: string[] = [];
    mount('chart', host, log);

    after.append(host);
    page.document.body.dataset.edition = 'morning';
    await page.mutationsDelivered();
    page.runFrame();
    before.dataset.edition = 'noon';
    await page.mutationsDelivered();
    expect(page.pendingFrames()).toBe(0);
    expect(page.watchedElements().has(before)).toBe(false);

    after.dataset.edition = 'evening';
    await page.mutationsDelivered();
    page.runFrame();
    expect(log).toEqual([
      'sample chart morning',
      'commit chart 20',
      'sample chart evening',
      'commit chart 26',
    ]);
  });

  it('moves to the new document on rebind after the host is adopted into another window', async () => {
    const first = openPage();
    const second = openPage();
    const host = element(first, first.document.body);
    const log: string[] = [];
    const chart = mount('chart', host, log, { mode: 'auto' });

    const section = element(second, second.document.body);
    section.append(second.document.adoptNode(host));
    chart.subscription.rebind();

    first.document.body.dataset.edition = 'morning';
    setColorScheme(first, 'dark');
    await first.mutationsDelivered();
    expect(first.pendingFrames()).toBe(0);

    section.dataset.edition = 'evening';
    await second.mutationsDelivered();
    expect(second.pendingFrames()).toBe(1);
    setColorScheme(second, 'dark');
    second.runFrame();
    expect(log).toEqual(['sample chart evening', 'commit chart 26 dark']);
  });

  it('keeps each document to its own frames and mounts', async () => {
    const first = openPage();
    const second = openPage();
    const log: string[] = [];
    mount('first', element(first, first.document.body), log);
    mount('second', element(second, second.document.body), log);

    second.document.body.dataset.edition = 'evening';
    await second.mutationsDelivered();

    expect(first.pendingFrames()).toBe(0);
    second.runFrame();
    expect(log).toEqual(['sample second evening', 'commit second 26']);
  });

  it('returns an inert subscription for a document without a window', () => {
    const page = openPage();
    const detached = page.document.implementation.createHTMLDocument('');
    const host = detached.createElement('div');
    detached.body.append(host);
    const log: string[] = [];
    const chart = mount('chart', host, log, { mode: 'auto' });

    host.dataset.edition = 'evening';
    chart.subscription.rebind();
    chart.subscription.dispose();

    expect(log).toEqual([]);
  });
});

describe('teardown', () => {
  it('stops observing document font loads after the final subscriber leaves', async () => {
    const page = openPage();
    const active = new Set<EventListener>();
    Object.defineProperty(page.document, 'fonts', {
      value: {
        ready: Promise.resolve(),
        addEventListener(type: string, listener: EventListener) {
          if (type === 'loading') active.add(listener);
        },
        removeEventListener(type: string, listener: EventListener) {
          if (type === 'loading') active.delete(listener);
        },
      },
    });
    const log: string[] = [];
    const a = mount('chart', element(page, page.document.body), log);
    const b = mount('map', element(page, page.document.body), log);
    a.subscription.dispose();
    for (const listener of active) listener(new Event('loading'));
    await Promise.resolve();
    page.runFrame();
    expect(log).toEqual(['sample map none', 'commit map 20']);
    b.subscription.dispose();
    expect(active).toEqual(new Set());
  });

  it('cancels queued work when the last mount leaves and stops observing', async () => {
    const page = openPage();
    const section = element(page, page.document.body);
    const log: string[] = [];
    const chart = mount('chart', element(page, section), log, { mode: 'auto' });

    section.dataset.edition = 'evening';
    await page.mutationsDelivered();
    expect(page.pendingFrames()).toBe(1);
    chart.subscription.dispose();
    chart.subscription.dispose();

    expect(page.pendingFrames()).toBe(0);
    expect(page.watchedElements()).toEqual(new Set());
    expect(page.colorSchemeListeners()).toBe(0);
    section.dataset.edition = 'morning';
    setColorScheme(page, 'dark');
    await page.mutationsDelivered();
    expect(page.pendingFrames()).toBe(0);
    chart.subscription.rebind();
    expect(page.pendingFrames()).toBe(0);
    expect(log).toEqual([]);
  });

  it('keeps queued work for the mounts that remain', async () => {
    const page = openPage();
    const section = element(page, page.document.body);
    const log: string[] = [];
    const chart = mount('chart', element(page, section), log);
    mount('table', element(page, section), log);

    section.dataset.edition = 'evening';
    await page.mutationsDelivered();
    chart.subscription.dispose();
    page.runFrame();

    expect(log).toEqual(['sample table evening', 'commit table 26']);
  });

  it('keeps a change queued for one mount when another leaves in the same task', async () => {
    const page = openPage();
    const left = element(page, page.document.body);
    const right = element(page, page.document.body);
    const log: string[] = [];
    const chart = mount('chart', element(page, left), log);
    mount('table', element(page, right), log);

    right.dataset.edition = 'evening';
    chart.subscription.dispose();
    await page.mutationsDelivered();
    page.runFrame();

    expect(log).toEqual(['sample table evening', 'commit table 26']);
  });

  it('serves a new mount after the document registry was torn down', async () => {
    const page = openPage();
    const section = element(page, page.document.body);
    const log: string[] = [];
    mount('old', element(page, section), log).subscription.dispose();
    mount('new', element(page, section), log);

    section.dataset.edition = 'evening';
    await page.mutationsDelivered();
    page.runFrame();

    expect(log).toEqual(['sample new evening', 'commit new 26']);
  });

  it('watches only each host and its ancestors, and releases them as mounts leave', () => {
    const page = openPage();
    const { body, documentElement } = page.document;
    const section = element(page, body);
    const elsewhere = element(page, body);
    const chartHost = element(page, section);
    const tableHost = element(page, elsewhere);
    const chart = mount('chart', chartHost, []);
    const table = mount('table', tableHost, []);

    expect(page.watchedElements()).toEqual(
      new Set([chartHost, section, body, documentElement, tableHost, elsewhere]),
    );
    expect(page.observedSubtree()).toBe(false);

    chart.subscription.dispose();
    expect(page.watchedElements()).toEqual(new Set([tableHost, elsewhere, body, documentElement]));
    table.subscription.dispose();
    expect(page.watchedElements()).toEqual(new Set());
  });
});
