import { describe, expect, it } from 'vitest';
import { compileSankey } from '../../compile';
import { validateSpec } from '../../compiler/validate';
import { applySankeyOverride } from '../overrides';
import { electricity } from './sankey.test-support';

const base = {
  type: 'sankey',
  data: [{ from: 'A', to: 'B', amount: 1 }],
  chrome: { title: 'Desktop', source: 'LLNL' },
  nodePadding: 16,
};

describe('applySankeyOverride', () => {
  it('copies only the fields an override may set', () => {
    const spec = {
      ...base,
      overrides: { compact: { data: [], type: 'line', nodePadding: 4, other: 0.02 } },
    };
    const merged = applySankeyOverride(spec, 360);
    expect(merged.data).toBe(base.data);
    expect(merged.type).toBe('sankey');
    expect(merged.nodePadding).toBe(4);
    expect(merged.other).toBe(0.02);
  });

  it('merges chrome one level deep', () => {
    const spec = { ...base, overrides: { medium: { chrome: { title: 'Tablet' } } } };
    expect(applySankeyOverride(spec, 500).chrome).toEqual({ title: 'Tablet', source: 'LLNL' });
  });

  it('returns the spec untouched at full width or without a block for the breakpoint', () => {
    const spec = { ...base, overrides: { compact: { nodePadding: 4 } } };
    expect(applySankeyOverride(spec, 1280)).toBe(spec);
    expect(applySankeyOverride(spec, 500)).toBe(spec);
  });
});

describe('sankey overrides', () => {
  const withOverrides = {
    ...electricity,
    chrome: { title: 'Desktop title', source: 'LLNL' },
    overrides: {
      compact: { other: 0.03, chrome: { title: 'Phone title' } },
      medium: { nodePadding: 4 },
    },
  };
  const labels = (result: ReturnType<typeof compileSankey>) =>
    result.nodes.map((n) => n.label.text);

  it('folds small nodes into "Other" only on phones', () => {
    const phone = compileSankey(withOverrides, { width: 360, height: 640 });
    const desktop = compileSankey(withOverrides, { width: 1280, height: 640 });
    const tablet = compileSankey(withOverrides, { width: 500, height: 640 });

    expect(labels(phone)).toContain('Other');
    expect(labels(phone)).not.toContain('Geothermal');
    expect(labels(desktop)).toContain('Geothermal');
    expect(labels(desktop)).not.toContain('Other');
    expect(labels(tablet)).toContain('Geothermal');
  });

  it('merges chrome one level deep at its breakpoint', () => {
    const phone = compileSankey(withOverrides, { width: 360, height: 640 });
    const desktop = compileSankey(withOverrides, { width: 1280, height: 640 });

    expect(phone.chrome.title?.text).toBe('Phone title');
    expect(phone.chrome.source?.text).toBe('LLNL');
    expect(desktop.chrome.title?.text).toBe('Desktop title');
  });

  it('applies a medium block only between 400 and 700px', () => {
    const gap = (result: ReturnType<typeof compileSankey>) => {
      const column = result.nodes.filter((n) => n.depth === 2).sort((a, b) => a.y - b.y);
      return column[1].y - (column[0].y + column[0].height);
    };
    const tablet = compileSankey(withOverrides, { width: 500, height: 640 });
    const plainTablet = compileSankey(electricity, { width: 500, height: 640 });
    const desktop = compileSankey(withOverrides, { width: 1280, height: 640 });
    const plainDesktop = compileSankey(electricity, { width: 1280, height: 640 });
    expect(gap(tablet)).toBeLessThan(gap(plainTablet));
    expect(gap(desktop)).toBeCloseTo(gap(plainDesktop));
  });

  it('rejects an unknown breakpoint', () => {
    expect(() =>
      compileSankey(
        { ...electricity, overrides: { phone: { other: 0.03 } } },
        { width: 360, height: 640 },
      ),
    ).toThrow(/unknown breakpoint "phone"/);
  });

  it.each([
    ['a field overrides cannot set', { data: [] }, '/overrides/compact/data'],
    ['a type swap', { type: 'line' }, '/overrides/compact/type'],
    ['a typo', { nodePaddng: 4 }, '/overrides/compact/nodePaddng'],
    ['a non-numeric padding', { nodePadding: 'x' }, '/overrides/compact/nodePadding'],
    ['a negative padding', { nodePadding: -2 }, '/overrides/compact/nodePadding'],
    ['an out-of-range other', { other: 5 }, '/overrides/compact/other'],
    ['an unknown label side', { nodeLabelAlign: 'top' }, '/overrides/compact/nodeLabelAlign'],
    ['a nodeSort of numbers', { nodeSort: [1, 2] }, '/overrides/compact/nodeSort'],
  ])('rejects %s at every width, naming its path', (_name, block, path) => {
    const spec = { ...electricity, overrides: { compact: block } };
    const result = validateSpec(spec);
    expect(result.errors.map((e) => e.path)).toEqual([path]);
    // A desktop compile, where the block is not active, fails too.
    expect(() => compileSankey(spec, { width: 1280, height: 640 })).toThrow(/overrides\.compact/);
  });
});
