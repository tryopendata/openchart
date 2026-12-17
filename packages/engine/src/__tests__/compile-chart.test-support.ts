/** Line and bar specs shared by the compileChart test files. */

// ---------------------------------------------------------------------------
// Test data
// ---------------------------------------------------------------------------

export const lineSpec = {
  mark: 'line' as const,
  data: [
    { date: '2020-01-01', value: 10, country: 'US' },
    { date: '2021-01-01', value: 40, country: 'US' },
    { date: '2020-01-01', value: 15, country: 'UK' },
    { date: '2021-01-01', value: 35, country: 'UK' },
  ],
  encoding: {
    x: { field: 'date', type: 'temporal' as const },
    y: { field: 'value', type: 'quantitative' as const },
    color: { field: 'country', type: 'nominal' as const },
  },
  chrome: {
    title: 'GDP Growth',
    subtitle: 'US vs UK over time',
    source: 'World Bank',
  },
};

export const barSpec = {
  mark: 'bar' as const,
  data: [
    { name: 'A', value: 10 },
    { name: 'B', value: 30 },
    { name: 'C', value: 20 },
  ],
  encoding: {
    x: { field: 'value', type: 'quantitative' as const },
    y: { field: 'name', type: 'nominal' as const },
  },
};
