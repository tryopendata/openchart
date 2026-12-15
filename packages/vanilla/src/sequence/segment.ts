/** Prepare one reversible SVG transition, including the labels outside the plot clip. */
import type { SequenceInterval } from '@opendata-ai/openchart-core';
import { makeGhost, numAttr } from '../motion/element-tween';
import { mix, reproject } from './projection';
import type { MotionScene, Painter, PreparePaint } from './types';

type Sample = (p: number) => void;
interface Labels {
  scene: MotionScene;
  samples: Sample[];
  ghosts: Element[];
}

function ghost(labels: Labels, source: Element, parent: Element) {
  const copy = makeGhost(source, parent);
  labels.ghosts.push(copy);
  for (const node of [copy, ...copy.querySelectorAll('*')]) {
    for (const name of node.getAttributeNames()) {
      if (name.startsWith('data-') || name === 'role' || name === 'aria-pressed')
        node.removeAttribute(name);
    }
  }
  return copy;
}

function attribute(labels: Labels, el: Element, name: string, from: number, to: number) {
  if (from === to) return;
  const final = el.getAttribute(name);
  labels.samples.push((p) => {
    if (p !== 1) el.setAttribute(name, String(mix(from, to, p)));
    else if (final === null) el.removeAttribute(name);
    else el.setAttribute(name, final);
  });
}

function fade(labels: Labels, el: Element, entering: boolean) {
  const opacity = numAttr(el, 'opacity') ?? 1;
  if (entering) attribute(labels, el, 'opacity', 0, opacity);
  else labels.samples.push((p) => el.setAttribute('opacity', String(opacity * (1 - p))));
}

// A zoom can move the last visible observation from December to June. The
// two rings belong to different points, even though the series key survives.
function projectAnchor(labels: Labels, el: Element, entering: boolean, fadeAnchor: boolean) {
  const { from, to } = labels.scene;
  const own = entering ? to : from;
  const other = entering ? from : to;
  const leader = el.classList.contains('oc-endpoint-leader');
  const xAttr = leader ? 'x2' : 'cx';
  const yAttr = leader ? 'y2' : 'cy';
  const x = Number(el.getAttribute(xAttr));
  const y = Number(el.getAttribute(yAttr));
  const otherX = reproject(x, own.layout.xInvert!, other.layout.xInvert!);
  const otherY = reproject(y, own.layout.yInvert!, other.layout.yInvert!);
  const a = own.plotClip;
  const b = other.plotClip;
  const row = !fadeAnchor && !leader ? el.parentElement : null;
  const rowOpacity = row ? (numAttr(row, 'opacity') ?? 1) : 1;
  const margin = Math.max(1, numAttr(el, 'r') ?? 4);
  labels.samples.push((p) => {
    const t = entering ? 1 - p : p;
    const cx = mix(x, otherX, t);
    const cy = mix(y, otherY, t);
    el.setAttribute(xAttr, String(cx));
    el.setAttribute(yAttr, String(cy));
    // The label column is outside the plot clip. Fade its ring and leader
    // over the last few pixels instead of drawing them across the margins.
    const outside = Math.max(
      mix(a.x, b.x, t) - cx,
      cx - mix(a.x + a.width, b.x + b.width, t),
      mix(a.y, b.y, t) - cy,
      cy - mix(a.y + a.height, b.y + b.height, t),
      0,
    );
    const visibility = Math.max(0, 1 - outside / margin);
    const opacity = entering ? p : 1 - p;
    // Fade an entering or departing series name within one label row of
    // the plot edge. Otherwise the name can precede its line by half a zoom.
    if (row && t > 0)
      row.setAttribute('opacity', String(rowOpacity * opacity * Math.max(0, 1 - outside / 36)));
    if (t === 0) el.removeAttribute('opacity');
    else el.setAttribute('opacity', String(visibility * (fadeAnchor ? opacity : 1)));
  });
}

// A leader or date can appear on just one side of a change. Its row still
// follows both swatches, including collision offsets and gutter changes.
function followRow(
  labels: Labels,
  el: Element,
  before: Element,
  after: Element,
  entering: boolean,
) {
  const a = before.querySelector('.oc-endpoint-swatch-line');
  const b = after.querySelector('.oc-endpoint-swatch-line');
  if (!a || !b) return;
  for (const axis of ['x', 'y']) {
    const start = `${axis}1`;
    const name = el.hasAttribute(start) ? start : axis;
    const value = numAttr(el, name);
    if (value === undefined) continue;
    const delta = Number(b.getAttribute(start)) - Number(a.getAttribute(start));
    if (entering) attribute(labels, el, name, value - delta, value);
    else labels.samples.push((p) => el.setAttribute(name, String(value + delta * p)));
  }
}

function move(labels: Labels, source: Element, target: Element, copy?: Element) {
  for (const name of ['x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy']) {
    const from = numAttr(source, name);
    const to = numAttr(target, name);
    if (from === undefined || to === undefined || from === to) continue;
    for (const el of copy ? [target, copy] : [target]) {
      attribute(labels, el, name, from, to);
      // Each wrapped line carries an absolute x, overriding the text node's x.
      if (name === 'x')
        for (const span of el.querySelectorAll('tspan[x]')) attribute(labels, span, name, from, to);
    }
  }
}

