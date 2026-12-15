/** Coordinate the first visible start and pause playback when the reader leaves. */
import { isSeen, SEEN_RATIO } from '../visibility';
import type { SequenceHost } from './bridge';
import type { SequencePlayer } from './types';

/** Watch the container across scene changes. An explicit command takes over for good. */
export class SequenceVisibility {
  private observer?: IntersectionObserver;
  private media?: MediaQueryList;
  private seen = false;
  // A manual start can precede the observer's first callback. A reported
  // viewport exit, on the other hand, blocks the clock until re-entry.
  private outside = false;

  get hidden() {
    return this.outside || document.hidden || document.visibilityState === 'hidden';
  }
  private waiting?: Promise<FontFaceSet>;
  private ready?: Promise<FontFaceSet>;
  private destroyed = false;

  constructor(
    private host: SequenceHost,
    private player: SequencePlayer,
    private pending: boolean,
  ) {
    this.media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    this.motionChanged();
    this.media?.addEventListener?.('change', this.motionChanged);
    document.addEventListener('visibilitychange', this.check);
    if (typeof IntersectionObserver === 'function') {
      this.observer = new IntersectionObserver(this.intersect, { threshold: [0, SEEN_RATIO, 1] });
      this.observer.observe(host.container);
    } else {
      this.seen = true;
      this.check();
    }
  }

  get pendingStart() {
    return this.pending;
  }

  cancelStart() {
    this.pending = false;
    this.waiting = undefined;
  }

  private motionChanged = () => {
    if (this.destroyed) return;
    if (this.media?.matches) this.cancelStart();
    this.player.setMotion(!this.media?.matches);
  };

  private intersect = (entries: IntersectionObserverEntry[]) => {
    if (this.destroyed) return;
    for (const entry of entries) {
      if (entry.target !== this.host.container) continue;
      this.outside = !entry.isIntersecting;
      this.seen = isSeen(entry);
      if (!entry.isIntersecting) this.player.pause();
    }
    this.check();
  };

  private waitForFonts(ready: Promise<FontFaceSet>) {
    if (this.waiting === ready) return;
    this.waiting = ready;
    ready.then(
      () => {
        if (this.waiting !== ready) return;
        this.ready = ready;
        this.check();
      },
      (cause) => {
        if (this.waiting !== ready) return;
        this.cancelStart();
        this.player.showBase();
        const problem = {
          code: 'fonts-unavailable',
          path: 'start',
          message: 'Font loading failed before the sequence could start.',
          suggestion: 'Check the chart fonts or start playback manually.',
        };
        Object.defineProperty(problem, 'cause', { value: cause });
        this.host.report(problem);
      },
    );
  }

  check = () => {
    if (this.destroyed) return;
    if (this.hidden || !this.host.container.isConnected) {
      this.player.pause();
      return;
    }
    if (!this.pending || !this.seen) return;
    const fonts = document.fonts;
    const ready = fonts?.ready;
    if (ready && fonts.status !== 'loaded' && this.ready !== ready) {
      this.waitForFonts(ready);
      return;
    }
    this.cancelStart();
    if (this.host.canPlay()) this.player.play();
  };

  destroy() {
    this.destroyed = true;
    this.cancelStart();
    this.observer?.disconnect();
    this.media?.removeEventListener?.('change', this.motionChanged);
    document.removeEventListener('visibilitychange', this.check);
  }
}
