/** Published headings and camera framing on the canvas and WebGL graph surfaces. */
import type { GraphSpec } from '@opendata-ai/openchart-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createGraph3D } from '../graph-3d';
import { forceGraphInstances, resetForceGraphFakes } from '../graph-3d/__tests__/force-graph-fake';
import type { Group, Line, Mesh } from '../graph-3d/__tests__/three-fake';
import type { Link3D, Node3D } from '../graph-3d/types';
import { createGraph } from '../graph-mount';

vi.mock('three', async () => await import('../graph-3d/__tests__/three-fake'));
vi.mock('three-spritetext', async () => await import('../graph-3d/__tests__/spritetext-fake'));
vi.mock('3d-force-graph', async () => {
  const mod = await import('../graph-3d/__tests__/force-graph-fake');
  return { default: mod.FakeForceGraph3D };
});

const spec: GraphSpec = {
  type: 'graph',
  nodes: [{ id: 'a' }, { id: 'b' }],
  edges: [{ source: 'a', target: 'b' }],
  animation: false,
  chrome: { title: 'Where engineers review code', subtitle: 'Two reviewers' },
};
const logo = {
  src:
    'data:image/svg+xml,' +
    encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="30" height="10"></svg>'),
  height: 10,
  position: 'top-right' as const,
};
const publication = {
  fonts: { family: 'Arial' },
  chrome: {
    title: { fontFamily: 'Schibsted Grotesk', fontWeight: 700 },
    subtitle: { fontSize: 15 },
  },
};

function headings(host: HTMLElement) {
  return [...host.querySelectorAll<HTMLElement>('h2,p')].map(({ textContent, style }) => [
    textContent,
    style.fontFamily.replaceAll('"', ''),
    style.fontSize,
    style.fontWeight,
    style.lineHeight,
    style.letterSpacing,
  ]);
}

