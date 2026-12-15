import { expect, it } from 'vitest';
import { scene } from '../../../test/sequence-scenes';
import { plotRect, prepareClip } from '../clip';
import { prepareIntro } from '../intro';

it('clips only marks in each instance and leaves endpoint labels clear of the zoom', () => {
  const pair = scene('band', 'focus');
  const clip = prepareClip(pair);
  const rect = plotRect(pair.svg);
  const camera = pair.svg.querySelector('[data-oc-marks-group]')!;
  const frame = rect.parentElement!;
  expect(frame.id).not.toEqual(plotRect(pair.source).parentElement!.id);
  expect(camera.parentElement!.getAttribute('clip-path')).toBe(`url(#${frame.id})`);
  expect(camera.parentElement!.querySelector('.oc-endpoint-labels')).toBeNull();
  clip.paint(0.25);
  for (const key of ['x', 'y', 'width', 'height'] as const) {
    expect(Number(rect.getAttribute(key))).toBeCloseTo(
      0.75 * pair.from.plotClip[key] + 0.25 * pair.to.plotClip[key],
      4,
    );
  }
  clip.dispose();
  expect(Number(rect.getAttribute('width'))).toBe(pair.to.plotClip.width);
});

it('reveals the entire gapped stroke through one edge without changing path paint', () => {
  const { svg, to } = scene('intro', 'intro');
  const d = svg.querySelector('.oc-mark-line path')!.outerHTML;
  const draw = prepareIntro(svg, to, 'draw');
  for (const p of [0, 0.8, 0.2]) {
    draw.paint(p);
    expect(Number(plotRect(svg).getAttribute('width'))).toBeCloseTo(
      (to.plotClip.width * p) / 0.94,
      4,
    );
    expect(svg.querySelector<SVGElement>('.oc-endpoint-labels')!.style.opacity).toBe('0');
    expect(svg.querySelector('.oc-mark-line path')!.outerHTML).toBe(d);
  }
  draw.dispose();
  expect(svg.querySelector<SVGElement>('.oc-endpoint-labels')!.style.opacity).toBe('');
});

it('finishes the line before showing the endpoint rings and label column', () => {
  const { svg, to } = scene('intro', 'intro');
  const draw = prepareIntro(svg, to, 'draw');
  draw.paint(0.96);
  const width = Number(plotRect(svg).getAttribute('width'));
  const opacity = Number(svg.querySelector<SVGElement>('.oc-endpoint-labels')!.style.opacity);
  expect(width).toBeCloseTo(to.plotClip.width, 3);
  expect(opacity).toBeGreaterThan(0);
  expect(opacity).toBeLessThan(1);
  draw.dispose();
});
