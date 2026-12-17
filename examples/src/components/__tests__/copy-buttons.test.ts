/**
 * Characterization of the gallery's copy-to-clipboard buttons: each writes the
 * exact link, spec or theme text, flips its label to the copied state after a
 * successful write and back after the 1400ms reset.
 */
import { act, cleanup, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { themes } from '../../../.ladle/themes';
import { Theming } from '../../gallery/features-theming.stories';
import { Demo } from '../Demo';
import { Section } from '../Section';

/** The page the reader copies from: a search string to keep and a hash to replace. */
const PAGE_URL = 'https://gallery.test/docs/?story=bars#previous';

type HappyDomWindow = Window & { happyDOM: { setURL(url: string): void } };
const happyDOM = (window as unknown as HappyDomWindow).happyDOM;

/** Every text the page wrote to the system clipboard, in order. */
let written: string[];
let rejectWrites: boolean;
let originalUrl: string;

beforeEach(() => {
  vi.useFakeTimers();
  written = [];
  rejectWrites = false;
  originalUrl = location.href;
  happyDOM.setURL(PAGE_URL);
  const clipboard = {
    writeText: async (text: string) => {
      if (rejectWrites) throw new DOMException('Write permission denied.', 'NotAllowedError');
      written.push(text);
    },
  };
  vi.stubGlobal('navigator', { ...navigator, clipboard });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  happyDOM.setURL(originalUrl);
});

async function click(el: HTMLElement) {
  await act(async () => {
    el.click();
  });
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe('Section anchor button', () => {
  it('copies the section link, shows the copied label, resets after 1400ms', async () => {
    render(createElement(Section, { id: 'intro', title: 'Intro' }));
    await click(screen.getByRole('button', { name: 'Copy link to "Intro"' }));

    expect(written).toEqual(['https://gallery.test/docs/?story=bars#intro']);
    const btn = screen.getByRole('button', { name: 'Link copied' });
    expect(btn.getAttribute('title')).toBe('Link copied');

    await advance(1399);
    expect(screen.queryByRole('button', { name: 'Link copied' })).not.toBeNull();
    await advance(1);
    expect(screen.queryByRole('button', { name: 'Link copied' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Copy link to "Intro"' }).getAttribute('title')).toBe(
      'Copy link to this section',
    );
  });

  it('stays idle when the clipboard write rejects', async () => {
    rejectWrites = true;
    render(createElement(Section, { id: 'intro', title: 'Intro' }));
    await click(screen.getByRole('button', { name: 'Copy link to "Intro"' }));
    expect(written).toEqual([]);
    expect(screen.queryByRole('button', { name: 'Link copied' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Copy link to "Intro"' }).getAttribute('title')).toBe(
      'Copy link to this section',
    );
  });
});

describe('Demo link and spec buttons', () => {
  const spec = {
    type: 'chart',
    mark: 'bar',
    data: [{ a: 'x', b: 1 }],
    encoding: { x: { field: 'a', type: 'nominal' }, y: { field: 'b', type: 'quantitative' } },
  } as never;
  const props = { id: 'demo', title: 'Demo', specForPanel: spec, children: null };
  const SPEC_TEXT = `{
  "type": "chart",
  "mark": "bar",
  "data": [
    {
      "a": "x",
      "b": 1
    }
  ],
  "encoding": {
    "x": {
      "field": "a",
      "type": "nominal"
    },
    "y": {
      "field": "b",
      "type": "quantitative"
    }
  }
}`;

  it('link copy shows the link state only and resets after 1400ms', async () => {
    render(createElement(Demo, props));
    await click(screen.getByRole('button', { name: 'Copy link to "Demo"' }));
    expect(written).toEqual(['https://gallery.test/docs/?story=bars#demo']);
    expect(screen.queryByRole('button', { name: 'Link copied' })).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Copied' })).toBeNull();
    await advance(1400);
    expect(screen.queryByRole('button', { name: 'Link copied' })).toBeNull();
  });

  it('spec copy shows the spec state only and resets after 1400ms', async () => {
    render(createElement(Demo, props));
    await click(screen.getByRole('button', { name: 'Copy spec' }));
    expect(written).toEqual([SPEC_TEXT]);
    expect(screen.queryByRole('button', { name: 'Copied' })).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Link copied' })).toBeNull();
    await advance(1399);
    expect(screen.queryByRole('button', { name: 'Copied' })).not.toBeNull();
    await advance(1);
    expect(screen.queryByRole('button', { name: 'Copy spec' })).not.toBeNull();
  });

  it('copying the spec after the link replaces the link state', async () => {
    render(createElement(Demo, props));
    await click(screen.getByRole('button', { name: 'Copy link to "Demo"' }));
    await click(screen.getByRole('button', { name: 'Copy spec' }));
    expect(written).toEqual(['https://gallery.test/docs/?story=bars#demo', SPEC_TEXT]);
    expect(screen.queryByRole('button', { name: 'Copied' })).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Link copied' })).toBeNull();
    await advance(1400);
    expect(screen.queryByRole('button', { name: 'Copy spec' })).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Copy link to "Demo"' })).not.toBeNull();
  });
});

describe('Theming JsonPanel copy button', () => {
  it('copies the JSON, shows Copied, resets after 1400ms', async () => {
    // Demo mounts its children lazily; without an observer it mounts at once.
    vi.stubGlobal('IntersectionObserver', undefined);
    render(createElement(Theming));
    // The named-theme grid lists Default first, then Ink.
    const [, ink] = screen.getAllByRole('button', { name: 'Copy ThemeConfig' });
    await click(ink as HTMLElement);
    expect(written).toHaveLength(1);
    expect(JSON.parse(written[0] as string)).toEqual(themes.Ink);
    expect(written[0]).toBe(JSON.stringify(themes.Ink, null, 2));
    expect(screen.getAllByRole('button', { name: 'Copied' })).toHaveLength(1);
    await advance(1399);
    expect(screen.getAllByRole('button', { name: 'Copied' })).toHaveLength(1);
    await advance(1);
    expect(screen.queryByRole('button', { name: 'Copied' })).toBeNull();
  });

  it('copies an empty ThemeConfig for the library defaults', async () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    render(createElement(Theming));
    const [defaults] = screen.getAllByRole('button', { name: 'Copy ThemeConfig' });
    await click(defaults as HTMLElement);
    expect(written).toEqual(['{}']);
  });
});
