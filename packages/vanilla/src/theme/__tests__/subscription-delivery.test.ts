import { describe, expect, it } from 'vitest';
import { readAppearance, watchAppearance } from '../appearance';
import type { HostClient } from '../contract';
import { subscribeHostTheme } from '../subscription';
import {
  element,
  mount,
  openPage,
  setColorScheme,
  subscriptions,
  usePages,
} from './subscription.test-support';

usePages();

describe('publisher attribute changes', () => {
  it('delivers an ancestor change to each mount below it on the next frame, sampling all before committing any', async () => {
    const page = openPage();
    const section = element(page, page.document.body, { class: 'publisher' });
    const elsewhere = element(page, page.document.body);
    const log: string[] = [];
    mount('chart', element(page, section), log);
    mount('table', element(page, element(page, section)), log);
    mount('other', element(page, elsewhere), log);
    expect(page.pendingFrames()).toBe(0);

    section.dataset.edition = 'evening';
    section.classList.add('late');
    section.style.setProperty('--oc-text', '#581525');
    await page.mutationsDelivered();
    expect(log).toEqual([]);
    expect(page.pendingFrames()).toBe(1);

    page.runFrame();
    expect(log).toEqual([
      'sample chart evening',
      'sample table evening',
      'commit chart 26',
      'commit table 26',
    ]);
    expect(page.pendingFrames()).toBe(0);
  });

  it('keeps the measurement family of a layer on an observed publisher refresh', async () => {
    const page = openPage();
    const host = element(page, page.document.body);
    const source = {
      theme: undefined,
      layer: [{ theme: { fonts: { family: 'Georgia, serif' } } }],
    };
    let current = readAppearance(host, source, {}, undefined, (value) => value.layer[0].theme);
    subscriptions.push(
      watchAppearance(
        host,
        () => current,
        (next) => {
          current = next;
        },
      ),
    );

    host.style.setProperty('--oc-title-size', '32px');
    await page.mutationsDelivered();
    page.runFrame();

    expect([current.hostTheme['--oc-title-size'], current.family]).toEqual([32, 'Georgia, serif']);
  });

  it('signals a change made on the host element itself', async () => {
    const page = openPage();
    const host = element(page, page.document.body);
    const log: string[] = [];
    mount('chart', host, log);

    host.dataset.edition = 'evening';
    await page.mutationsDelivered();
    page.runFrame();

    expect(log).toEqual(['sample chart evening', 'commit chart 26']);
  });

  it('ignores library bookkeeping, unrelated attributes and rendered descendants', async () => {
    const page = openPage();
    const section = element(page, page.document.body, {
      class: 'publisher oc-root',
      style: '--oc-text: #163848',
    });
    const host = element(page, section);
    const rendered = element(page, host, { class: 'oc-chart' });
    mount('chart', host, []);

    section.classList.add('oc-root');
    section.className = 'oc-root   publisher';
    section.setAttribute('style', '--oc-text:#163848; --_oc-text: #fff');
    section.style.setProperty('--_oc-title-size', '30px');
    host.dataset.ocRenderGen = '4';
    host.setAttribute('aria-label', 'Rail passengers');
    rendered.dataset.edition = 'evening';
    rendered.style.setProperty('--oc-text', '#000');
    await page.mutationsDelivered();

    expect(page.pendingFrames()).toBe(0);

    // The same element, with a public declaration this time.
    section.style.setProperty('--oc-text', '#581525');
    await page.mutationsDelivered();
    expect(page.pendingFrames()).toBe(1);
  });

  it('treats a removed or malformed style attribute as a change only when public declarations differ', async () => {
    const page = openPage();
    const section = element(page, page.document.body, { style: '--_oc-text: #fff' });
    const log: string[] = [];
    mount('chart', element(page, section), log);

    section.removeAttribute('style');
    section.setAttribute('style', ';;: ;--_oc-bg');
    await page.mutationsDelivered();
    expect(page.pendingFrames()).toBe(0);

    section.setAttribute('style', ';;--oc-title-size: 26px;;');
    await page.mutationsDelivered();
    page.runFrame();
    expect(log).toEqual(['sample chart none', 'commit chart 20']);
  });

  it('samples each mount once for a burst of changes in one frame', async () => {
    const page = openPage();
    const section = element(page, page.document.body);
    const log: string[] = [];
    mount('chart', element(page, section), log);

    section.dataset.edition = 'morning';
    await page.mutationsDelivered();
    section.dataset.edition = 'noon';
    page.document.body.classList.add('wide');
    section.dataset.edition = 'evening';
    await page.mutationsDelivered();
    expect(page.pendingFrames()).toBe(1);

    page.runFrame();
    expect(log).toEqual(['sample chart evening', 'commit chart 26']);
  });
});

