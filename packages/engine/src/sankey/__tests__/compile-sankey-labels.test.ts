/** compileSankey: node label sides, gutters, values and wrapping across widths. */
import { describe, expect, it } from 'vitest';
import { compileSankey } from '../../compile';
import { LABEL_GAP } from '../label-placement';
import { basicSpec, defaultOptions, electricity, THEME_PADDING } from './sankey.test-support';

describe('sankey label anatomy', () => {
  const byId = (result: ReturnType<typeof compileSankey>, id: string) =>
    result.nodes.find((n) => n.nodeId === id)!;

  it('labels the first column outside-left and every other column right', () => {
    const result = compileSankey(basicSpec, defaultOptions);

    // A and B are depth 0.
    for (const id of ['A', 'B']) {
      const node = byId(result, id);
      expect(node.label.style.textAnchor).toBe('end');
      expect(node.label.x).toBeLessThan(node.x);
    }
    // C (middle) and D/E (last) label to the right of their node.
    for (const id of ['C', 'D', 'E']) {
      const node = byId(result, id);
      expect(node.label.style.textAnchor).toBe('start');
      expect(node.label.x).toBeGreaterThan(node.x + node.width - 1);
    }
  });

  it('reserves a left gutter so first-column labels stay inside the frame', () => {
    const longSpec = {
      ...basicSpec,
      data: [
        { from: 'Residential and commercial buildings', to: 'C', amount: 10 },
        { from: 'B', to: 'C', amount: 20 },
        { from: 'C', to: 'D', amount: 30 },
      ],
    };
    const result = compileSankey(longSpec, defaultOptions);
    const node = byId(result, 'Residential and commercial buildings');
    // The gutter is real space: the node no longer starts at the padding edge.
    expect(node.x).toBeGreaterThan(40);
    expect(node.label.maxWidth).toBeGreaterThan(0);
  });

  it("sizes the gutters with the host's text measure when it gives one", () => {
    const longSpec = {
      ...basicSpec,
      data: [
        { from: 'Residential buildings', to: 'C', amount: 10 },
        { from: 'B', to: 'C', amount: 20 },
        { from: 'C', to: 'D', amount: 30 },
      ],
    };
    const estimated = byId(compileSankey(longSpec, defaultOptions), 'Residential buildings');
    // A font that draws every character 8px wide, wider than the estimate assumes.
    const wideFont = (text: string, fontSize: number) => ({
      width: text.length * 8,
      height: fontSize,
    });
    const measured = byId(
      compileSankey(longSpec, { ...defaultOptions, measureText: wideFont }),
      'Residential buildings',
    );
    expect(measured.x).toBeGreaterThan(estimated.x);
    // The room left of the node, past the 6px label gap and the 20px theme
    // padding, holds "Residential buildings" (21 characters at 8px), the 5px
    // value gap and "10" (2 characters at 8px): 189px.
    expect(measured.x - LABEL_GAP - THEME_PADDING).toBeGreaterThanOrEqual(21 * 8 + 5 + 2 * 8);
  });

  it("caps the measured gutter at 35% of the plot when the host's measure is given", () => {
    const hugeLabel = 'x'.repeat(400);
    const wideFont = (text: string, fontSize: number) => ({
      width: text.length * 8,
      height: fontSize,
    });
    const result = compileSankey(
      { ...basicSpec, data: [{ from: hugeLabel, to: 'C', amount: 10 }] },
      { ...defaultOptions, measureText: wideFont },
    );
    const plotWidth = defaultOptions.width - THEME_PADDING * 2;
    expect(byId(result, hugeLabel).x).toBe(THEME_PADDING + Math.ceil(plotWidth * 0.35));
  });

  it('the left gutter never claims more than 35% of the width', () => {
    const hugeLabel = 'x'.repeat(400);
    const result = compileSankey(
      { ...basicSpec, data: [{ from: hugeLabel, to: 'C', amount: 10 }] },
      defaultOptions,
    );
    const node = byId(result, hugeLabel);
    expect(node.x).toBeLessThan(defaultOptions.width * 0.4);
  });

  it('carries the node value as a separate tabular tspan', () => {
    const result = compileSankey(basicSpec, defaultOptions);
    const c = byId(result, 'C');

    expect(c.valueLabel?.text).toBe('30');
    expect(c.valueLabel?.style.fontVariant).toBe('tabular-nums');
    // Value ink is quieter than the name's.
    expect(c.valueLabel?.style.fill).not.toBe(c.label.style.fill);
    // The name itself carries no value text.
    expect(c.label.text).toBe('C');
  });

  it('drops the interior value tspan when it would run into the next column', () => {
    // A long interior name at a narrow width leaves no room for the value
    // between the middle column and the next one.
    const longMiddle = {
      ...basicSpec,
      data: basicSpec.data.map((r) => ({
        ...r,
        from: r.from === 'C' ? 'Electricity generation' : r.from,
        to: r.to === 'C' ? 'Electricity generation' : r.to,
      })),
    };
    const narrow = compileSankey(longMiddle, { width: 300, height: 400 });
    const c = narrow.nodes.find((n) => n.nodeId === 'Electricity generation')!;
    const d = narrow.nodes.find((n) => n.nodeId === 'D')!;
    const a = narrow.nodes.find((n) => n.nodeId === 'A')!;

    expect(c.valueLabel).toBeUndefined();
    // Outside-placed columns keep theirs: their gutter was reserved for it.
    expect(d.valueLabel?.text).toBe('15');
    expect(a.valueLabel?.text).toBe('10');
  });

  it('draws nodes as solid blocks (no stroke)', () => {
    const result = compileSankey(basicSpec, defaultOptions);
    expect(result.nodes.map((node) => [node.nodeId, node.stroke])).toEqual(
      ['A', 'B', 'C', 'D', 'E'].map((id) => [id, 'none']),
    );
  });

  it('honors explicit 0.6 dark and 0.5 light opacity even for faint inks', () => {
    const light = compileSankey({ ...basicSpec, linkOpacity: 0.5 }, defaultOptions);
    const dark = compileSankey(
      { ...basicSpec, linkOpacity: 0.6 },
      { ...defaultOptions, darkMode: true },
    );
    expect(light.links[0].fillOpacity).toBe(0.5);
    expect(dark.links[0].fillOpacity).toBe(0.6);
  });
});

