/**
 * Publisher host sampling: which `--oc-*` variables a mount picks up from its
 * scope, how they normalize, which are refused with an issue, and that the
 * owning window (not the global one) answers styles and the OS mode.
 * happy-dom does not inherit custom properties or evaluate calc(),
 * color-mix(), currentColor, cycles or modern color spaces, so those need a
 * real browser (e2e/invariants/publisher-theme.spec.ts).
 */

import { Window } from 'happy-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatConcreteColor, parseComputedColor } from '../css/color';
import { readHostTheme } from '../host';

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

/**
 * A host carrying the publisher class styled by `css`, in `doc`. The class
 * sits on the host itself because happy-dom does not inherit custom
 * properties into computed styles; inheritance from an ancestor scope is a
 * browser case.
 */
function publisherHost(css: string, doc: Document = document): HTMLElement {
  const style = doc.createElement('style');
  style.textContent = css;
  doc.head.append(style);
  const host = doc.createElement('div');
  host.className = 'publisher';
  doc.body.append(host);
  cleanups.push(() => {
    style.remove();
    host.remove();
  });
  return host;
}

/** A second window whose OS preference is `scheme`. */
function otherWindow(scheme: 'light' | 'dark'): Document {
  const view = new Window({ settings: { device: { prefersColorScheme: scheme } } });
  cleanups.push(() => view.happyDOM.abort());
  return view.document as unknown as Document;
}

