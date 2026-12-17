import { describe, expect, it } from 'vitest';
import { compileTileMap } from '../../compile';

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const basicSpec = {
  type: 'tilemap' as const,
  data: { CA: 5.4, TX: 4.1, NY: 4.5, FL: 3.3, IL: 4.6 } as Record<string, number>,
};

const fullSpec = {
  type: 'tilemap' as const,
  data: {
    AL: 2.7,
    AK: 6.4,
    AZ: 3.5,
    AR: 3.4,
    CA: 5.4,
    CO: 3.4,
    CT: 4.1,
    DE: 4.4,
    FL: 3.3,
    GA: 3.4,
    HI: 3.2,
    ID: 3.0,
    IL: 4.6,
    IN: 3.3,
    IA: 2.7,
    KS: 3.2,
    KY: 4.4,
    LA: 3.6,
    ME: 3.6,
    MD: 1.8,
    MA: 3.3,
    MI: 4.2,
    MN: 2.8,
    MS: 3.7,
    MO: 3.5,
    MT: 2.9,
    NE: 2.2,
    NV: 5.4,
    NH: 2.4,
    NJ: 4.8,
    NM: 4.1,
    NY: 4.5,
    NC: 3.5,
    ND: 1.9,
    OH: 4.0,
    OK: 3.9,
    OR: 4.2,
    PA: 3.4,
    RI: 3.8,
    SC: 3.3,
    SD: 2.0,
    TN: 3.5,
    TX: 4.1,
    UT: 2.9,
    VT: 2.3,
    VA: 2.9,
    WA: 4.6,
    WV: 4.0,
    WI: 2.9,
    WY: 3.2,
    DC: 5.2,
  } as Record<string, number>,
};

