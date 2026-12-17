/** A valid line spec shared by the validateSpec test files. */

// ---------------------------------------------------------------------------
// Test data
// ---------------------------------------------------------------------------

export const validLineData = [
  { date: '2020-01-01', value: 10, country: 'US' },
  { date: '2021-01-01', value: 20, country: 'US' },
  { date: '2022-01-01', value: 30, country: 'UK' },
];

export const validLineSpec = {
  mark: 'line',
  data: validLineData,
  encoding: {
    x: { field: 'date', type: 'temporal' },
    y: { field: 'value', type: 'quantitative' },
    color: { field: 'country', type: 'nominal' },
  },
  chrome: { title: 'GDP Growth' },
};
