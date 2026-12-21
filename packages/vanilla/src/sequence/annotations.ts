/** Project notes between two views and sample their overlapping reveals from one eased clock. */
import type { Annotation, Point, ResolvedAnnotation } from '@opendata-ai/openchart-core';
import type { SequenceTarget } from '@opendata-ai/openchart-engine';
import { clamp01 } from '../motion/easing';
import { makeGhost, removeGhost } from '../motion/element-tween';
import { bindAnnotationGeometry } from '../renderers/annotations';
import { underRange } from '../renderers/range-layer';
import { createSVGElement, setAttrs } from '../renderers/svg-dom';
import { prepareAxes } from './axes';
import { mix, project, reproject } from './projection';
import type { MotionScene, Painter } from './types';

function between(p: number, start: number, end: number) {
  return clamp01((p - start) / (end - start));
}

function bindReveal(group: SVGElement, text: boolean, fill: SVGElement | null) {
  const dot = group.querySelectorAll(
    '.oc-annotation-dot, .oc-annotation-footnote-marker, .oc-annotation-footnote-number',
  );
  const labels = group.querySelectorAll(
    '.oc-annotation-label, .oc-annotation-subtitle, .oc-annotation-bg',
  );
  const leaders = group.querySelectorAll('.oc-annotation-connector');
  const style = group.getAttribute('style');
  group.setAttribute('data-oc-note-motion', '');
  return {
    sample(p: number) {
      const ring = between(p, 0, 0.45);
      const trace = between(p, 0.08, 0.8);
      const label = between(p, text ? 0.22 : 0.1, 1);
      const settle = text ? 3 * (1 - label) : 0;
      group.style.setProperty('--oc-note-dot', String(ring));
      group.style.setProperty('--oc-note-scale', String(mix(0.85, 1, ring)));
      group.style.setProperty('--oc-note-leader', String(trace));
      group.style.setProperty('--oc-note-label', String(label));
      group.style.setProperty('--oc-note-dy', `${settle}px`);
      for (const el of dot) el.setAttribute('opacity', String(ring));
      for (const el of labels) el.setAttribute('opacity', String(label));
      for (const el of leaders) el.setAttribute('opacity', String(trace));
      fill?.setAttribute('opacity', String(p));
      return { settle, trace };
    },
    dispose() {
      group.removeAttribute('data-oc-note-motion');
      if (style === null) group.removeAttribute('style');
      else group.setAttribute('style', style);
      for (const el of [...dot, ...labels, ...leaders]) el.removeAttribute('opacity');
      fill?.removeAttribute('opacity');
    },
  };
}

function delta(a: Point, b: Point): Point {
  return { x: b.x - a.x, y: b.y - a.y };
}

function offset(d: Point, t: number): Point {
  return { x: d.x * t, y: d.y * t };
}

function anchor(note: ResolvedAnnotation) {
  return note.label?.connector?.endpoint ?? note.dot ?? note.label;
}

// Epoch milliseconds and calendar years follow the engine's temporal anchor convention.
function dateValue(x: unknown) {
  return typeof x === 'number' && Math.abs(x) >= 10_000 ? x : Date.parse(String(x));
}

/** A position offset belongs to the artwork, not to the scale being projected. */
function textDelta(note: ResolvedAnnotation, own: SequenceTarget, other: SequenceTarget): Point {
  const spec = own.annotations[note.specIndex!];
  if (spec?.type !== 'text') return { x: 0, y: 0 };
  const at = note.label?.connector?.endpoint ?? note.dot;
  const x = own.layout.xInvert!;
  const y = own.layout.yInvert!;
  const date = dateValue(spec.x);
  const px = at ? at.x - (spec.connectorOffset?.to?.dx ?? 0) : project(x, date);
  const py = at ? at.y - (spec.connectorOffset?.to?.dy ?? 0) : project(y, Number(spec.y));
  return {
    x: reproject(px, x, other.layout.xInvert!) - px,
    y: reproject(py, y, other.layout.yInvert!) - py,
  };
}

// The annotation layer extends into the margins so labels can clear the axes.
// A departing anchor must still fade as it crosses the moving plot boundary.
function viewport(own: SequenceTarget, other: SequenceTarget, t: number) {
  const a = own.plotClip,
    b = other.plotClip;
  const left = mix(a.x, b.x, t),
    top = mix(a.y, b.y, t);
  const right = left + mix(a.width, b.width, t),
    bottom = top + mix(a.height, b.height, t);
  return {
    x: (x: number) => Math.min(right, Math.max(left, x)),
    y: (y: number) => Math.min(bottom, Math.max(top, y)),
    visibility(x: number, y: number, x2 = x, y2 = y) {
      const outside = Math.max(
        left - Math.max(x, x2),
        Math.min(x, x2) - right,
        top - Math.max(y, y2),
        Math.min(y, y2) - bottom,
        0,
      );
      return clamp01(1 - outside / 12);
    },
  };
}

