import { afterEach, describe, expect, it } from 'vitest';
import { createMapHostHeight } from '../map-host-height';

function host(style: string): HTMLElement {
  const el = document.createElement('div');
  el.style.cssText = style;
  document.body.append(el);
  return el;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('createMapHostHeight', () => {
  it('keeps a fixed-height host at its own height when the SVG fills it exactly', () => {
    const sizer = createMapHostHeight(host('height:500px;min-height:300px'));
    expect(sizer.measure(500)).toBe(500);
    sizer.rendered(500, 0);
    // A re-render (theme, font reload, width-only resize) measures our own output.
    expect(sizer.measure(500)).toBe(500);
    sizer.rendered(500, 0);
    expect(sizer.measure(500)).toBe(500);
  });

  it('returns a min-height host to its minimum after a taller SVG grew it', () => {
    const sizer = createMapHostHeight(host('min-height:400px'));
    expect(sizer.measure(400)).toBe(400);
    sizer.rendered(700, 0);
    expect(sizer.measure(700)).toBe(400);
  });

  it('reads a border-box min-height as its content height', () => {
    const sizer = createMapHostHeight(
      host('box-sizing:border-box;min-height:400px;padding:16px 0;border:2px solid'),
    );
    expect(sizer.measure(364)).toBe(364);
    sizer.rendered(700, 0);
    expect(sizer.measure(700)).toBe(364);
  });

  it('counts the playback strip as part of its own output', () => {
    const sizer = createMapHostHeight(host('min-height:400px'));
    sizer.measure(400);
    sizer.rendered(656, 44);
    expect(sizer.measure(700)).toBe(400);
  });

  it('takes a real host resize at face value', () => {
    const sizer = createMapHostHeight(host('height:500px'));
    sizer.measure(500);
    sizer.rendered(500, 0);
    expect(sizer.measure(620)).toBe(620);
  });
});