afterEach(() => {
  resetForceGraphFakes();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe.each([
  ['canvas', createGraph],
  ['WebGL', createGraph3D],
] as const)('%s graph', (_, mount) => {
  it('resizes the actual heading and explanation with the available width', () => {
    let size = 320;
    const el = document.createElement('div');
    document.body.append(el);
    el.getBoundingClientRect = () => new DOMRect(0, 0, size, 420);
    const graph = mount(el, spec, { theme: publication, autoResize: false });
    try {
      for (const [width, title, subtitle] of [
        [320, 21, 12],
        [330, 21, 12],
        [360, 22, 13],
        [680, 26, 15],
      ]) {
        size = width;
        graph.resize();
        expect(headings(el), String(width)).toEqual([
          [
            'Where engineers review code',
            'Schibsted Grotesk',
            `${title}px`,
            '700',
            '1.15',
            '-0.022em',
          ],
          ['Two reviewers', 'Arial', `${subtitle}px`, '400', '1.45', '0px'],
        ]);
      }
    } finally {
      graph.destroy();
    }
  });

  it('keeps local size, weight, spacing and color through a logo restyle and removal', () => {
    const el = createContainer(320, 420);
    const local: GraphSpec = {
      ...spec,
      chrome: {
        title: {
          text: 'Review',
          style: { fontSize: 25, fontWeight: 500, fontFamily: 'Georgia', color: 'red' },
        },
        subtitle: { text: 'By person', style: { fontSize: 16, fontWeight: 600 } },
      },
    };
    const graph = mount(el, local, { autoResize: false });
    try {
      graph.selectNode('a', { fly: false });
      const camera = graph.getCamera();
      for (const top of [logo, null]) {
        graph.setTheme({
          darkMode: 'force',
          theme: {
            logo: top,
            fonts: { family: 'Arial' },
            chrome: {
              title: { letterSpacing: 0, lineHeight: 1.25 },
              subtitle: { letterSpacing: 1.5, lineHeight: 1.5 },
            },
          },
        });
        expect(headings(el)).toEqual([
          ['Review', 'Georgia', '25px', '500', '1.25', '0px'],
          ['By person', 'Arial', '16px', '600', '1.5', '1.5px'],
        ]);
        const heading = el.querySelector('h2')!;
        expect([heading.style.color, heading.style.position]).toEqual([
          'red',
          top ? 'absolute' : '',
        ]);
        expect(graph.getCamera()).toEqual(camera);
        expect(graph.getSelectedNodes()).toEqual(['a']);
      }
    } finally {
      graph.destroy();
    }
  });
});

it('draws the WebGL link at readable strength and composes translucent ink only once', () => {
  const el = createContainer(320, 420);
  const graph = createGraph3D(el, spec, {
    autoResize: false,
    theme: { colors: { categorical: ['#0066a7'] } },
  });
  try {
    const scene = forceGraphInstances.at(-1)!;
    scene.flush();
    const link = scene.props.linkThreeObject as (link: Link3D) => Line;
    const paint = () => link(scene.graph.links[0] as unknown as Link3D).material;
    expect(paint().color.value).toBe('#0066a7');
    expect(paint().opacity).toBe(0.7);
    graph.setTheme({ theme: { colors: { categorical: ['rgba(40, 90, 120, 0.4)'] } } });
    expect(paint()).toMatchObject({ color: { value: '#285a78' }, opacity: 0.4 });
    graph.setTheme({ darkMode: 'force', theme: { colors: { categorical: ['#75c2f2'] } } });
    expect(paint().color.value).toBe('#75c2f2');
    expect(paint().opacity).toBe(0.5);
  } finally {
    graph.destroy();
  }
});

it('fits the WebGL cloud below the measured heading without changing the view direction', () => {
  const el = createContainer(320, 420);
  const graph = createGraph3D(el, spec, { autoResize: false, fitOnLoad: false });
  try {
    const scene = forceGraphInstances.at(-1)!;
    scene.flush();
    const [first, last] = scene.graph.nodes;
    Object.assign(first, { x: 0, y: 100, z: 0 });
    Object.assign(last, { x: 0, y: -100, z: 0 });
    Object.defineProperty(el.querySelector('.oc-graph-chrome')!, 'offsetHeight', { value: 120 });
    graph.zoomToFit({ duration: 0, padding: 0 });
    const { target, position } = graph.getCamera();
    expect(target!.y).toBeGreaterThan(0);
    expect(position!.y).toBeCloseTo(target!.y);
    const viewport = Number(scene.props.height);
    const fov = 50;
    const projectedTop =
      (viewport / 2) * (1 - (100 - target!.y) / (position!.z * Math.tan((fov * Math.PI) / 360)));
    expect(projectedTop).toBeGreaterThan(120);
    graph.zoomToFit({ duration: 0, padding: 0 });
    expect(graph.getCamera().target!.y).toBeCloseTo(target!.y);
  } finally {
    graph.destroy();
  }
});

it('keeps a selected WebGL node distinct with the lower edge of its name clear on restyle', () => {
  const el = createContainer(320, 420);
  const graph = createGraph3D(
    el,
    {
      ...spec,
      interaction: { hover: { dimOpacity: 0.2 } },
      encoding: { nodeLabel: { field: 'id' } },
    },
    { autoResize: false },
  );
  try {
    const scene = forceGraphInstances.at(-1)!;
    scene.flush();
    const node = scene.graph.nodes[0] as unknown as Node3D;
    graph.selectNode(node.id, { fly: false });
    const group = scene.props.nodeThreeObject as (node: Node3D) => Group;
    for (const darkMode of ['off', 'force'] as const) {
      graph.setTheme({ darkMode });
      const opacity = scene.graph.nodes.map(
        (n) => ((n.__threeObj as Group).children[0] as Mesh).material.opacity,
      );
      expect(opacity).toEqual([1, 0.2]);
      const sprite = group(node).children[1];
      expect(sprite.visible).toBe(true);
      expect(sprite.position.y - sprite.scale.y / 2).toBeCloseTo(node.node.radius + 2);
    }
  } finally {
    graph.destroy();
  }
});

it('declutters WebGL names at their measured screen width', () => {
  const el = createContainer(320, 420);
  const ctx = {
    font: '',
    measureText() {
      return { width: this.font === '400 90px system-ui' ? 180 : 0 };
    },
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => ctx as unknown as CanvasRenderingContext2D,
  );
  const graph = createGraph3D(
    el,
    { ...spec, encoding: { nodeLabel: { field: 'id' } } },
    { autoResize: false, fitOnLoad: false },
  );
  try {
    const scene = forceGraphInstances.at(-1)!;
    scene.flush();
    const [a, b] = scene.graph.nodes;
    Object.assign(a, { x: 0, y: 0, z: 0 });
    const names = (gap: number) => {
      Object.assign(b, { x: gap, y: 0, z: 0 });
      graph.selectNode('a', { fly: false });
      return scene.graph.nodes
        .filter((node) => (node.__threeObj as Group).children[1]?.visible)
        .map((node) => node.id);
    };
    expect(names(20)).toEqual(['a']);
    expect(names(30)).toEqual(['a', 'b']);
  } finally {
    graph.destroy();
  }
});
