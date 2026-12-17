/** Canvas edge and label paint through the mounted graph. */
import { afterEach, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { installFrameClock } from '../__test-fixtures__/graph-frame-clock';
import { createGraph } from '../graph-mount';

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

it('composites the canvas link against the current surface and keeps explicit alpha', async () => {
  const clock = installFrameClock();
  const el = createContainer(320, 420);
  const { segment, halos } = captureCanvas();
  const graph = createGraph(
    el,
    {
      type: 'graph',
      animation: false,
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ source: 'a', target: 'b' }],
      encoding: { nodeLabel: { field: 'id' } },
    },
    { autoResize: false, theme: { colors: { categorical: ['#0066a7'] } } },
  );
  try {
    await Promise.resolve();
    clock.pump(0);
    clock.pump(16);
    expect(segment()).toEqual(['#0066a7', 0.7]);
    expect(halos).toEqual(
      new Map([
        ['a', '#ffffff'],
        ['b', '#ffffff'],
      ]),
    );
    graph.setTheme({ darkMode: 'force', theme: { colors: { categorical: ['#75c2f2'] } } });
    clock.pump(32);
    expect(segment()).toEqual(['#75c2f2', 0.5]);
    expect(halos).toEqual(
      new Map([
        ['a', '#09090b'],
        ['b', '#09090b'],
      ]),
    );
    graph.setTheme({ theme: { colors: { categorical: ['rgba(40, 90, 120, 0.4)'] } } });
    clock.pump(48);
    expect(segment()).toEqual(['rgba(40, 90, 120, 0.4)', 1]);
  } finally {
    graph.destroy();
    clock.restore();
  }
});

function captureCanvas() {
  let segment: unknown;
  const halos = new Map<string, string>();
  const context = new Proxy(
    {
      globalAlpha: 1,
      strokeStyle: '',
      strokeText(text: string) {
        halos.set(text, this.strokeStyle);
      },
      lineTo() {
        segment = [this.strokeStyle, this.globalAlpha];
      },
      measureText() {
        return { width: 0 };
      },
    },
    { get: (target, key) => Reflect.get(target, key) ?? (() => {}) },
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => context as unknown as CanvasRenderingContext2D,
  );
  return { segment: () => segment, halos };
}