describe('readHostTheme values', () => {
  it('returns only the variables the publisher set, resolved through aliases', () => {
    const host = publisherHost(`
      .publisher {
        --brand: #064983;
        --oc-series-1: var(--brand);
        --oc-text: rgb(22, 56, 72);
        --oc-title-size: 26px;
        --oc-title-weight: 700;
        --oc-font-family: "Inter", Arial, sans-serif;
      }
    `);
    expect(readHostTheme(host)).toEqual({
      hostTheme: {
        '--oc-font-family': '"Inter", Arial, sans-serif',
        '--oc-title-size': 26,
        '--oc-title-weight': 700,
        '--oc-text': '#163848',
        '--oc-series-1': '#064983',
      },
      darkMode: false,
      issues: [],
    });
  });

  it('reads nothing from a scope that sets no publisher variables', () => {
    const host = publisherHost('.publisher { color: red; font: 700 30px Georgia; }');
    expect(readHostTheme(host)).toEqual({ hostTheme: {}, darkMode: false, issues: [] });
  });

  it('converts rem and em lengths to pixels against the host font size', () => {
    const host = publisherHost(`
      .publisher { font-size: 18px; --oc-title-size: 1.5rem; --oc-subtitle-size: 1em; }
      .publisher span { font-size: 10px; }
    `);
    expect(readHostTheme(host).hostTheme).toEqual({
      '--oc-title-size': 24,
      '--oc-subtitle-size': 18,
    });
  });

  it('keeps zero where the role allows it and refuses it where it does not', () => {
    const host = publisherHost(`
      .publisher { --oc-endpoint-entry-gap: 0px; --oc-border-radius: 0px; --oc-title-size: 0px; }
    `);
    const sample = readHostTheme(host);
    expect(sample.hostTheme).toEqual({ '--oc-endpoint-entry-gap': 0, '--oc-border-radius': 0 });
    expect(sample.issues).toEqual([
      {
        path: '/hostTheme/--oc-title-size',
        message: '--oc-title-size must be from 1 to 512.',
        suggestion: 'Use a number of CSS pixels.',
      },
    ]);
  });

  it('keeps alpha as rgba and writes opaque colors as hex', () => {
    const host = publisherHost(`
      .publisher { --oc-gridline: #06498380; --oc-axis: rgba(0, 0, 0, 0.25); --oc-text: #ABC; }
    `);
    expect(readHostTheme(host).hostTheme).toEqual({
      '--oc-text': '#aabbcc',
      '--oc-gridline': 'rgba(6, 73, 131, 0.502)',
      '--oc-axis': 'rgba(0, 0, 0, 0.25)',
    });
  });

  it('refuses each malformed variable on its own and keeps the valid ones', () => {
    const host = publisherHost(`
      .publisher {
        --oc-text: not-a-color;
        --oc-bg: #ffffff80;
        --oc-gridline: #d9dfe2;
        --oc-title-size: 12%;
        --oc-subtitle-size: wide;
        --oc-title-weight: heavy;
        --oc-source-weight: 1200;
        --oc-font-family: url(https://example.test/font.woff);
        --oc-body-size: 14px;
      }
    `);
    const sample = readHostTheme(host);
    expect(sample.hostTheme).toEqual({ '--oc-body-size': 14, '--oc-gridline': '#d9dfe2' });
    expect(sample.issues).toEqual([
      {
        path: '/hostTheme/--oc-title-size',
        message:
          '--oc-title-size "12%" uses a percentage, which has no reference size for a theme role.',
        suggestion: 'Use a px, rem or em length such as 1.5rem.',
      },
      {
        path: '/hostTheme/--oc-title-weight',
        message: '--oc-title-weight "heavy" is not a font weight.',
        suggestion: 'Use a numeric font weight such as 600.',
      },
      {
        path: '/hostTheme/--oc-subtitle-size',
        message: '--oc-subtitle-size "wide" is not a CSS length.',
        suggestion: 'Use a px, rem or em length such as 1.5rem.',
      },
      {
        path: '/hostTheme/--oc-text',
        message: '--oc-text "not-a-color" is not a color this browser supports.',
        suggestion: 'Use a CSS color such as #1b2025 or oklch(0.3 0.02 230).',
      },
      {
        path: '/hostTheme/--oc-font-family',
        message: '--oc-font-family references a resource.',
        suggestion: 'Use a font list such as "Inter", system-ui, sans-serif.',
      },
      {
        path: '/hostTheme/--oc-source-weight',
        message: '--oc-source-weight must be from 1 to 1000.',
        suggestion: 'Use a numeric font weight such as 600.',
      },
      {
        path: '/hostTheme/--oc-bg',
        message: '--oc-bg must be opaque.',
        suggestion: 'Use an opaque concrete color such as "#ffffff".',
      },
    ]);
  });

  it('lets an inline declaration on the host override its scope', () => {
    const host = publisherHost('.publisher { --oc-title-size: 30px; }');
    host.style.setProperty('--oc-title-size', '25px', 'important');
    expect(readHostTheme(host).hostTheme).toEqual({ '--oc-title-size': 25 });
  });

  it('leaves the host exactly as it found it', () => {
    const host = publisherHost(`
      .publisher { --oc-text: #163848; --oc-title-size: 2rem; --oc-title-weight: bogus; }
    `);
    host.innerHTML = '<svg class="oc-chart"></svg><p>caption</p>';
    host.style.setProperty('--oc-gridline', '#d9dfe2');
    const markup = host.outerHTML;
    readHostTheme(host);
    expect(host.outerHTML).toBe(markup);
  });

  it('measures every declared role in one probe insertion', () => {
    const host = publisherHost(`
      .publisher { --oc-text: #163848; --oc-title-size: 2rem; --oc-gridline: #d9dfe2; }
    `);
    const observer = new MutationObserver(() => {});
    observer.observe(host, { childList: true });
    expect(Object.keys(readHostTheme(host).hostTheme)).toHaveLength(3);
    const records = observer.takeRecords();
    observer.disconnect();
    expect(records.flatMap((record) => [...record.addedNodes])).toHaveLength(1);
    expect(records.flatMap((record) => [...record.removedNodes])).toHaveLength(1);
  });

  it('reads no roles from a detached host', () => {
    const host = document.createElement('div');
    host.style.setProperty('--oc-title-size', '30px');
    expect(readHostTheme(host).hostTheme).toEqual({});
    expect(host.childNodes).toHaveLength(0);
  });
});

