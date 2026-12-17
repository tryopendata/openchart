/**
 * Late fallback faces: a face registered or loaded after the first render can change the drawn
 * text without changing any CSS token, so a mount's accepted appearance must pick it up. These run
 * the real subscription and appearance code in a happy-dom window; only the document's FontFaceSet
 * is faked, because happy-dom has none.
 */
import type { ThemeConfig } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { type Appearance, readAppearance, redrawsAppearance, watchAppearance } from '../appearance';
import { element, openPage, type Page, subscriptions, usePages } from './subscription.test-support';

usePages();

interface Face {
  family: string;
  status: 'unloaded' | 'loading' | 'loaded' | 'error';
}

/** A FontFaceSet with only the members the theme code reads: faces, ready and `loading`. */
function installFonts(page: Page) {
  const faces: Face[] = [];
  const loading = new Set<EventListener>();
  Object.defineProperty(page.document, 'fonts', {
    configurable: true,
    value: {
      ready: Promise.resolve(),
      get size() {
        return faces.length;
      },
      forEach(callback: (face: Face) => void) {
        for (const face of faces) callback(face);
      },
      addEventListener(type: string, listener: EventListener) {
        if (type === 'loading') loading.add(listener);
      },
      removeEventListener(type: string, listener: EventListener) {
        if (type === 'loading') loading.delete(listener);
      },
    },
  });
  return {
    faces,
    /** Fire `loading` as the browser does for a new face, then let `ready` settle. */
    async load(...added: Face[]) {
      faces.push(...added);
      for (const listener of loading) listener(new Event('loading'));
      await page.document.fonts.ready;
    },
  };
}

type Source = { theme?: ThemeConfig };

const lateTitle: Source = {
  theme: { chrome: { title: { fontFamily: '"Absent", "Late Face", monospace' } } },
};

/** One accepted appearance per mount, replaced only through the subscription's commit. */
function watch(page: Page, source: Source) {
  const host = element(page, page.document.body);
  const accepted: Appearance<Source>[] = [readAppearance(host, source, {})];
  subscriptions.push(
    watchAppearance(
      host,
      () => accepted[accepted.length - 1],
      (next) => accepted.push(next),
    ),
  );
  return accepted;
}

describe('late fallback faces', () => {
  it('remeasures when a face named in a chrome stack finishes loading after the first render', async () => {
    const page = openPage();
    const fonts = installFonts(page);
    const accepted = watch(page, lateTitle);
    const face: Face = { family: 'Late Face', status: 'loaded' };

    await fonts.load(face);
    page.runFrame();

    expect(accepted).toHaveLength(2);
    const [first, next] = accepted;
    expect(first.faces).toEqual([]);
    expect(next.faces).toEqual([face]);
    expect(next.family).toBe(first.family);
    expect(next.compile.measureText).not.toBe(first.compile.measureText);
  });

  it('matches a quoted face family against the stack regardless of case', async () => {
    const page = openPage();
    const fonts = installFonts(page);
    const accepted = watch(page, lateTitle);
    const face: Face = { family: '"LATE FACE"', status: 'loaded' };

    await fonts.load(face);
    page.runFrame();

    expect(accepted.map((appearance) => appearance.faces)).toEqual([[], [face]]);
  });

  it('keeps the accepted appearance for a loaded face outside every stack or one still loading', async () => {
    const page = openPage();
    const fonts = installFonts(page);
    const accepted = watch(page, lateTitle);
    const pending: Face = { family: 'Late Face', status: 'loading' };

    await fonts.load({ family: 'Unrelated Sans', status: 'loaded' }, pending);
    page.runFrame();
    expect(accepted).toHaveLength(1);

    // The same face settling is a change, so the absence above was not for lack of a signal.
    pending.status = 'loaded';
    await fonts.load();
    page.runFrame();
    expect(accepted.map((appearance) => appearance.faces)).toEqual([[], [pending]]);
  });

  it('invalidates measurements when a loaded face is replaced by another of the same family', async () => {
    const page = openPage();
    const fonts = installFonts(page);
    const original: Face = { family: 'Late Face', status: 'loaded' };
    fonts.faces.push(original);
    const accepted = watch(page, lateTitle);
    const replacement: Face = { family: 'Late Face', status: 'loaded' };

    fonts.faces.splice(0, 1);
    await fonts.load(replacement);
    page.runFrame();

    expect(accepted.map((appearance) => appearance.faces)).toEqual([[original], [replacement]]);
    expect(accepted[1].faces[0]).toBe(replacement);
    expect(accepted[1].compile.measureText).not.toBe(accepted[0].compile.measureText);
  });

  it('reuses the measurement when a resample finds the same faces', () => {
    const page = openPage();
    const fonts = installFonts(page);
    fonts.faces.push({ family: 'Late Face', status: 'loaded' });
    const host = element(page, page.document.body);
    const first = readAppearance(host, lateTitle, {});

    const again = readAppearance(host, lateTitle, {}, first);

    expect(again.faces).toBe(first.faces);
    expect(again.compile.measureText).toBe(first.compile.measureText);
  });

  it('redraws a face-only change passively, without repeating the compile diagnostics', async () => {
    const page = openPage();
    const fonts = installFonts(page);
    const accepted = watch(page, lateTitle);

    await fonts.load({ family: 'Late Face', status: 'loaded' });
    page.runFrame();

    const [first, next] = accepted;
    expect(next.faces).not.toBe(first.faces);
    expect(redrawsAppearance(next, first)).toBe(true);
    // A real input change on the same mount is not a passive redraw.
    const georgia: Source = { theme: { fonts: { family: 'Georgia' } } };
    const edited = readAppearance(next.document.body, georgia, {});
    expect(redrawsAppearance(edited, next)).toBe(false);
  });
});