describe('stale deliveries', () => {
  it('drops a queued delivery when the mount commits synchronously and rebinds', async () => {
    const page = openPage();
    const section = element(page, page.document.body);
    const log: string[] = [];
    const chart = mount('chart', element(page, section), log);

    section.dataset.edition = 'evening';
    await page.mutationsDelivered();
    expect(page.pendingFrames()).toBe(1);
    chart.subscription.rebind();

    expect(page.pendingFrames()).toBe(0);
    page.runFrame();
    expect(log).toEqual([]);
  });

  it("skips a sample read before another view's commit rebinds it", async () => {
    const page = openPage();
    const section = element(page, page.document.body);
    const log: string[] = [];
    let table: ReturnType<typeof mount> | undefined;
    // The chart's commit synchronously updates the table, as a framework re-render would.
    mount('chart', element(page, section), log, {
      onCommit: () => table?.subscription.rebind(),
    });
    table = mount('table', element(page, section), log);

    section.dataset.edition = 'evening';
    await page.mutationsDelivered();
    page.runFrame();

    expect(log).toEqual(['sample chart evening', 'sample table evening', 'commit chart 26']);
  });

  it("skips a mount disposed by an earlier view's commit", async () => {
    const page = openPage();
    const section = element(page, page.document.body);
    const log: string[] = [];
    let table: ReturnType<typeof mount> | undefined;
    mount('chart', element(page, section), log, {
      onCommit: () => table?.subscription.dispose(),
    });
    table = mount('table', element(page, section), log);

    section.dataset.edition = 'evening';
    await page.mutationsDelivered();
    page.runFrame();

    expect(log).toEqual(['sample chart evening', 'sample table evening', 'commit chart 26']);
  });

  it('never samples a mount disposed while an earlier view was being read', async () => {
    const page = openPage();
    const section = element(page, page.document.body);
    const log: string[] = [];
    let table: ReturnType<typeof mount> | undefined;
    mount('chart', element(page, section), log, {
      onSample: () => table?.subscription.dispose(),
    });
    table = mount('table', element(page, section), log);

    section.dataset.edition = 'evening';
    await page.mutationsDelivered();
    page.runFrame();

    expect(log).toEqual(['sample chart evening', 'commit chart 26']);
  });

  it("does not signal a mount with its own commit's writes, but does signal a mount nested inside it", async () => {
    const page = openPage();
    const section = element(page, page.document.body);
    const chartHost = element(page, section);
    const log: string[] = [];
    mount('chart', chartHost, log, {
      onCommit: (sample) =>
        chartHost.style.setProperty('--oc-title-size', `${sample.hostTheme['--oc-title-size']}px`),
    });
    mount('nested', element(page, chartHost), log);

    section.dataset.edition = 'evening';
    await page.mutationsDelivered();
    page.runFrame();
    await page.mutationsDelivered();
    page.runFrame();
    await page.mutationsDelivered();

    expect(log).toEqual([
      'sample chart evening',
      'sample nested evening',
      'commit chart 26',
      'commit nested 26',
      'sample nested evening',
      'commit nested 26',
    ]);
    expect(page.pendingFrames()).toBe(0);
  });

  it('does not signal a mount with the writes of its own synchronous update before rebind', async () => {
    const page = openPage();
    const host = element(page, page.document.body);
    const log: string[] = [];
    const chart = mount('chart', host, log);

    host.style.setProperty('--oc-title-size', '32px');
    host.classList.toggle('oc-dark', true);
    chart.subscription.rebind();
    await page.mutationsDelivered();

    expect(page.pendingFrames()).toBe(0);
  });
});