const defaultOptions = { width: 600, height: 400 };

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('compileTileMap', () => {
  it('always renders all 51 state tiles', () => {
    const result = compileTileMap(basicSpec, defaultOptions);
    // The 50 states plus DC, each once, whether or not the data names it.
    const codes = result.tiles.map((t) => t.stateCode);
    expect(codes).toHaveLength(51);
    expect(new Set(codes).size).toBe(51);
    expect(codes).toEqual(expect.arrayContaining(['AK', 'DC', 'HI', 'ME', 'CA', 'TX']));
  });

  it('marks data-bearing states as hasData: true', () => {
    const result = compileTileMap(basicSpec, defaultOptions);

    const caTile = result.tiles.find((t) => t.stateCode === 'CA')!;
    expect(caTile.hasData).toBe(true);
    expect(caTile.value).toBe(5.4);

    const dataTiles = result.tiles.filter((t) => t.hasData);
    expect(dataTiles).toHaveLength(5);
    const codes = dataTiles.map((t) => t.stateCode).sort();
    expect(codes).toEqual(['CA', 'FL', 'IL', 'NY', 'TX']);
  });

  it('marks missing states as hasData: false with neutral fill', () => {
    const result = compileTileMap(basicSpec, defaultOptions);

    const akTile = result.tiles.find((t) => t.stateCode === 'AK')!;
    expect(akTile).toBeDefined();
    expect(akTile.hasData).toBe(false);
    expect(akTile.value).toBeNull();
    expect(akTile.formattedValue).toBe('–');
  });

  it('all tiles have valid position and size (x >= 0, y >= 0, size > 0)', () => {
    const result = compileTileMap(fullSpec, defaultOptions);

    for (const tile of result.tiles) {
      expect(tile.x).toBeGreaterThanOrEqual(0);
      expect(tile.y).toBeGreaterThanOrEqual(0);
      expect(tile.size).toBeGreaterThan(0);
    }
  });

  it('data tiles use opacity-based encoding with a single base color', () => {
    const result = compileTileMap(basicSpec, defaultOptions);

    const dataTiles = result.tiles.filter((t) => t.hasData);
    for (const tile of dataTiles) {
      expect(tile.fill).toMatch(/^#[0-9a-f]{6}$/i);
    }

    const fills = new Set(dataTiles.map((t) => t.fill));
    expect(fills.size).toBe(1);

    const opacities = new Set(dataTiles.map((t) => t.fillOpacity));
    expect(opacities.size).toBeGreaterThan(1);
  });

  it('compiles tabular DataRow[] data with encoding', () => {
    const spec = {
      type: 'tilemap' as const,
      data: [
        { code: 'CA', rate: 5.4 },
        { code: 'TX', rate: 4.1 },
        { code: 'NY', rate: 4.5 },
      ],
      encoding: {
        state: { field: 'code', type: 'nominal' as const },
        value: { field: 'rate', type: 'quantitative' as const },
      },
    };

    const result = compileTileMap(spec, defaultOptions);

    expect(result.tiles).toHaveLength(51);
    const dataTiles = result.tiles.filter((t) => t.hasData);
    expect(dataTiles).toHaveLength(3);
    const codes = dataTiles.map((t) => t.stateCode).sort();
    expect(codes).toEqual(['CA', 'NY', 'TX']);
  });

  it('handles null values in record-map data as missing', () => {
    const spec = {
      type: 'tilemap' as const,
      data: { CA: 5.4, TX: null, NY: 4.5 } as Record<string, number | null>,
    };

    const result = compileTileMap(spec, defaultOptions);

    const caTile = result.tiles.find((t) => t.stateCode === 'CA')!;
    expect(caTile.hasData).toBe(true);

    const txTile = result.tiles.find((t) => t.stateCode === 'TX')!;
    expect(txTile.hasData).toBe(false);
    expect(txTile.value).toBeNull();
  });

  describe('gradient legend', () => {
    it('has correct min/max labels', () => {
      const result = compileTileMap(basicSpec, defaultOptions);

      expect(result.gradientLegend).not.toBeNull();
      // basicSpec spans FL 3.3 .. CA 5.4; the endpoints read like those tiles do.
      const tile = (code: string) => result.tiles.find((t) => t.stateCode === code)!;
      expect(Number(result.gradientLegend!.minLabel)).toBe(3.3);
      expect(Number(result.gradientLegend!.maxLabel)).toBe(5.4);
      expect(result.gradientLegend!.minLabel).toBe(tile('FL').formattedValue);
      expect(result.gradientLegend!.maxLabel).toBe(tile('CA').formattedValue);
    });

    it('has colorStops', () => {
      const result = compileTileMap(basicSpec, defaultOptions);

      expect(result.gradientLegend!.colorStops.length).toBeGreaterThan(0);
      for (const stop of result.gradientLegend!.colorStops) {
        expect(stop.offset).toBeGreaterThanOrEqual(0);
        expect(stop.offset).toBeLessThanOrEqual(1);
        expect(stop.color).toMatch(/^(#[0-9a-f]{6}|rgba?\([^)]+\))$/i);
      }
    });

    it('is null when legend.show is false', () => {
      const spec = { ...basicSpec, legend: { show: false } };
      const result = compileTileMap(spec, defaultOptions);

      expect(result.gradientLegend).toBeNull();
    });

    it('keys "No data" beside the ramp only when tiles are empty', () => {
      // fullSpec covers all 51 tiles, so nothing is missing and nothing is keyed.
      const complete = compileTileMap(fullSpec, defaultOptions);
      expect(complete.tiles.every((t) => t.hasData)).toBe(true);
      expect(complete.gradientLegend!.noData).toBeUndefined();

      const sparse = compileTileMap(basicSpec, defaultOptions);
      const noData = sparse.gradientLegend!.noData;
      expect(noData).toBeDefined();
      expect(noData!.label).toBe('No data');
      // The swatch sits right of the bar, not inside it.
      expect(noData!.x).toBeGreaterThan(
        sparse.gradientLegend!.bounds.x + sparse.gradientLegend!.bounds.width,
      );
      // And carries the same fill the empty tiles do.
      const empty = sparse.tiles.find((t) => !t.hasData)!;
      expect(noData!.fill).toBe(empty.fill);
    });
  });

  describe('tile label ink', () => {
    // The bug this guards: the luminance flip used to run on the BASE color, so
    // a deep blue at 0.25 alpha (a near-white tile) got white text.
    const twoTone = {
      type: 'tilemap',
      data: [
        { state: 'CA', value: 1 },
        { state: 'TX', value: 100 },
      ],
      encoding: {
        state: { field: 'state', type: 'nominal' },
        value: { field: 'value', type: 'quantitative' },
      },
    };

    it('inks a low-opacity tile dark and a full-opacity tile light', () => {
      const result = compileTileMap(twoTone, defaultOptions);
      const low = result.tiles.find((t) => t.stateCode === 'CA')!;
      const high = result.tiles.find((t) => t.stateCode === 'TX')!;

      expect(low.fillOpacity).toBeLessThan(0.5);
      expect(high.fillOpacity).toBe(1);
      expect(low.label.style.fill).not.toBe('#ffffff');
      expect(high.label.style.fill).toBe('#ffffff');
    });

    it('keeps legible axis ink on empty tiles', () => {
      const result = compileTileMap(twoTone, {
        ...defaultOptions,
        theme: { colors: { axis: '#434343' } },
      });
      const empty = result.tiles.find((t) => !t.hasData)!;
      expect(empty.label.style.fill).toBe(result.theme.colors.axis);
    });
  });

  describe('valueFormat', () => {
    it('applies to tile formattedValue', () => {
      const spec = { ...basicSpec, valueFormat: '.1f' };
      const result = compileTileMap(spec, defaultOptions);

      const caTile = result.tiles.find((t) => t.stateCode === 'CA');
      expect(caTile).toBeDefined();
      expect(caTile!.formattedValue).toBe('5.4');
    });
  });

  describe('dark mode', () => {
    it('reverses palette direction compared to light mode', () => {
      const lightResult = compileTileMap(basicSpec, defaultOptions);
      const darkResult = compileTileMap(basicSpec, { ...defaultOptions, darkMode: true });

      const lightFL = lightResult.tiles.find((t) => t.stateCode === 'FL');
      const darkFL = darkResult.tiles.find((t) => t.stateCode === 'FL');
      expect(lightFL!.fill).not.toBe(darkFL!.fill);
    });
  });

  describe('chrome', () => {
    it('resolves title and subtitle', () => {
      const spec = {
        ...basicSpec,
        chrome: {
          title: 'Test Title',
          subtitle: 'Test Subtitle',
        },
      };
      const result = compileTileMap(spec, defaultOptions);

      expect(result.chrome.title).toBeDefined();
      expect(result.chrome.title!.text).toBe('Test Title');
      expect(result.chrome.subtitle).toBeDefined();
      expect(result.chrome.subtitle!.text).toBe('Test Subtitle');
    });
  });

  describe('chromeLayout', () => {
    const chromeSpec = {
      ...basicSpec,
      chrome: {
        title:
          'A long tilemap headline that wraps to several lines on a narrow container and adds real chrome height above the grid',
        subtitle: 'A supporting subtitle that also occupies chrome vertical space here',
      },
    };
    // Narrow container so the tile grid is width-constrained: growing the plot
    // area alone would not lengthen the SVG, which is exactly the case the grow
    // floor must handle.
    const narrowOptions = { width: 340, height: 500 };

    it('grows the SVG by at least the chrome height even when the grid is width-bound', () => {
      const subtract = compileTileMap({ ...chromeSpec, chromeLayout: 'subtract' }, narrowOptions);
      const grow = compileTileMap({ ...chromeSpec, chromeLayout: 'grow' }, narrowOptions);

      const chromeHeight = subtract.chrome.topHeight + subtract.chrome.bottomHeight;
      expect(chromeHeight).toBeGreaterThan(0);
      // The grow floor guarantees the SVG lengthens by the full chrome height,
      // not the ~0px a width-constrained grid would otherwise contribute.
      expect(grow.height).toBeGreaterThanOrEqual(narrowOptions.height + chromeHeight);
      expect(grow.height).toBeGreaterThan(subtract.height);
    });

    it('defaults to subtract (no growth) when chromeLayout is omitted', () => {
      const omitted = compileTileMap(chromeSpec, narrowOptions);
      const explicit = compileTileMap({ ...chromeSpec, chromeLayout: 'subtract' }, narrowOptions);
      expect(omitted.height).toBe(explicit.height);
    });
  });

  describe('tooltip descriptors', () => {
    it('contains entries for all tiles', () => {
      const result = compileTileMap(basicSpec, defaultOptions);

      expect(result.tooltipDescriptors.has('CA')).toBe(true);
      expect(result.tooltipDescriptors.has('TX')).toBe(true);
      expect(result.tooltipDescriptors.size).toBe(51);
    });

    it('tooltip has title and value field', () => {
      const result = compileTileMap(basicSpec, defaultOptions);

      const tooltip = result.tooltipDescriptors.get('CA')!;
      expect(tooltip.title).toBe('California');
      expect(tooltip.fields.length).toBeGreaterThan(0);
      expect(tooltip.fields.some((f) => f.label === 'Value')).toBe(true);
    });
  });

  describe('a11y', () => {
    it('generates descriptive alt text', () => {
      const result = compileTileMap(basicSpec, defaultOptions);

      expect(result.a11y.altText).toContain('Tile map');
      expect(result.a11y.altText).toContain('US states');
    });

    it('has a data table fallback', () => {
      const result = compileTileMap(basicSpec, defaultOptions);

      // One row per tile in grid order; states without data read as a dash.
      const rows = result.a11y.dataTableFallback;
      expect(rows.map(([code]) => code)).toEqual(result.tiles.map((t) => t.stateCode));
      expect(rows.filter(([, value]) => value !== '–')).toEqual([
        ['NY', '4.50'],
        ['IL', '4.60'],
        ['CA', '5.40'],
        ['TX', '4.10'],
        ['FL', '3.30'],
      ]);
    });
  });

  describe('validation', () => {
    it('throws on non-tilemap spec', () => {
      const chartSpec = {
        mark: 'bar' as const,
        data: [{ x: 1, y: 2 }],
        encoding: {
          x: { field: 'x', type: 'quantitative' as const },
          y: { field: 'y', type: 'quantitative' as const },
        },
      };

      expect(() => compileTileMap(chartSpec, defaultOptions)).toThrow(/non-tilemap/);
    });

    it('throws on empty record-map data', () => {
      const spec = {
        type: 'tilemap' as const,
        data: {} as Record<string, number>,
      };

      expect(() => compileTileMap(spec, defaultOptions)).toThrow(
        'Invalid spec:\n/data: Spec error: "data" must have at least one entry',
      );
    });
  });

  describe('dimensions', () => {
    it('width matches compile options, height fits content', () => {
      const result = compileTileMap(basicSpec, defaultOptions);

      expect(result.width).toBe(600);
      expect(result.height).toBeGreaterThan(0);
      expect(result.height).toBeLessThanOrEqual(400);
    });

    it('works with different container sizes', () => {
      const result = compileTileMap(basicSpec, { width: 800, height: 600 });

      expect(result.width).toBe(800);
      expect(result.height).toBeGreaterThan(0);
      expect(result.height).toBeLessThanOrEqual(600);
    });
  });

  describe('palette', () => {
    it('uses the paired theme ramp for every data tile in each mode', () => {
      const spec = {
        ...basicSpec,
        theme: {
          colors: {
            sequential: {
              blue: [
                { light: '#123456', dark: '#654321' },
                { light: '#abcdef', dark: '#fedcba' },
              ],
            },
          },
        },
      };
      const fills = (darkMode: boolean) =>
        compileTileMap(spec, { ...defaultOptions, darkMode })
          .tiles.filter((tile) => tile.hasData)
          .map((tile) => [tile.stateCode, tile.fill])
          .sort((a, b) => a[0].localeCompare(b[0]));
      expect(fills(false)).toEqual(
        [
          ['CA', '#abcdef'],
          ['TX', '#abcdef'],
          ['NY', '#abcdef'],
          ['FL', '#abcdef'],
          ['IL', '#abcdef'],
        ].sort((a, b) => a[0].localeCompare(b[0])),
      );
      expect(fills(true)).toEqual(
        [
          ['CA', '#654321'],
          ['TX', '#654321'],
          ['NY', '#654321'],
          ['FL', '#654321'],
          ['IL', '#654321'],
        ].sort((a, b) => a[0].localeCompare(b[0])),
      );
    });

    it('uses the specified palette (data tiles differ between palettes)', () => {
      const blueResult = compileTileMap(basicSpec, defaultOptions);
      const greenResult = compileTileMap({ ...basicSpec, palette: 'green' }, defaultOptions);

      const blueCa = blueResult.tiles.find((t) => t.stateCode === 'CA')!;
      const greenCa = greenResult.tiles.find((t) => t.stateCode === 'CA')!;
      expect(blueCa.fill).not.toBe(greenCa.fill);
    });
  });

  // ---------------------------------------------------------------------------
  // Categorical mode
  // ---------------------------------------------------------------------------

  describe('categorical mode', () => {
    const categoricalRecordSpec = {
      type: 'tilemap' as const,
      data: {
        CA: 'medical_only',
        TX: 'philosophical',
        NY: 'religious',
        FL: 'medical_only',
        WA: 'philosophical',
      } as Record<string, string>,
      colors: {
        medical_only: '#ee4a73',
        religious: '#e07d00',
        philosophical: '#06b6d4',
      },
    };

    const categoricalTabularSpec = {
      type: 'tilemap' as const,
      data: [
        { state_code: 'CA', exemption_category: 'medical_only' },
        { state_code: 'TX', exemption_category: 'philosophical' },
        { state_code: 'NY', exemption_category: 'religious' },
        { state_code: 'MS', exemption_category: 'medical_only' },
      ],
      encoding: {
        state: { field: 'state_code', type: 'nominal' as const },
        value: { field: 'exemption_category', type: 'nominal' as const },
        color: { field: 'exemption_category', type: 'nominal' as const },
      },
      colors: {
        medical_only: '#ee4a73',
        religious: '#e07d00',
        philosophical: '#06b6d4',
      },
    };

    it('renders 51 tiles with record-map string data', () => {
      const result = compileTileMap(categoricalRecordSpec, defaultOptions);
      expect(result.tiles).toHaveLength(51);
      expect(result.tiles.filter((t) => t.hasData).length).toBe(
        Object.keys(categoricalRecordSpec.data).length,
      );
    });

    it('assigns distinct fill colors per category', () => {
      const result = compileTileMap(categoricalRecordSpec, defaultOptions);

      const caTile = result.tiles.find((t) => t.stateCode === 'CA')!;
      const txTile = result.tiles.find((t) => t.stateCode === 'TX')!;
      const nyTile = result.tiles.find((t) => t.stateCode === 'NY')!;
      const flTile = result.tiles.find((t) => t.stateCode === 'FL')!;

      expect(caTile.fill).toBe('#ee4a73');
      expect(txTile.fill).toBe('#06b6d4');
      expect(nyTile.fill).toBe('#e07d00');
      expect(flTile.fill).toBe('#ee4a73');
    });

    it('uses fillOpacity of 1 for all data tiles (no opacity encoding)', () => {
      const result = compileTileMap(categoricalRecordSpec, defaultOptions);
      const dataTiles = result.tiles.filter((t) => t.hasData);
      for (const tile of dataTiles) {
        expect(tile.fillOpacity).toBe(1);
      }
    });

    it('produces categoricalLegend (not gradientLegend)', () => {
      const result = compileTileMap(categoricalRecordSpec, defaultOptions);

      expect(result.gradientLegend).toBeNull();
      expect(result.categoricalLegend).not.toBeNull();
      expect(result.categoricalLegend!.type).toBe('categorical');
    });

    it('legend entries match categories in data order', () => {
      const result = compileTileMap(categoricalRecordSpec, defaultOptions);

      const labels = result.categoricalLegend!.entries.map((e) => e.label);
      expect(labels).toEqual(['Medical Only', 'Philosophical', 'Religious']);
    });

    it('legend entry colors match the colors map', () => {
      const result = compileTileMap(categoricalRecordSpec, defaultOptions);

      const entries = result.categoricalLegend!.entries;
      expect(entries.find((e) => e.label === 'Medical Only')!.color).toBe('#ee4a73');
      expect(entries.find((e) => e.label === 'Religious')!.color).toBe('#e07d00');
      expect(entries.find((e) => e.label === 'Philosophical')!.color).toBe('#06b6d4');
    });

    it('works with tabular data and explicit encoding', () => {
      const result = compileTileMap(categoricalTabularSpec, defaultOptions);

      const dataTiles = result.tiles.filter((t) => t.hasData);
      expect(dataTiles).toHaveLength(4);

      const caTile = result.tiles.find((t) => t.stateCode === 'CA')!;
      expect(caTile.fill).toBe('#ee4a73');
      expect(caTile.formattedValue).toBe('Medical Only');
    });

    it('uses default categorical palette when no colors map provided', () => {
      const spec = {
        type: 'tilemap' as const,
        data: { CA: 'a', TX: 'b', NY: 'c' } as Record<string, string>,
      };
      const result = compileTileMap(spec, defaultOptions);

      const dataTiles = result.tiles.filter((t) => t.hasData);
      const fills = new Set(dataTiles.map((t) => t.fill));
      expect(fills.size).toBe(3);

      expect(result.categoricalLegend).not.toBeNull();
    });

    it('missing states get neutral fill in categorical mode', () => {
      const result = compileTileMap(categoricalRecordSpec, defaultOptions);

      const akTile = result.tiles.find((t) => t.stateCode === 'AK')!;
      expect(akTile.hasData).toBe(false);
      expect(akTile.formattedValue).toBe('–');
    });

    it('a11y alt text lists categories', () => {
      const result = compileTileMap(categoricalRecordSpec, defaultOptions);

      expect(result.a11y.altText).toContain('categories');
      expect(result.a11y.altText).toContain('Medical Only');
    });

    it('hides categorical legend when legend.show is false', () => {
      const spec = { ...categoricalRecordSpec, legend: { show: false } };
      const result = compileTileMap(spec, defaultOptions);

      expect(result.categoricalLegend).toBeNull();
    });

    it('stores category in tile.data for data-bearing tiles only', () => {
      const result = compileTileMap(categoricalRecordSpec, defaultOptions);

      const caTile = result.tiles.find((t) => t.stateCode === 'CA')!;
      expect(caTile.data.category).toBe('medical_only');

      const akTile = result.tiles.find((t) => t.stateCode === 'AK')!;
      expect(akTile.data.category).toBeUndefined();
    });

    it('category colors are the same in dark and light mode', () => {
      const lightResult = compileTileMap(categoricalRecordSpec, defaultOptions);
      const darkResult = compileTileMap(categoricalRecordSpec, {
        ...defaultOptions,
        darkMode: true,
      });

      const lightCA = lightResult.tiles.find((t) => t.stateCode === 'CA')!;
      const darkCA = darkResult.tiles.find((t) => t.stateCode === 'CA')!;
      expect(lightCA.fill).toBe(darkCA.fill);
      expect(lightCA.fill).toBe('#ee4a73');
    });

    it('colors map takes precedence over palette (categorical wins)', () => {
      const spec = {
        ...categoricalRecordSpec,
        palette: 'green' as const,
      };
      const result = compileTileMap(spec, defaultOptions);

      expect(result.categoricalLegend).not.toBeNull();
      expect(result.gradientLegend).toBeNull();

      const caTile = result.tiles.find((t) => t.stateCode === 'CA')!;
      expect(caTile.fill).toBe('#ee4a73');
    });

    it('wraps categorical palette colors when categories exceed palette length', () => {
      const manyCategories: Record<string, string> = {};
      const letters = 'ABCDEFGHIJKLM';
      const states = ['AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA', 'HI', 'ID', 'IL'];
      for (let i = 0; i < states.length; i++) {
        manyCategories[states[i]] = letters[i];
      }
      const spec = {
        type: 'tilemap' as const,
        data: manyCategories,
      };
      const result = compileTileMap(spec, defaultOptions);

      // Category 'A' (index 0) and 'G' (index 6) share the same palette slot
      // after wrapping the six-hue categorical ramp.
      const alTile = result.tiles.find((t) => t.stateCode === 'AL')!; // category A, palette[0]
      const ctTile = result.tiles.find((t) => t.stateCode === 'CT')!; // category G, palette[6 % 6 = 0]
      expect(alTile.fill).toBe(ctTile.fill);
    });

    it('tooltip uses "Category" label for categorical tiles', () => {
      const result = compileTileMap(categoricalRecordSpec, defaultOptions);

      const tooltip = result.tooltipDescriptors.get('CA')!;
      expect(tooltip.fields[0].label).toBe('Category');
    });

    it('formattedValue shows formatted label, not raw key', () => {
      const result = compileTileMap(categoricalRecordSpec, defaultOptions);

      const caTile = result.tiles.find((t) => t.stateCode === 'CA')!;
      expect(caTile.formattedValue).toBe('Medical Only');
    });

    it('suppresses value labels in categorical mode (showValueLabels: false)', () => {
      const result = compileTileMap(categoricalRecordSpec, defaultOptions);

      // All tiles should have valueLabel.visible = false in categorical mode
      const dataTiles = result.tiles.filter((t) => t.hasData);
      for (const tile of dataTiles) {
        expect(tile.valueLabel.visible).toBe(false);
      }
    });
  });

  describe('value label visibility', () => {
    it('shows value labels by default in quantitative mode (when tile size permits)', () => {
      const result = compileTileMap(basicSpec, defaultOptions);

      // 600px wide gives 29px tiles, past the 24px threshold for value labels.
      const dataTiles = result.tiles.filter((t) => t.hasData);
      expect(dataTiles[0].size).toBeGreaterThanOrEqual(24);
      expect(dataTiles.map((t) => [t.stateCode, t.valueLabel.visible, t.valueLabel.text])).toEqual([
        ['NY', true, '4.50'],
        ['IL', true, '4.60'],
        ['CA', true, '5.40'],
        ['TX', true, '4.10'],
        ['FL', true, '3.30'],
      ]);
    });

    it('hides value labels when tile size is too small (< 24px)', () => {
      // Use a very narrow container to force small tiles
      const result = compileTileMap(basicSpec, { width: 200, height: 400 });

      // 200px wide gives 10px tiles, under the 24px threshold.
      const dataTiles = result.tiles.filter((t) => t.hasData);
      expect(dataTiles).toHaveLength(5);
      expect(dataTiles[0].size).toBeLessThan(24);
      expect(dataTiles.map((t) => t.valueLabel.visible)).toEqual([
        false,
        false,
        false,
        false,
        false,
      ]);
    });
  });
});

describe('tilemap numeric observations', () => {
  it.each([
    null,
    undefined,
    '',
    '  ',
    false,
    true,
    NaN,
    Infinity,
    -Infinity,
    'Infinity',
    'bad',
  ])('keeps %s missing while retaining numeric zero and numeric strings', (value) => {
    const layout = compileTileMap(
      {
        type: 'tilemap',
        data: [
          { state: 'CA', value },
          { state: 'TX', value: 0 },
          { state: 'NY', value: ' 20 ' },
        ],
        encoding: {
          state: { field: 'state', type: 'nominal' },
          value: { field: 'value', type: 'quantitative' },
        },
      },
      defaultOptions,
    );
    expect(layout.tiles.find((tile) => tile.stateCode === 'CA')).toMatchObject({
      value: null,
      hasData: false,
    });
    expect(layout.tiles.find((tile) => tile.stateCode === 'TX')).toMatchObject({
      value: 0,
      hasData: true,
    });
    expect(layout.tiles.find((tile) => tile.stateCode === 'NY')).toMatchObject({
      value: 20,
      hasData: true,
    });
    expect(layout.tiles.every((tile) => Number.isFinite(tile.fillOpacity))).toBe(true);
  });
});

it.each([
  390, 1280,
])('anchors complete attribution to the actual tile-grid content at %spx', (width) => {
  const layout = compileTileMap(
    {
      ...basicSpec,
      chrome: {
        source: 'Source: Long county administrative records and open research data, 2020–2025',
        byline: 'Analysis: Research team',
        footer: 'Methods and coverage',
        brand: { text: 'Our research\nOpen methods', style: { fontSize: 20 } },
      },
    },
    { width, height: 500 },
  );
  expect(layout.chrome.brand?.text).toContain('Open methods');
  expect(layout.chrome.watermark).toBeUndefined();
  const anchor = layout.chrome.bottomAnchorY!;
  expect(anchor).toBeGreaterThan(Math.max(...layout.tiles.map((t) => t.y + t.size)));
  for (const key of ['source', 'byline', 'footer', 'brand'] as const) {
    const item = layout.chrome[key]!;
    expect(anchor + item.y + item.style.fontSize).toBeLessThan(layout.height);
  }
});