describe('readHostTheme in another document', () => {
  it('uses the styles and OS mode of the window that owns the host', () => {
    publisherHost('.publisher { --oc-text: #111111; --oc-title-size: 40px; }');
    const doc = otherWindow('dark');
    const host = publisherHost('.publisher { --oc-text: #f4f4ef; --oc-title-size: 22px; }', doc);
    expect(readHostTheme(host, 'auto')).toEqual({
      hostTheme: { '--oc-title-size': 22, '--oc-text': '#f4f4ef' },
      darkMode: true,
      issues: [],
    });
  });

  // happy-dom resolves an element's styles from its own document whichever window
  // is asked, so only the call itself shows which window answered.
  it('never asks the global window to compute styles for a host it does not own', () => {
    const doc = otherWindow('dark');
    const host = publisherHost('.publisher { --oc-text: #f4f4ef; --oc-title-size: 22px; }', doc);
    const global = vi.spyOn(window, 'getComputedStyle');
    const owner = vi.spyOn(doc.defaultView as Window, 'getComputedStyle');
    cleanups.push(() => {
      global.mockRestore();
      owner.mockRestore();
    });
    expect(readHostTheme(host, 'auto').hostTheme).toEqual({
      '--oc-title-size': 22,
      '--oc-text': '#f4f4ef',
    });
    expect(global).not.toHaveBeenCalled();
    expect(owner).toHaveBeenCalled();
  });

  it('follows a light OS preference in the owning window', () => {
    const host = publisherHost('.publisher {}', otherWindow('light'));
    expect(readHostTheme(host, 'auto').darkMode).toBe(false);
  });

  it('reads nothing from a document without a window and still honors force', () => {
    const doc = document.implementation.createHTMLDocument('detached');
    const host = doc.createElement('div');
    host.style.setProperty('--oc-title-size', '30px');
    doc.body.append(host);
    expect(readHostTheme(host, 'auto')).toEqual({ hostTheme: {}, darkMode: false, issues: [] });
    expect(readHostTheme(host, 'force').darkMode).toBe(true);
  });
});

describe('readHostTheme mode', () => {
  it.each([
    ['force', true],
    ['off', false],
    [undefined, false],
    ['dark', false],
    [true, false],
  ] as const)('resolves %s in a dark OS window to %s', (mode, dark) => {
    const host = publisherHost('.publisher {}', otherWindow('dark'));
    expect(readHostTheme(host, mode as never).darkMode).toBe(dark);
  });
});

describe('computed color parsing', () => {
  it.each([
    ['rgb(6, 73, 131)', '#064983'],
    ['rgba(6, 73, 131, 0.5)', 'rgba(6, 73, 131, 0.5)'],
    ['rgb(6 73 131 / 25%)', 'rgba(6, 73, 131, 0.25)'],
    ['#06498380', 'rgba(6, 73, 131, 0.502)'],
    ['color(srgb 0.0235 0.2863 0.5137)', '#064983'],
    ['color(srgb 0.0235 0.2863 0.5137 / 0.4)', 'rgba(6, 73, 131, 0.4)'],
    ['color(srgb 1.08 -0.02 0.5)', '#ff0080'],
  ])('reads %s as %s', (computed, concrete) => {
    const parsed = parseComputedColor(computed);
    expect(parsed && formatConcreteColor(parsed)).toBe(concrete);
  });

  it.each([
    'oklch(0.5 0.1 200)',
    'color(display-p3 1 0 0)',
    'rgb(1, 2)',
    'rgb(1 2 3 / 0.5 / 1)',
    'currentcolor',
    'red',
  ])('leaves %s for the browser to convert', (computed) => {
    expect(parseComputedColor(computed)).toBeUndefined();
  });
});
