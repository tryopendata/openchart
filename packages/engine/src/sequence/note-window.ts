/** Fit bands before measuring their labels. Keep authored indices for placement diagnostics. */
import type { Annotation } from '@opendata-ai/openchart-core';
import { parseTemporalAnchor } from '../annotations/position';
import type { SequenceDomains } from './types';

function fit(a: number, b: number, [lo, hi]: SequenceDomains['x']) {
  if (Math.max(a, b) < lo || Math.min(a, b) > hi) return;
  return [Math.max(lo, Math.min(hi, a)), Math.max(lo, Math.min(hi, b))];
}

function fitNote(note: Annotation, domains: SequenceDomains): Annotation | undefined {
  if (note.type !== 'range') {
    if (note.x !== undefined) {
      const x = +parseTemporalAnchor(note.x);
      if (x < domains.x[0] || x > domains.x[1]) return;
    }
    if (note.y !== undefined && (+note.y < domains.y[0] || +note.y > domains.y[1])) return;
    return note;
  }
  const clipped = { ...note };
  if (note.x1 !== undefined && note.x2 !== undefined) {
    const x = fit(+parseTemporalAnchor(note.x1), +parseTemporalAnchor(note.x2), domains.x);
    if (!x) return;
    if (x.every(Number.isFinite)) {
      clipped.x1 = new Date(x[0]).toISOString();
      clipped.x2 = new Date(x[1]).toISOString();
    }
  }
  if (note.y1 !== undefined && note.y2 !== undefined) {
    const y = fit(+note.y1, +note.y2, domains.y);
    if (!y) return;
    [clipped.y1, clipped.y2] = y;
  }
  return clipped;
}

export function noteWindow(notes: Annotation[], domains: SequenceDomains) {
  const hiddenNotes = new Set<number>();
  const annotations = notes.map((note, i) => {
    const clipped = fitNote(note, domains);
    if (!clipped) hiddenNotes.add(i);
    return clipped ?? note;
  });
  return { annotations, hiddenNotes };
}
