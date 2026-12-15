/** Sample full line paths and dots between two preflighted SVG views. */
import type { SequenceTarget } from '@opendata-ai/openchart-engine';
import { makeGhost, numAttr } from '../motion/element-tween';
import { mix, reproject } from './projection';
import type { MotionScene, Painter } from './types';

type Sample = (p: number) => void;
interface DrawnMark {
  path?: string;
  pixels: number[];
  hidden: boolean;
  root: SVGElement;
  shape: SVGElement;
}

// The engine's D3 curves use absolute coordinate pairs, including cubic controls.
// Keep the commands between them so a second M never becomes a connecting stroke.
const coordinate = /[-+]?\d*\.?\d+(?:e[-+]?\d+)?/gi;

function indexMarks(svg: SVGElement, target: SequenceTarget) {
  const layer = svg.querySelector<SVGElement>('.oc-marks');
  if (!layer) throw new Error('Sequence scene requires an SVG marks layer.');
  const nodes = new Map<string, SVGElement>();
  for (const root of layer.querySelectorAll<SVGElement>(
    '.oc-mark-line[data-key],circle.oc-mark-point[data-key]',
  )) {
    const type = root.classList.contains('oc-mark-line') ? 'line' : 'point';
    nodes.set(`${type}/${root.getAttribute('data-key')}`, root);
  }
  const marks = new Map<string, DrawnMark>();
  for (const mark of target.drawMarks) {
    if (mark.type !== 'line' && mark.type !== 'point') continue;
    const key = `${mark.type}/${mark.key}`;
    const root = nodes.get(key);
    const shape = mark.type === 'line' ? root?.querySelector('path') : root;
    if (!root || !shape) throw new Error(`Missing SVG ${key} in sequence view ${target.id}.`);
    const pixels =
      mark.type === 'point' ? [mark.cx, mark.cy] : mark.path!.match(coordinate)!.map(Number);
    marks.set(key, {
      path: mark.type === 'line' ? mark.path : undefined,
      pixels,
      hidden: numAttr(shape, 'opacity') === 0,
      root,
      shape,
    });
  }
  return { layer, marks };
}

function projectPairs(pixels: number[], from: SequenceTarget, to: SequenceTarget) {
  return pixels.map((pixel, i) => {
    const axis = i % 2 === 0 ? 'xInvert' : 'yInvert';
    return reproject(pixel, from.layout[axis]!, to.layout[axis]!);
  });
}

function geometry(
  { from, to }: MotionScene,
  shape: SVGElement,
  before?: DrawnMark,
  after?: DrawnMark,
): Sample {
  // Monotone curves can omit coincident observations at one scale. In that
  // case project the entire destination path to keep its controls paired.
  const start =
    before && (!after || before.pixels.length === after.pixels.length)
      ? before.pixels
      : projectPairs(after!.pixels, to, from);
  const end = after?.pixels ?? projectPairs(before!.pixels, from, to);
  const path = after?.path ?? before?.path;
  if (!path) {
    return (p) => {
      shape.setAttribute('cx', String(p === 1 ? end[0] : mix(start[0], end[0], p)));
      shape.setAttribute('cy', String(p === 1 ? end[1] : mix(start[1], end[1], p)));
    };
  }

  // Match the engine's three decimal places when serializing D3 coordinates.
  const parts = path.split(coordinate);
  return (p) => {
    if (p === 0 && before?.path) return shape.setAttribute('d', before.path);
    if (p === 1 && after?.path) return shape.setAttribute('d', after.path);
    let d = parts[0];
    for (let i = 0; i < start.length; i++) {
      d += Math.round(mix(start[i], end[i], p) * 1000) / 1000 + parts[i + 1];
    }
    shape.setAttribute('d', d);
  };
}

function fade(shape: SVGElement, entering: boolean, samples: Sample[], cleanup: (() => void)[]) {
  const opacity = numAttr(shape, 'opacity') ?? 1;
  if (opacity === 0) return;
  const original = shape.getAttribute('opacity');
  // The ordinary point hover transition would trail the sampled frame.
  const transition = shape.style.transition;
  shape.style.transition = 'none';
  samples.push((p) => shape.setAttribute('opacity', String(opacity * (entering ? p : 1 - p))));
  if (entering) {
    cleanup.push(() => {
      if (original === null) shape.removeAttribute('opacity');
      else shape.setAttribute('opacity', original);
      shape.style.transition = transition;
    });
  }
}

function exitMark(before: DrawnMark, layer: SVGElement, previous: SVGElement | null) {
  const ghost = makeGhost(before.root, layer) as SVGElement;
  for (const el of ghost.querySelectorAll('text, line, title')) el.remove();
  ghost.removeAttribute('data-mark-id');
  ghost.removeAttribute('data-mark');
  ghost.querySelector('path')?.removeAttribute('data-mark');
  ghost.removeAttribute('data-series');
  ghost.removeAttribute('aria-label');
  // Keep the source paint order where departing lines cross retained dots.
  layer.insertBefore(ghost, previous ? previous.nextSibling : layer.firstChild);
  return ghost;
}

/**
 * Prepare reversible geometry and visibility samples for one authored interval.
 * @throws Error if a rendered view lacks the marks in its prepared target.
 */
export function prepareLines(scene: MotionScene): Painter {
  const source = indexMarks(scene.source, scene.from);
  const { layer, marks } = indexMarks(scene.svg, scene.to);
  const samples: Sample[] = [];
  const cleanup: (() => void)[] = [];
  for (const [key, after] of marks) {
    const before = source.marks.get(key);
    if (
      !before ||
      before.path !== after.path ||
      (!after.path && before.pixels.some((pixel, i) => pixel !== after.pixels[i]))
    ) {
      samples.push(geometry(scene, after.shape, before, after));
    }
    if (!before || before.hidden) fade(after.shape, true, samples, cleanup);
  }
  let previous: SVGElement | null = null;
  for (const [key, before] of source.marks) {
    const after = marks.get(key);
    // A dot newly covered by an endpoint marker stays suppressed. Fade its
    // former visible copy alongside the arriving marker instead.
    if (after && (!after.hidden || before.hidden)) {
      previous = after.root;
      continue;
    }
    const ghost = exitMark(before, layer, previous);
    previous = ghost;
    const shape = before.path ? ghost.querySelector('path')! : ghost;
    samples.push(geometry(scene, shape, before, after));
    fade(shape, false, samples, cleanup);
    cleanup.push(() => ghost.remove());
  }
  return {
    paint(p) {
      for (const sample of samples) sample(p);
    },
    dispose() {
      for (const sample of samples) sample(1);
      for (const restore of cleanup) restore();
    },
  };
}