// The engine clips settled bands for label placement. During zoom, project
// both authored edges first and clip only after interpolating the frame.
function authoredBounds(target: SequenceTarget, spec: Annotation | undefined, a: Point, b: Point) {
  if (spec?.type !== 'range') return [a, b];
  const start = { ...a },
    end = { ...b };
  if (spec.x1 !== undefined && spec.x2 !== undefined) {
    const x1 = dateValue(spec.x1),
      x2 = dateValue(spec.x2);
    start.x = project(target.layout.xInvert!, Math.min(x1, x2));
    end.x = project(target.layout.xInvert!, Math.max(x1, x2));
  }
  if (spec.y1 !== undefined && spec.y2 !== undefined) {
    const y1 = Number(spec.y1),
      y2 = Number(spec.y2);
    start.y = project(target.layout.yInvert!, Math.max(y1, y2));
    end.y = project(target.layout.yInvert!, Math.min(y1, y2));
  }
  return [start, end];
}

function bandMotion(
  shape: SVGElement | null,
  note: ResolvedAnnotation,
  own: SequenceTarget,
  other: SequenceTarget,
  peer?: ResolvedAnnotation,
) {
  const rect = note.rect;
  const line = note.line;
  if (!shape || (!rect && !line)) return;
  const spec = own.annotations[note.specIndex!];
  const a = line?.start ?? rect!;
  const b = line?.end ?? { x: a.x + rect!.width, y: a.y + rect!.height };
  const dataX = spec?.type === 'range' ? spec.x1 !== undefined : a.x === b.x;
  const dataY = spec?.type === 'range' ? spec.y1 !== undefined : a.y === b.y;
  const to = (pt: Point, end: boolean) => ({
    x: dataX
      ? reproject(pt.x, own.layout.xInvert!, other.layout.xInvert!)
      : other.layout.area.x + (end ? other.layout.area.width : 0),
    y: dataY
      ? reproject(pt.y, own.layout.yInvert!, other.layout.yInvert!)
      : other.layout.area.y + (end ? other.layout.area.height : 0),
  });
  const c = peer?.line?.start ?? peer?.rect ?? to(a, false);
  const d =
    peer?.line?.end ??
    (peer?.rect ? { x: c.x + peer.rect.width, y: c.y + peer.rect.height } : to(b, true));
  const [start, end] = authoredBounds(own, spec, a, b);
  const [otherStart, otherEnd] = authoredBounds(other, spec, c, d);
  const align = note.label?.style.textAnchor;
  const dx =
    align === 'middle' ? (c.x - a.x + d.x - b.x) / 2 : align === 'end' ? d.x - b.x : c.x - a.x;
  const shift = {
    x: dx,
    y: spec?.type === 'refline' && spec.labelAnchor === 'bottom' ? d.y - b.y : c.y - a.y,
  };
  return {
    shift,
    paint(t: number, label: Point) {
      const x = mix(start.x, otherStart.x, t),
        y = mix(start.y, otherStart.y, t);
      const x2 = mix(end.x, otherEnd.x, t),
        y2 = mix(end.y, otherEnd.y, t);
      const clip = viewport(own, other, t);
      const left = clip.x(x),
        // Vertical rules reach their label rows above the plot, even on the settled frame.
        top = line && !dataY ? y : clip.y(y),
        right = clip.x(x2),
        bottom = clip.y(y2);
      if (rect && peer?.rect) {
        // Clipping moves each edge independently. Follow the same edge that
        // positions the label on the two settled bands.
        const startDelta = left - mix(a.x, c.x, t);
        const endDelta = right - mix(b.x, d.x, t);
        label.x +=
          align === 'middle'
            ? (startDelta + endDelta) / 2
            : align === 'end'
              ? endDelta
              : startDelta;
        label.y += top - mix(a.y, c.y, t);
      }
      if (rect) setAttrs(shape, { x: left, y: top, width: right - left, height: bottom - top });
      else setAttrs(shape, { x1: left, y1: top, x2: right, y2: bottom });
      return clip.visibility(x, y, x2, y2);
    },
  };
}

function bindNote(
  group: SVGElement,
  note: ResolvedAnnotation,
  own: SequenceTarget,
  other: SequenceTarget,
  peer?: ResolvedAnnotation,
  underlay = underRange(group),
) {
  const geometry = bindAnnotationGeometry(group, note);
  const shape =
    underlay ?? group.querySelector<SVGElement>('rect.oc-annotation-range, .oc-annotation-line');
  const reveal = peer ? undefined : bindReveal(group, note.type === 'text', shape);
  const band = bandMotion(shape, note, own, other, peer);
  const at = anchor(note);
  const otherAnchor = peer && anchor(peer);
  const movement =
    at && otherAnchor ? delta(at, otherAnchor) : (band?.shift ?? textDelta(note, own, other));
  // A zoom can put the point near the right edge, flipping its number to the left.
  const disc = note.footnote && peer?.footnote ? delta(note.footnote, peer.footnote) : undefined;
  // A placement change can swap text anchors. The ink box has a stable left edge.
  const label = note.bounds && peer?.bounds ? delta(note.bounds, peer.bounds) : movement;
  return {
    paint(t: number) {
      const shift = offset(movement, t);
      const ink = offset(label, t);
      const visibility =
        band?.paint(t, ink) ??
        (reveal && at ? viewport(own, other, t).visibility(at.x + shift.x, at.y + shift.y) : 1);
      const { settle, trace } = reveal?.sample((1 - t) * visibility) ?? { settle: 0, trace: 1 };
      geometry(shift, ink, settle, trace, disc && offset(disc, t));
    },
    dispose() {
      reveal?.dispose();
    },
  };
}