// ---------------------------------------------------------------------------
// Opt-in "Other" bucketing
// ---------------------------------------------------------------------------

describe('sankey labels at phone widths', () => {
  const phone = { width: 360, height: 640 };
  const byId = (result: ReturnType<typeof compileSankey>, id: string) =>
    result.nodes.find((n) => n.nodeId === id)!;

  it('moves labels onto the flow and gives the nodes the full width', () => {
    const result = compileSankey(electricity, phone);
    const coal = byId(result, 'Coal');
    const rejected = byId(result, 'Rejected energy');

    expect(coal.x).toBe(THEME_PADDING);
    expect(rejected.x + rejected.width).toBe(phone.width - THEME_PADDING);
    // First column: just right of the node. Last column: just left of it.
    expect(coal.label).toMatchObject({ x: coal.x + coal.width + LABEL_GAP, halo: true });
    expect(coal.label.style.textAnchor).toBe('start');
    expect(rejected.label).toMatchObject({ x: rejected.x - LABEL_GAP, halo: true });
    expect(rejected.label.style.textAnchor).toBe('end');
    // The value rides along on its own line.
    expect(coal.label.lines).toEqual(['Coal']);
    expect(coal.valueLabel?.text).toBe('7.01');
  });

  it('wraps an interior label before the next column', () => {
    const result = compileSankey(electricity, phone);
    const hub = byId(result, 'Electricity generation');
    const nextColumn = Math.min(...result.nodes.filter((n) => n.depth === 2).map((n) => n.x));

    expect(hub.label.lines).toEqual(['Electricity', 'generation']);
    expect(hub.label.x + hub.label.maxWidth!).toBeLessThanOrEqual(nextColumn - LABEL_GAP);
  });

  it.each([
    [360, 12],
    [360, 14],
    [430, 12],
  ])('keeps every label block in a column clear of the next at %ipx, %ipx type', (width, size) => {
    const result = compileSankey(
      { ...electricity, theme: { fonts: { sizes: { small: size } } } },
      { width, height: 640 },
    );
    const lineHeight = size * 1.3;
    const blocks = result.nodes.map((n) => {
      const height = ((n.label.lines?.length ?? 1) + 1) * lineHeight;
      return { depth: n.depth, top: n.label.y - height / 2, bottom: n.label.y + height / 2 };
    });
    // Ten fuels share the first column, so the pairwise check has work to do.
    expect(blocks.filter((block) => block.depth === 0)).toHaveLength(10);
    expect(blocks).toHaveLength(16);
    for (const a of blocks) {
      expect(blocks).toHaveLength(16);
      for (const b of blocks) {
        if (a === b || a.depth !== b.depth) continue;
        expect(a.bottom <= b.top || b.bottom <= a.top).toBe(true);
      }
    }
  });

  it('keeps outside labels at desktop widths', () => {
    const result = compileSankey(electricity, { width: 1280, height: 640 });
    const coal = byId(result, 'Coal');
    expect(coal.label.style.textAnchor).toBe('end');
    expect(coal.label.x).toBeLessThan(coal.x);
    expect(coal.label.lines).toBeUndefined();
    expect(coal.label.halo).toBeUndefined();
  });

  it("keeps the author's label side at any width", () => {
    const result = compileSankey({ ...electricity, nodeLabelAlign: 'right' as const }, phone);
    expect(result.nodes).toHaveLength(electricity.data.length + 1);
    for (const node of result.nodes) {
      expect(node.label.lines).toBeUndefined();
      expect(node.label.style.textAnchor).toBe('start');
    }
  });
});

