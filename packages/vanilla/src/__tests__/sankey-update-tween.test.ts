/**
 * Sankey data updates tween through the shared element tween (Seam B): nodes
 * move and resize, link ribbons morph with their gradient endpoints, labels
 * slide; new nodes and links fade in; removed ones leave fading ghosts whose
 * gradients are re-homed into the new SVG.
 */

import type { AnimationSpec, SankeySpec } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { type FrameClock, installFrameClock } from '../__test-fixtures__/graph-frame-clock';
import { createSankey, type SankeyInstance } from '../sankey-mount';
import { stubReducedMotion } from './motion.test-support';

const MOTION: AnimationSpec = { enter: false, update: { duration: 400 } };
/** BEFORE -> AFTER drives 18 distinct elements (rects, paths, gradients, labels, ghosts); one fewer snaps. */
const CAP = 17;

type Flow = { from: string; to: string; amount: number };
const spec = (rows: Flow[], animation: AnimationSpec = MOTION): SankeySpec => ({
  type: 'sankey',
  animation,
  data: rows,
  encoding: {
    source: { field: 'from', type: 'nominal' },
    target: { field: 'to', type: 'nominal' },
    value: { field: 'amount', type: 'quantitative' },
  },
});

const BEFORE: Flow[] = [
  { from: 'A', to: 'X', amount: 10 },
  { from: 'B', to: 'X', amount: 20 },
  { from: 'C', to: 'Y', amount: 15 },
];
// A grows, C (and C->Y, Y) leave, D->X arrives.
const AFTER: Flow[] = [
  { from: 'A', to: 'X', amount: 30 },
  { from: 'B', to: 'X', amount: 20 },
  { from: 'D', to: 'X', amount: 5 },
];

let clock: FrameClock;
const instances: SankeyInstance[] = [];

function mount(s: SankeySpec): { container: HTMLElement; chart: SankeyInstance } {
  const container = createContainer();
  const chart = createSankey(container, s, { autoResize: false });
  instances.push(chart);
  return { container, chart };
}

const nodeRect = (c: HTMLElement, id: string) =>
  c.querySelector(`.oc-sankey-node[data-node-id="${id}"] rect`)!;
const link = (c: HTMLElement, source: string, target: string) =>
  c.querySelector(`.oc-sankey-link[data-source="${source}"][data-target="${target}"]`)!;
const label = (c: HTMLElement, id: string) =>
  c.querySelector(`.oc-sankey-label[data-node-id="${id}"]`)!;
const ghosts = (c: HTMLElement) => c.querySelectorAll('.oc-ghost');
const num = (el: Element, attr: string) => Number(el.getAttribute(attr));
const numbers = (s: string) => (s.match(/-?[\d.]+/g) ?? []).map(Number);
/** Every ribbon from `source` to `target`, in drawing order, as its path numbers. */
const ribbons = (c: HTMLElement, source: string, target: string) =>
  [
    ...c.querySelectorAll(`.oc-sankey-link[data-source="${source}"][data-target="${target}"] path`),
  ].map((p) => numbers(p.getAttribute('d') ?? ''));
/** Inline style beats the presentation attribute, so a hover opacity left inline wins. */
const drawnOpacity = (el: Element) =>
  Number((el as SVGElement).style.opacity || (el.getAttribute('opacity') ?? 1));

/** Gradient ids differ between renders; normalize them for comparison. */
const markup = (c: HTMLElement) =>
  c.querySelector('svg')!.outerHTML.replace(/oc-sg-[\w-]+?-\d+/g, 'ID');

beforeEach(() => {
  clock = installFrameClock();
});

afterEach(() => {
  for (const chart of instances.splice(0)) chart.destroy();
  clock.restore();
  document.body.innerHTML = '';
});