describe('failures', () => {
  it('serves every other mount and rethrows the original error when one sample fails', async () => {
    const page = openPage();
    const section = element(page, page.document.body);
    const log: string[] = [];
    const fault = new Error('publisher read failed');
    let failing = true;
    mount('chart', element(page, section), log, {
      onSample: () => {
        if (failing) throw fault;
      },
    });
    mount('table', element(page, section), log);

    section.dataset.edition = 'evening';
    await page.mutationsDelivered();
    expect(() => page.runFrame()).toThrow(fault);
    expect(log).toEqual(['sample table evening', 'commit table 26']);

    failing = false;
    section.dataset.edition = 'morning';
    await page.mutationsDelivered();
    page.runFrame();
    expect(log.slice(2)).toEqual([
      'sample chart morning',
      'sample table morning',
      'commit chart 20',
      'commit table 20',
    ]);
  });

  it('commits to later mounts after a commit fails and keeps the failing mount subscribed', async () => {
    const page = openPage();
    const section = element(page, page.document.body);
    const log: string[] = [];
    const fault = new TypeError('layout rejected');
    let failing = true;
    mount('chart', element(page, section), log, {
      onCommit: () => {
        if (failing) throw fault;
      },
    });
    mount('table', element(page, section), log);

    section.dataset.edition = 'evening';
    await page.mutationsDelivered();
    let thrown: unknown;
    try {
      page.runFrame();
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBe(fault);
    expect(log).toEqual([
      'sample chart evening',
      'sample table evening',
      'commit chart 26',
      'commit table 26',
    ]);

    failing = false;
    section.dataset.edition = 'morning';
    await page.mutationsDelivered();
    page.runFrame();
    expect(log.slice(4, 6)).toEqual(['sample chart morning', 'sample table morning']);
  });

  it('reports several failures in one frame together with each original error', async () => {
    const page = openPage();
    const section = element(page, page.document.body);
    const readFault = new Error('read failed');
    const commitFault = new Error('commit failed');
    mount('chart', element(page, section), [], {
      onSample: () => {
        throw readFault;
      },
    });
    mount('table', element(page, section), [], {
      onCommit: () => {
        throw commitFault;
      },
    });

    section.dataset.edition = 'evening';
    await page.mutationsDelivered();
    let thrown: unknown;
    try {
      page.runFrame();
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(AggregateError);
    expect((thrown as AggregateError).errors).toEqual([readFault, commitFault]);
    expect((thrown as AggregateError).message).toBe(
      '2 OpenChart host theme refreshes failed in one frame; each original error is in .errors.',
    );
  });

  it('propagates a failing mode read from subscribe without registering the mount', async () => {
    const page = openPage();
    const section = element(page, page.document.body);
    const fault = new Error('mode unavailable');
    let commits = 0;
    const client: HostClient = {
      mode: () => {
        throw fault;
      },
      sample: () => ({ hostTheme: {}, darkMode: false, issues: [] }),
      commit: () => {
        commits++;
      },
    };

    expect(() => subscribeHostTheme(element(page, section), client)).toThrow(fault);
    section.dataset.edition = 'evening';
    await page.mutationsDelivered();

    expect(page.pendingFrames()).toBe(0);
    expect(commits).toBe(0);
  });

  it('keeps the previous binding when mode fails during rebind', () => {
    const page = openPage();
    const fault = new Error('mode unavailable');
    const log: string[] = [];
    let failing = false;
    const chart = subscribeHostTheme(element(page, page.document.body), {
      mode: () => {
        if (failing) throw fault;
        return 'auto';
      },
      sample: () => ({ hostTheme: {}, darkMode: true, issues: [] }),
      commit: () => log.push('commit chart'),
    });
    subscriptions.push(chart);

    failing = true;
    expect(() => chart.rebind()).toThrow(fault);
    failing = false;
    setColorScheme(page, 'dark');
    page.runFrame();

    expect(log).toEqual(['commit chart']);
  });
});
