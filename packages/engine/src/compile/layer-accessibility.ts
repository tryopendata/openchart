/** Assemble the figure's accessible observations in authored order, independent of paint order. */
import {
  type ChartLayout,
  type DataRow,
  MAX_SR_TABLE_ROWS,
  type Mark,
} from '@opendata-ai/openchart-core';
import type { NormalizedChartSpec } from '../compiler/types';
import { observationKey } from '../design/identity';
import { buildChartA11y } from './accessibility';
import type { PreparedChart } from './prepare';

function observations(leaves: PreparedChart[]) {
  const populated = leaves
    .filter((leaf) => leaf.chartSpec.data.length)
    .map((leaf) => leaf.chartSpec);
  if (!populated.length) return [leaves[0].chartSpec];
  // Labels and single-axis reference rules describe the data marks. Keep them
  // as observations in their own right when they are all the figure contains.
  const data = populated.filter(
    ({ markType, encoding }) =>
      markType !== 'text' && (markType !== 'rule' || (encoding.x && encoding.y)),
  );
  return data.length ? data : populated;
}

/** Match overlays by encoded values, keeping repeated observations within any one leaf. */
function combineRows(specs: NormalizedChartSpec[], fields: string[]) {
  if (specs.every((spec) => spec.data === specs[0].data)) return specs[0].data;
  const rows: DataRow[] = [];
  const seen = new Map<string, number>();
  for (const spec of specs) {
    const occurrences = new Map<string, number>();
    for (const row of spec.data) {
      const key = JSON.stringify(fields.map((field) => observationKey(row[field])));
      const occurrence = (occurrences.get(key) ?? 0) + 1;
      occurrences.set(key, occurrence);
      if (occurrence <= (seen.get(key) ?? 0)) continue;
      seen.set(key, occurrence);
      rows.push(row);
    }
  }
  return rows;
}

/** With `separate`, equal values in two layers sit on different scales and are never one row. */
function observationGroups(leaves: PreparedChart[], separate: boolean) {
  const groups = new Map<string, { specs: NormalizedChartSpec[]; fields: string[] }>();
  for (const [index, spec] of observations(leaves).entries()) {
    const { x, y, color, size, x2, y2, detail, strokeDash, key, facet } = spec.encoding;
    // Keep generateDataTable's column order first. Extra channels distinguish
    // observations even when they don't add a column to the fallback.
    const channels = [x, y, color, size, x2, y2, detail, strokeDash, key];
    const schema = channels.map((channel) =>
      channel && 'field' in channel
        ? ([channel.field, channel.title, channel.type] as const)
        : null,
    );
    const id = JSON.stringify(separate ? [index, schema] : schema);
    const group = groups.get(id);
    if (group) group.specs.push(spec);
    else {
      const fields = new Set(schema.flatMap((channel) => (channel ? [channel[0]] : [])));
      // Every leaf shares the panels, so the facet never splits a group. It does tell apart
      // rows that repeat the same values in two panels.
      if (facet) fields.add(facet.field);
      groups.set(id, { specs: [spec], fields: [...fields] });
    }
  }
  return [...groups.values()];
}

/** Name each row's panel first, unless a column already shows the facet field. */
function withPanelColumn(
  summary: ChartLayout['a11y'],
  fields: string[],
  data: DataRow[],
  { encoding }: NormalizedChartSpec,
  field: string,
) {
  const shown = [encoding.x, encoding.y, encoding.color, encoding.size].some(
    (channel) => channel && 'field' in channel && channel.field === field,
  );
  const [titles, ...rows] = summary.dataTableFallback;
  if (shown || !titles) return { summary, fields };
  const table = [[field, ...titles], ...rows.map((row, i) => [data[i][field] ?? '', ...row])];
  return {
    summary: { ...summary, dataTableFallback: table },
    fields: [field, ...fields.filter((name) => name !== field)],
  };
}

/** Combine prepared observations once for shared, independent axis and faceted layouts. */
export function buildLayerA11y(
  leaves: PreparedChart[],
  marks: Mark[],
  primary: ChartLayout,
  facet?: { panelCount: number; field: string },
  independentX = false,
): ChartLayout['a11y'] {
  const root = leaves[0].chartSpec;
  const summaries = observationGroups(leaves, independentX).map(({ specs, fields }, index) => {
    const spec = specs[0];
    const data = combineRows(specs, fields);
    const chrome = index === 0 ? root.chrome : {};
    const a11y = { description: spec.a11y?.description, hidden: root.a11y?.hidden };
    const summary =
      spec === root && data === root.data
        ? primary.a11y
        : buildChartA11y(
            { ...spec, chrome, data, a11y },
            marks,
            index === 0 ? facet : undefined,
            primary.theme.locale,
          );
    return facet ? withPanelColumn(summary, fields, data, spec, facet.field) : { summary, fields };
  });

  // Keep figure-level overrides even when the primary has no observations.
  const first = summaries[0].summary;
  const figure = {
    ...first,
    keyboardNavigable: marks.length > 0,
    altText: root.a11y?.description ?? first.altText,
  };
  if (summaries.length < 2) return figure;
  return {
    ...figure,
    // Hidden cells keep the primary label in their serialized SVG. Their
    // fallback table still exposes every measure to callers inspecting it.
    altText:
      figure.hidden || root.a11y?.description !== undefined
        ? figure.altText
        : summaries.map(({ summary }) => summary.altText).join('. '),
    ...combineTables(summaries),
  };
}

// Do not infer a join from a shared category. Different measures may have
// missing rows or represent different groups. Cap the entire figure once.
function combineTables(summaries: { summary: ChartLayout['a11y']; fields: string[] }[]) {
  const headers: unknown[] = [];
  const columns = new Map<string, number>();
  const tables = summaries.map(({ summary, fields }) => {
    const [titles = [], ...rows] = summary.dataTableFallback;
    const indexes = titles.map((title, i) => {
      const id = JSON.stringify([fields[i], title]);
      if (!columns.has(id)) columns.set(id, headers.push(title) - 1);
      return columns.get(id)!;
    });
    return { indexes, rows, count: summary.totalRows ?? rows.length };
  });
  const table = [headers];
  let totalRows = 0;
  for (const { indexes, rows, count } of tables) {
    totalRows += count;
    for (const row of rows) {
      if (table.length > MAX_SR_TABLE_ROWS) break;
      const cells = Array<unknown>(headers.length).fill('');
      for (const [i, column] of indexes.entries()) cells[column] = row[i];
      table.push(cells);
    }
  }
  return {
    dataTableFallback: table,
    ...(totalRows > MAX_SR_TABLE_ROWS ? { totalRows } : {}),
  };
}