describe('sankey edge values', () => {
  const byId = (result: ReturnType<typeof compileSankey>, id: string) =>
    result.nodes.find((n) => n.nodeId === id)!;
  // One word too long for a gutter at its 35% cap.
  const capped = {
    ...basicSpec,
    data: [
      { from: 'Coal', to: 'Rejectedenergyfromthermalpowerstations', amount: 62.27 },
      { from: 'Coal', to: 'Homes', amount: 3.5 },
    ],
  };

  it('leaves off an outside value that would run past the frame', () => {
    const result = compileSankey(capped, { width: 800, height: 300 });
    expect(byId(result, 'Rejectedenergyfromthermalpowerstations').valueLabel).toBeUndefined();
  });

  it('keeps an outside value that fits beside the name', () => {
    const result = compileSankey(capped, { width: 800, height: 300 });
    expect(byId(result, 'Homes').valueLabel?.text).toBe('3.50');
  });
});

describe('sankey interior labels at wider widths', () => {
  it('keep the room to the frame edge, as outside labels always have', () => {
    const spec = {
      ...basicSpec,
      data: basicSpec.data.map((r) => ({
        ...r,
        from: r.from === 'C' ? 'Electricity generation' : r.from,
        to: r.to === 'C' ? 'Electricity generation' : r.to,
      })),
    };
    const result = compileSankey(spec, { width: 300, height: 400 });
    const hub = result.nodes.find((n) => n.nodeId === 'Electricity generation')!;
    expect(hub.label.lines).toBeUndefined();
    expect(hub.label.x + hub.label.maxWidth!).toBe(300 - THEME_PADDING);
  });
});

// ---------------------------------------------------------------------------
// Breakpoint overrides
// ---------------------------------------------------------------------------