function moveLabel(labels: Labels, before: Element, after: Element, parent: Element) {
  if (
    before.textContent === after.textContent &&
    before.childElementCount === after.childElementCount
  )
    return move(labels, before, after);
  // Two numbers on one baseline can read as a third value. Clear the old
  // glyphs before the new ones become legible, keeping the baseline moving.
  const copy = ghost(labels, before, parent);
  const original = after.getAttribute('opacity');
  const incoming = numAttr(after, 'opacity') ?? 1;
  const outgoing = numAttr(copy, 'opacity') ?? 1;
  labels.samples.push((p) => {
    copy.setAttribute('opacity', String(outgoing * Math.max(0, 1 - 2 * p)));
    if (p === 1 && original === null) after.removeAttribute('opacity');
    else after.setAttribute('opacity', String(incoming * Math.max(0, 2 * p - 1)));
  });
  move(labels, before, after, copy);
}

function endpoint(labels: Labels, before: Element, after: Element) {
  const { from, to } = labels.scene;
  const leading = after.getAttribute('data-endpoint-side') === 'leading';
  const observation = (target: typeof from) => {
    const ep = target.layout.endpointLabels;
    return (leading ? ep?.leading : ep?.entries)?.find(
      (entry) => entry.seriesKey === after.getAttribute('data-endpoint-key'),
    )?.source?.datum;
  };
  const retained = observation(from) === observation(to);
  const old = new Map(Array.from(before.children, (child) => [child.getAttribute('class'), child]));
  for (const child of Array.from(after.children)) {
    const role = child.getAttribute('class');
    const previous = old.get(role);
    const anchor = role === 'oc-endpoint-marker' || role === 'oc-endpoint-leader';
    if (previous && (!anchor || retained)) {
      moveLabel(labels, previous, child, after);
      old.delete(role);
      continue;
    }
    followRow(labels, child, before, after, true);
    if (anchor) projectAnchor(labels, child, true, true);
    else fade(labels, child, true);
  }
  for (const child of old.values()) {
    const copy = ghost(labels, child, after);
    followRow(labels, copy, before, after, false);
    if (child.matches('.oc-endpoint-marker,.oc-endpoint-leader'))
      projectAnchor(labels, copy, false, true);
    else fade(labels, copy, false);
  }
}

function labelKey(el: Element) {
  const side = el.getAttribute('data-endpoint-side');
  const key =
    el.getAttribute('data-endpoint-key') ??
    el.getAttribute('data-label-key') ??
    el.getAttribute('data-chrome-key') ??
    el.getAttribute('data-series') ??
    el.getAttribute('data-legend-label') ??
    el.textContent;
  return JSON.stringify([el.getAttribute('class'), side, key]);
}

function labelNodes(svg: Element) {
  return svg.querySelectorAll(
    '[data-endpoint-key],[data-label-key],.oc-series-summary,.oc-subtitle,.oc-legend > *',
  );
}

function prepareLabels(scene: MotionScene): Painter {
  const labels: Labels = { scene, samples: [], ghosts: [] };
  const old = new Map(Array.from(labelNodes(scene.source), (el) => [labelKey(el), el]));
  for (const el of labelNodes(scene.svg)) {
    const key = labelKey(el);
    const before = old.get(key);
    old.delete(key);
    if (!before) {
      fade(labels, el, true);
      for (const anchor of el.querySelectorAll('.oc-endpoint-marker,.oc-endpoint-leader'))
        projectAnchor(labels, anchor, true, false);
    } else if (el.hasAttribute('data-endpoint-key')) endpoint(labels, before, el);
    else if (el.classList.contains('oc-legend-entry')) {
      attribute(
        labels,
        el,
        'opacity',
        numAttr(before, 'opacity') ?? 1,
        numAttr(el, 'opacity') ?? 1,
      );
      Array.from(el.children).forEach((child, i) => {
        if (before.children[i]) move(labels, before.children[i], child);
      });
    } else moveLabel(labels, before, el, scene.svg);
  }
  for (const el of old.values()) {
    const copy = ghost(labels, el, scene.svg);
    fade(labels, copy, false);
    for (const anchor of copy.querySelectorAll('.oc-endpoint-marker,.oc-endpoint-leader'))
      projectAnchor(labels, anchor, false, false);
  }
  return {
    paint(p) {
      for (const sample of labels.samples) sample(p);
    },
    dispose() {
      this.paint(1);
      for (const copy of labels.ghosts) copy.remove();
    },
  };
}

/** Install the source synchronously and sample all tracks at the caller's eased progress. */
export function createSegment(
  scene: MotionScene,
  _interval: SequenceInterval,
  painters: PreparePaint[],
): Painter {
  // Core has already sampled the authored interval. No edit delay, label
  // tail or separate easing pass belongs here.
  const tracks = [prepareLabels(scene), ...painters.map((prepare) => prepare(scene))];
  scene.svg.classList.add('oc-transitioning');
  function paint(p: number) {
    for (const track of tracks) track.paint(p);
  }
  paint(0);
  return {
    paint,
    dispose() {
      for (const track of tracks) track.dispose();
      tracks.length = 0;
      scene.svg.classList.remove('oc-transitioning');
    },
  };
}
