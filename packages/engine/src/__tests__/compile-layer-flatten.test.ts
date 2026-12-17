import type { ChartSpec, LayerSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { flattenLayers } from '../compiler/normalize';
import { sharedData } from './compile-layer.test-support';

// ---------------------------------------------------------------------------
// flattenLayers
// ---------------------------------------------------------------------------

describe('flattenLayers', () => {
  it('flattens a simple two-layer spec into two ChartSpecs', () => {
    const spec: LayerSpec = {
      layer: [
        {
          mark: 'bar',
          data: sharedData,
          encoding: {
            x: { field: 'sales', type: 'quantitative' },
            y: { field: 'month', type: 'nominal' },
          },
        },
        {
          mark: 'line',
          data: sharedData,
          encoding: {
            x: { field: 'month', type: 'nominal' },
            y: { field: 'target', type: 'quantitative' },
          },
        },
      ],
    };

    const leaves = flattenLayers(spec);
    expect(leaves).toHaveLength(2);
    expect(leaves[0].mark).toBe('bar');
    expect(leaves[1].mark).toBe('line');
  });

  it('inherits shared data from parent when child has none', () => {
    // When children have data: [], they keep it. But if data is undefined, parent is used.
    const specNoChildData: LayerSpec = {
      data: sharedData,
      layer: [
        {
          mark: 'bar',
          encoding: {
            x: { field: 'sales', type: 'quantitative' },
            y: { field: 'month', type: 'nominal' },
          },
        } as ChartSpec,
        {
          mark: 'line',
          encoding: {
            x: { field: 'month', type: 'nominal' },
            y: { field: 'target', type: 'quantitative' },
          },
        } as ChartSpec,
      ],
    };

    const leaves = flattenLayers(specNoChildData);
    expect(leaves).toHaveLength(2);
    expect(leaves[0].data).toEqual(sharedData);
    expect(leaves[1].data).toEqual(sharedData);
  });

  it('inherits shared encoding from parent, child channels override', () => {
    const spec: LayerSpec = {
      data: sharedData,
      encoding: {
        x: { field: 'month', type: 'nominal' },
        color: { field: 'region', type: 'nominal' },
      },
      layer: [
        {
          mark: 'bar',
          encoding: {
            y: { field: 'sales', type: 'quantitative' },
          },
        } as ChartSpec,
        {
          mark: 'line',
          encoding: {
            y: { field: 'target', type: 'quantitative' },
            // Override x from parent
            x: { field: 'month', type: 'ordinal' },
          },
        } as ChartSpec,
      ],
    };

    const leaves = flattenLayers(spec);
    expect(leaves).toHaveLength(2);

    // First leaf: inherits x and color from parent, has own y
    expect(leaves[0].encoding.x?.field).toBe('month');
    expect(leaves[0].encoding.x?.type).toBe('nominal');
    expect(leaves[0].encoding.y?.field).toBe('sales');
    expect(leaves[0].encoding.color).toEqual({ field: 'region', type: 'nominal' });

    // Second leaf: overrides x, inherits color from parent, has own y
    expect(leaves[1].encoding.x?.type).toBe('ordinal');
    expect(leaves[1].encoding.y?.field).toBe('target');
    expect(leaves[1].encoding.color).toEqual({ field: 'region', type: 'nominal' });
  });

  it('chains parent transforms before child transforms', () => {
    const spec: LayerSpec = {
      data: sharedData,
      transform: [{ filter: { field: 'region', equal: 'West' } }],
      layer: [
        {
          mark: 'bar',
          transform: [{ filter: { field: 'sales', gt: 100 } }],
          encoding: {
            x: { field: 'sales', type: 'quantitative' },
            y: { field: 'month', type: 'nominal' },
          },
        } as ChartSpec,
      ],
    };

    const leaves = flattenLayers(spec);
    expect(leaves).toHaveLength(1);
    expect(leaves[0].transform).toHaveLength(2);
    // Parent transform first
    expect(leaves[0].transform![0]).toEqual({ filter: { field: 'region', equal: 'West' } });
    // Child transform second
    expect(leaves[0].transform![1]).toEqual({ filter: { field: 'sales', gt: 100 } });
  });

  it('handles nested layers recursively', () => {
    const spec: LayerSpec = {
      data: sharedData,
      layer: [
        {
          // Nested LayerSpec
          layer: [
            {
              mark: 'bar',
              encoding: {
                x: { field: 'sales', type: 'quantitative' },
                y: { field: 'month', type: 'nominal' },
              },
            } as ChartSpec,
            {
              mark: 'line',
              encoding: {
                x: { field: 'month', type: 'nominal' },
                y: { field: 'target', type: 'quantitative' },
              },
            } as ChartSpec,
          ],
        } as LayerSpec,
        {
          mark: 'point',
          encoding: {
            x: { field: 'month', type: 'nominal' },
            y: { field: 'sales', type: 'quantitative' },
          },
        } as ChartSpec,
      ],
    };

    const leaves = flattenLayers(spec);
    expect(leaves).toHaveLength(3);
    expect(leaves[0].mark).toBe('bar');
    expect(leaves[1].mark).toBe('line');
    expect(leaves[2].mark).toBe('point');
    // All should inherit data from the top-level parent
    for (const leaf of leaves) {
      expect(leaf.data).toEqual(sharedData);
    }
  });
});