describe('sankey update tween', () => {
  it('writes the from-state synchronously, before the first frame', () => {
    const { container, chart } = mount(spec(BEFORE));
    const fromHeight = num(nodeRect(container, 'A'), 'height');
    const fromD = link(container, 'A', 'X').querySelector('path')!.getAttribute('d');

    chart.update(spec(AFTER));

    expect(num(nodeRect(container, 'A'), 'height')).toBeCloseTo(fromHeight, 6);
    const d = link(container, 'A', 'X').querySelector('path')!.getAttribute('d')!;
    numbers(d).forEach((n, i) => {
      expect(n).toBeCloseTo(numbers(fromD!)[i], 4);
    });
    // D and D->X are new and start invisible.
    expect(nodeRect(container, 'D').getAttribute('opacity')).toBe('0');
    expect(link(container, 'D', 'X').getAttribute('opacity')).toBe('0');
    // C, Y, their labels and C->Y leave as ghosts that match no live selector.
    expect(
      [...ghosts(container)]
        .map((g) => {
          const id =
            g.getAttribute('data-node-id') ??
            `${g.getAttribute('data-source')}->${g.getAttribute('data-target')}`;
          return `${g.parentElement!.getAttribute('class')} ${id}`;
        })
        .sort(),
    ).toEqual([
      'oc-sankey-labels C',
      'oc-sankey-labels Y',
      'oc-sankey-links C->Y',
      'oc-sankey-nodes C',
      'oc-sankey-nodes Y',
    ]);
    for (const ghost of ghosts(container)) {
      expect(ghost.matches('.oc-sankey-node, .oc-sankey-link, .oc-sankey-label')).toBe(false);
    }
  });

  it('morphs each of two ribbons between the same nodes from its own drawn path', () => {
    // Two rows from A to X draw two ribbons; A, X and B keep their totals, so
    // only the split between the two ribbons changes.
    const twice = (first: number, second: number): Flow[] => [
      { from: 'A', to: 'X', amount: first },
      { from: 'A', to: 'X', amount: second },
      { from: 'B', to: 'X', amount: 15 },
    ];
    const { container, chart } = mount(spec(twice(10, 20)));
    const before = ribbons(container, 'A', 'X');
    chart.update(spec(twice(25, 5)));
    const fresh = mount(spec(twice(25, 5))).container;
    const after = ribbons(fresh, 'A', 'X');
    expect(before).toHaveLength(2);
    expect(after).toHaveLength(2);
    expect(after[0]).not.toEqual(before[0]);
    expect(after[1]).not.toEqual(before[1]);

    const drawn = ribbons(container, 'A', 'X');
    expect(drawn).toHaveLength(2);
    drawn.forEach((path, i) => {
      expect(path).toHaveLength(before[i].length);
      path.forEach((n, j) => {
        expect(n).toBeCloseTo(before[i][j], 4);
      });
    });

    clock.pump(0);
    clock.pump(200);
    const midway = ribbons(container, 'A', 'X');
    // Both paths must follow the same clock toward their own destination.
    // Recover progress from a moving coordinate, independently of the easing.
    const moving = before[0].findIndex((n, j) => Math.abs(after[0][j] - n) > 1);
    expect(moving).toBeGreaterThanOrEqual(0);
    const start = before[0][moving];
    const progress = (midway[0][moving] - start) / (after[0][moving] - start);
    expect(progress).toBeGreaterThan(0);
    expect(progress).toBeLessThan(1);
    expect(midway).toEqual(
      before.map((path, i) =>
        path.map((n, j) => expect.closeTo(n + progress * (after[i][j] - n), 4)),
      ),
    );

    clock.pump(5000);
    expect(ghosts(container)).toHaveLength(0);
    expect(markup(container)).toBe(markup(fresh));
  });

  it('fades out removed nodes and labels after pointer hover styled them', () => {
    const { container, chart } = mount(spec(BEFORE));
    container
      .querySelector('.oc-sankey-node[data-node-id="A"]')!
      .dispatchEvent(new MouseEvent('mouseenter'));
    // Hovering A traces A->X and dims everything off that path, C and Y included.
    const dimmed = ['C', 'Y'].flatMap((id) => [
      container.querySelector(`.oc-sankey-node[data-node-id="${id}"]`)!,
      label(container, id),
    ]);
    expect(dimmed.map(drawnOpacity)).toEqual([0.3, 0.3, 0.3, 0.3]);

    chart.update(spec(AFTER));
    const removed = () =>
      [...container.querySelectorAll('.oc-sankey-nodes .oc-ghost, .oc-sankey-labels .oc-ghost')]
        .map((g) => ({
          id: `${g.parentElement!.getAttribute('class')} ${g.getAttribute('data-node-id')}`,
          opacity: drawnOpacity(g),
        }))
        .sort((a, b) => a.id.localeCompare(b.id));
    // Tearing down the hovered SVG resets every node and label to an inline
    // opacity of 1, which would pin a ghost cloned from it; the ghosts drop it.
    expect(removed()).toEqual([
      { id: 'oc-sankey-labels C', opacity: 1 },
      { id: 'oc-sankey-labels Y', opacity: 1 },
      { id: 'oc-sankey-nodes C', opacity: 1 },
      { id: 'oc-sankey-nodes Y', opacity: 1 },
    ]);

    clock.pump(0);
    clock.pump(100);
    const fading = removed();
    expect(fading).toHaveLength(4);
    for (const { opacity } of fading) {
      expect(opacity).toBeGreaterThan(0);
      expect(opacity).toBeLessThan(1);
    }

    clock.pump(5000);
    expect(ghosts(container)).toHaveLength(0);
    expect(markup(container)).toBe(markup(mount(spec(AFTER)).container));
  });

  it('re-homes a removed link gradient into the new SVG under a fresh id', () => {
    const { container, chart } = mount(spec(BEFORE));
    const oldFill = link(container, 'C', 'Y').querySelector('path')!.getAttribute('fill');
    chart.update(spec(AFTER));

    const svg = container.querySelector('svg')!;
    const ghostPaths = [...svg.querySelectorAll('.oc-ghost path')];
    const urls = ghostPaths
      .map((p) => /url\(#([^)]+)\)/.exec(p.getAttribute('fill') ?? '')?.[1])
      .filter(Boolean) as string[];
    expect(oldFill).toMatch(/^url\(/);
    expect(urls.length).toBeGreaterThan(0);
    for (const id of urls) {
      expect(id).toContain('-ghost-');
      expect(svg.querySelectorAll(`linearGradient[id="${id}"]`)).toHaveLength(1);
    }
    // The re-homed defs leave with their ghosts.
    clock.pump(0);
    clock.pump(5000);
    expect(svg.querySelectorAll('linearGradient[id*="-ghost-"]')).toHaveLength(0);
  });

  it('tweens link gradient endpoints as the nodes move', () => {
    const { container, chart } = mount(spec(BEFORE));
    chart.update(spec(AFTER));
    const fresh = mount(spec(AFTER)).container;
    const gradientOf = (c: HTMLElement) => {
      const id = /url\(#([^)]+)\)/.exec(
        link(c, 'A', 'X').querySelector('path')!.getAttribute('fill') ?? '',
      )?.[1];
      return id ? c.querySelector(`linearGradient[id="${id}"]`) : null;
    };
    const live = gradientOf(container)!;
    const final = gradientOf(fresh)!;
    expect(live).not.toBeNull();
    expect(final).not.toBeNull();
    // A's node shifts left a pixel as C leaves, so the gradient start follows it.
    const from = Number(gradientOf(mount(spec(BEFORE)).container)!.getAttribute('x1'));
    const to = Number(final.getAttribute('x1'));
    expect(to).not.toBe(from);
    expect(Number(live.getAttribute('x1'))).toBe(from);
    clock.pump(0);
    clock.pump(300);
    const mid = Number(live.getAttribute('x1'));
    expect(mid).toBeGreaterThan(Math.min(from, to));
    expect(mid).toBeLessThan(Math.max(from, to));
    clock.pump(5000);
    expect(live.getAttribute('x1')).toBe(final.getAttribute('x1'));
    expect(live.getAttribute('x2')).toBe(final.getAttribute('x2'));
  });

  it('moves through intermediate values and ends equal to a fresh render', () => {
    const { container, chart } = mount(spec(BEFORE));
    const fromHeight = num(nodeRect(container, 'A'), 'height');
    const fromLabelY = num(label(container, 'A'), 'y');
    chart.update(spec(AFTER));
    const fresh = mount(spec(AFTER)).container;
    const toHeight = num(nodeRect(fresh, 'A'), 'height');

    clock.pump(0);
    clock.pump(300);
    const mid = num(nodeRect(container, 'A'), 'height');
    expect(mid).toBeGreaterThan(Math.min(fromHeight, toHeight));
    expect(mid).toBeLessThan(Math.max(fromHeight, toHeight));
    expect(fromLabelY).not.toBe(num(label(fresh, 'A'), 'y'));
    expect(label(container, 'A').getAttribute('transform')).toMatch(/^translate\(/);

    clock.pump(5000);
    expect(ghosts(container)).toHaveLength(0);
    expect(markup(container)).toBe(markup(fresh));
  });

  it('continues an interrupted update from the nodes and labels as drawn', () => {
    const { container, chart } = mount(spec(BEFORE));
    chart.update(spec(AFTER));
    clock.pump(0);
    clock.pump(300);
    const drawnLabel = (c: HTMLElement) => {
      const dy = /translate\(([-\d.]+), ([-\d.]+)\)/.exec(
        label(c, 'A').getAttribute('transform') ?? '',
      );
      return num(label(c, 'A'), 'y') + Number(dy?.[2] ?? 0);
    };
    const labelY = drawnLabel(container);
    const height = num(nodeRect(container, 'A'), 'height');
    // Both are mid-flight, not at either end.
    expect(labelY).not.toBeCloseTo(num(label(mount(spec(BEFORE)).container, 'A'), 'y'), 1);
    expect(labelY).not.toBeCloseTo(num(label(mount(spec(AFTER)).container, 'A'), 'y'), 1);

    chart.update(spec(BEFORE));
    expect(drawnLabel(container)).toBeCloseTo(labelY, 6);
    expect(num(nodeRect(container, 'A'), 'height')).toBeCloseTo(height, 6);

    clock.pump(1000);
    clock.pump(6000);
    expect(ghosts(container)).toHaveLength(0);
    expect(markup(container)).toBe(markup(mount(spec(BEFORE)).container));
  });

  it('crossfades a label that changes side instead of sliding it across its node', () => {
    const { container, chart } = mount(spec(BEFORE));
    // First-column labels sit left of their node; 'right' moves them right.
    expect(label(container, 'A').getAttribute('text-anchor')).toBe('end');
    chart.update({ ...spec(BEFORE), nodeLabelAlign: 'right' });
    const fresh = mount({ ...spec(BEFORE), nodeLabelAlign: 'right' }).container;

    const moved = label(container, 'A');
    expect(moved.getAttribute('text-anchor')).toBe('start');
    expect(moved.hasAttribute('transform')).toBe(false);
    expect(moved.getAttribute('opacity')).toBe('0');
    const ghost = container.querySelector('.oc-sankey-labels .oc-ghost[data-node-id="A"]');
    expect(ghost?.getAttribute('text-anchor')).toBe('end');
    // Interior labels keep their side, so they slide as before.
    expect(container.querySelector('.oc-sankey-labels .oc-ghost[data-node-id="X"]')).toBeNull();

    clock.pump(0);
    clock.pump(5000);
    expect(ghosts(container)).toHaveLength(0);
    expect(markup(container)).toBe(markup(fresh));
  });

  it('crossfades labels that move onto the flow when an update narrows the room', () => {
    const container = createContainer(360, 400);
    const chart = createSankey(container, spec(BEFORE), { autoResize: false });
    instances.push(chart);
    expect(label(container, 'A').hasAttribute('paint-order')).toBe(false);

    // Long first- and last-column names need gutters that would squeeze the flow.
    chart.update(
      spec([
        ...BEFORE,
        { from: 'Imported fuels and feedstocks', to: 'Residential and commercial', amount: 5 },
      ]),
    );

    const moved = label(container, 'A');
    expect(moved.hasAttribute('paint-order')).toBe(true);
    expect(moved.getAttribute('opacity')).toBe('0');
    expect(container.querySelector('.oc-ghost[data-node-id="A"]')).not.toBeNull();
  });

  it('snaps when more elements would move than update.maxMarks allows', () => {
    const capped = (n: number): AnimationSpec => ({
      enter: false,
      update: { duration: 400, maxMarks: n },
    });
    const { container, chart } = mount(spec(BEFORE, capped(CAP)));
    chart.update(spec(AFTER, capped(CAP)));
    expect(ghosts(container)).toHaveLength(0);
    expect(markup(container)).toBe(markup(mount(spec(AFTER, capped(CAP))).container));

    // Near miss: one more slot and the same update tweens.
    const roomy = mount(spec(BEFORE, capped(CAP + 1)));
    roomy.chart.update(spec(AFTER, capped(CAP + 1)));
    expect(ghosts(roomy.container)).toHaveLength(5);
    expect(nodeRect(roomy.container, 'D').getAttribute('opacity')).toBe('0');
  });

  it('snaps when update motion is off', () => {
    const off: AnimationSpec = { enter: false, update: false };
    const { container, chart } = mount(spec(BEFORE, off));
    chart.update(spec(AFTER, off));
    expect(ghosts(container)).toHaveLength(0);
    expect(markup(container)).toBe(markup(mount(spec(AFTER, off)).container));
  });

  it('snaps an update that lands while the entrance plays', () => {
    const animated: AnimationSpec = { update: { duration: 400 } };
    const { container, chart } = mount(spec(BEFORE, animated));
    expect(container.querySelector('svg.oc-animate')).not.toBeNull();
    chart.update(spec(AFTER, animated));
    expect(ghosts(container)).toHaveLength(0);
    expect(nodeRect(container, 'D').hasAttribute('opacity')).toBe(false);
  });

  it('snaps under reduced motion', () => {
    stubReducedMotion();
    const { container, chart } = mount(spec(BEFORE));
    chart.update(spec(AFTER));
    expect(ghosts(container)).toHaveLength(0);
    expect(markup(container)).toBe(markup(mount(spec(AFTER)).container));
  });

  it('snaps and drops ghosts when a resize or destroy interrupts it', () => {
    const { container, chart } = mount(spec(BEFORE));
    chart.update(spec(AFTER));
    clock.pump(0);
    clock.pump(100);
    chart.resize();
    expect(ghosts(container)).toHaveLength(0);

    chart.update(spec(BEFORE));
    expect(ghosts(container).length).toBeGreaterThan(0);
    chart.destroy();
    expect(container.querySelector('svg')).toBeNull();
  });
});
