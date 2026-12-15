/** Static entry has no browser globals or scheduled work. */
import { expect, it } from 'vitest';
import { rates, sequence } from '../../../../../examples/src/data/chart-sequences';
import { renderSequenceStepSVG } from '../../static';

it('renders a requested still in Node and locates a missing step', () => {
  const result = renderSequenceStepSVG(rates(), sequence(), 'zoom', {
    idPrefix: 'report',
    width: 320,
    height: 420,
  });
  if (!result.ok) throw Error(JSON.stringify(result.diagnostics));
  expect(result.value).toContain('April low');
  expect(result.value).toContain('data-oc-plot-clip');
  expect(result.value).toContain('report');
  expect(result.value).not.toContain('oc-animate');
  expect(renderSequenceStepSVG(rates(), sequence(), 'bogus')).toMatchObject({
    ok: false,
    diagnostics: [{ code: 'unknown-step', path: 'id' }],
  });
});

it('bounds a retained annotation to a narrower report window without clipping its label', () => {
  const spec = sequence();
  const zoom = spec.steps.find((step) => step.id === 'zoom')!;
  zoom.spec.encoding!.x!.scale.domain = ['2024-04-01', '2024-05-01'];
  const rendered = renderSequenceStepSVG(rates(), spec, 'zoom', { width: 640, height: 420 });
  if (!rendered.ok) throw new Error(JSON.stringify(rendered.diagnostics));
  const rects = rendered.value.match(/<rect\s[^>]*>/g) ?? [];
  const attr = (rect: string | undefined, key: string) =>
    rect?.match(new RegExp(` ${key}="([^"]+)"`))?.[1];
  const clip = rects.find((rect) => rect.includes('data-oc-plot-clip'));
  const band = rects.find((rect) => rect.includes('oc-annotation-range'));
  expect(clip).toBeDefined();
  expect(band).toBeDefined();
  expect([attr(band, 'x'), attr(band, 'width')]).toEqual([attr(clip, 'x'), attr(clip, 'width')]);
  expect(rendered.value).toContain('Spring');
});
