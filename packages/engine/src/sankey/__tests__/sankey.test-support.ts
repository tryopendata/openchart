/** Shared sankey fixtures: a five-node flow and the LLNL electricity flows. */

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

/** Five nodes in three columns: A and B feed C, which splits to D and E. */
export const basicSpec = {
  type: 'sankey' as const,
  data: [
    { from: 'A', to: 'C', amount: 10 },
    { from: 'B', to: 'C', amount: 20 },
    { from: 'C', to: 'D', amount: 15 },
    { from: 'C', to: 'E', amount: 15 },
  ],
  encoding: {
    source: { field: 'from', type: 'nominal' as const },
    target: { field: 'to', type: 'nominal' as const },
    value: { field: 'amount', type: 'quantitative' as const },
  },
};

/** The desktop compile size used unless a case needs another. */
export const defaultOptions = { width: 600, height: 400 };

/** The default theme's frame padding, in px. */
export const THEME_PADDING = 20;

/** US electricity generation in 2024 (LLNL, quads): fuels in, sectors out. */
export const electricity = {
  type: 'sankey' as const,
  data: [
    { source: 'Solar', target: 'Electricity generation', value: 0.75 },
    { source: 'Nuclear', target: 'Electricity generation', value: 8.17 },
    { source: 'Hydro', target: 'Electricity generation', value: 0.83 },
    { source: 'Wind', target: 'Electricity generation', value: 1.54 },
    { source: 'Natural gas', target: 'Electricity generation', value: 13.94 },
    { source: 'Coal', target: 'Electricity generation', value: 7.01 },
    { source: 'Biomass', target: 'Electricity generation', value: 0.32 },
    { source: 'Geothermal', target: 'Electricity generation', value: 0.05 },
    { source: 'Petroleum', target: 'Electricity generation', value: 0.17 },
    { source: 'Net electricity imports', target: 'Electricity generation', value: 0.01 },
    { source: 'Electricity generation', target: 'Residential', value: 5.06 },
    { source: 'Electricity generation', target: 'Commercial', value: 4.95 },
    { source: 'Electricity generation', target: 'Industrial', value: 3.53 },
    { source: 'Electricity generation', target: 'Transportation', value: 0.02 },
    { source: 'Electricity generation', target: 'Rejected energy', value: 19.21 },
  ],
  encoding: {
    source: { field: 'source', type: 'nominal' as const },
    target: { field: 'target', type: 'nominal' as const },
    value: { field: 'value', type: 'quantitative' as const },
  },
};