function indexNotes(root: SVGElement, target: SequenceTarget) {
  const byId = new Map(target.layout.annotations.map((n) => [n.id, n]));
  const notes = new Map<string, { note: ResolvedAnnotation; group: SVGElement }>();
  for (const group of root.querySelectorAll<SVGElement>(
    '.oc-annotation[data-annotation-id]:not(.oc-note-target)',
  )) {
    const id = group.getAttribute('data-annotation-id')!;
    const note = byId.get(id);
    if (note) notes.set(id, { note, group });
  }
  return notes;
}

function ghost(source: SVGElement, layer: SVGElement) {
  const el = makeGhost(source, layer) as SVGElement;
  el.removeAttribute('role');
  el.removeAttribute('aria-label');
  for (const key of el.getAttributeNames()) {
    if (key.startsWith('data-annotation-') || key.startsWith('data-note-')) el.removeAttribute(key);
  }
  return el;
}

function footnotes({ source, svg }: MotionScene, ghosts: SVGElement[]) {
  const notes = new Map(
    Array.from(source.querySelectorAll<SVGElement>('.oc-footnotes'), (el) => [
      el.getAttribute('data-note-id'),
      el,
    ]),
  );
  const paints: ((p: number) => void)[] = [];
  const enters: SVGElement[] = [];
  for (const el of svg.querySelectorAll<SVGElement>('.oc-footnotes')) {
    const id = el.getAttribute('data-note-id');
    const before = notes.get(id);
    if (before && before.textContent === el.textContent) {
      notes.delete(id);
      const y = (row: SVGElement) =>
        Number(row.querySelector('.oc-footnote-body')?.getAttribute('y'));
      const dy = y(before) - y(el);
      paints.push((p) => el.setAttribute('transform', `translate(0 ${dy * (1 - p)})`));
    } else {
      enters.push(el);
      paints.push((p) => el.setAttribute('opacity', String(between(p, 0.22, 1))));
    }
  }
  for (const el of notes.values()) {
    const copy = ghost(el, svg.querySelector<SVGElement>('.oc-chrome') ?? svg);
    ghosts.push(copy);
    paints.push((p) => copy.setAttribute('opacity', String(between(1 - p, 0.22, 1))));
  }
  return {
    paint(p: number) {
      for (const paint of paints) paint(p);
    },
    dispose() {
      for (const el of enters) el.removeAttribute('opacity');
      for (const el of svg.querySelectorAll('.oc-footnotes')) el.removeAttribute('transform');
    },
  };
}

function exitLayer(svg: SVGElement, ghosts: SVGElement[], under = false) {
  const name = under ? 'oc-annotations-under' : 'oc-annotations';
  const current = svg.querySelector<SVGElement>(`.${name}`);
  if (current) return current;
  const layer = createSVGElement('g');
  layer.setAttribute('class', name);
  const parent = svg.querySelector('.oc-graphic') ?? svg;
  if (under) parent.prepend(layer);
  else parent.appendChild(layer);
  ghosts.push(layer);
  return layer;
}

/** Sample both the annotation layer and its axes from canonical endpoint scenes. */
export function prepareAnnotations(scene: MotionScene): Painter {
  const { source, svg, from, to } = scene;
  const axes = prepareAxes(scene);
  const before = indexNotes(source, from);
  const ghosts: SVGElement[] = [];
  const footer = footnotes(scene, ghosts);
  const live: Painter[] = [],
    exits: Painter[] = [];
  for (const [id, { note, group }] of indexNotes(svg, to)) {
    const peer = before.get(id)?.note;
    const retained =
      peer &&
      note.footnoteIndex === peer.footnoteIndex &&
      note.label?.visible === peer.label?.visible;
    live.push(bindNote(group, note, to, from, retained ? peer : undefined));
    if (retained) before.delete(id);
  }
  let layer: SVGElement | undefined;
  for (const { note, group } of before.values()) {
    layer ??= exitLayer(svg, ghosts);
    const copy = ghost(group, layer);
    ghosts.push(copy);
    const rect = underRange(group);
    const underlay = rect && ghost(rect, exitLayer(svg, ghosts, true));
    if (underlay) ghosts.push(underlay);
    exits.push(bindNote(copy, note, from, to, undefined, underlay));
  }
  function paint(p: number) {
    axes.paint(p);
    footer.paint(p);
    for (const note of live) note.paint(1 - p);
    for (const note of exits) note.paint(p);
  }
  return {
    paint,
    dispose() {
      paint(1);
      axes.dispose();
      footer.dispose();
      for (const note of live) note.dispose();
      for (const el of ghosts) removeGhost(el);
    },
  };
}
