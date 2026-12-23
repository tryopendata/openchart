/** Decides whether a response in the compact format gives the chart its case asks for. */
import { isDeepStrictEqual } from 'node:util';
import { compileChart } from '@opendata-ai/openchart-engine';

/** Rows without the header, as sorted sets of cells: bars can run either way and sort either way. */
const cells = (rows) => rows.map((row) => row.map((cell) => JSON.stringify(cell)).sort().join()).sort();

/** The channels by what they show, since the measure can be on x or y. */
function byRole({ x, y, color }) {
  const [measure, category] = x.type === 'quantitative' ? [x, y] : [y, x];
  return { measure, category, color };
}

/**
 * Decode `output` with the case's own rows, compile the chart and compare what it plots.
 *
 * @returns {string[]} What is wrong, or an empty list for a pass.
 */
export function grade(testCase, generation, output) {
  const result = generation.decode(output, testCase.rows);
  if (!result.ok) return result.errors.map(({ path, message }) => `${path || '(root)'}: ${message}`);
  const { kind, spec, reason } = result.value;
  if (!testCase.plotted) {
    return kind === 'unsupported' ? [] : ['Drew a chart for a request the format cannot express.'];
  }
  if (kind === 'unsupported') return [`Declined a chart it could draw: ${reason}`];
  const problems = [];
  const [, ...plotted] = compileChart(spec, { width: 640, height: 400 }).a11y.dataTableFallback;
  if (!isDeepStrictEqual(cells(plotted), cells(testCase.plotted))) {
    problems.push(`Plotted ${JSON.stringify(plotted)}, expected ${JSON.stringify(testCase.plotted)}.`);
  }
  const channels = byRole(spec.encoding);
  for (const [role, options] of Object.entries(testCase.encoding ?? {})) {
    for (const [key, allowed] of Object.entries(options)) {
      const value = channels[role]?.[key];
      if (!allowed.includes(value)) problems.push(`${role} ${key} is ${JSON.stringify(value)}.`);
    }
  }
  return problems;
}
