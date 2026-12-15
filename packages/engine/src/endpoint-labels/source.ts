import type { DataRow } from '@opendata-ai/openchart-core';
import { groupByField, sortByField } from '../charts/utils';
import { filterClippedDomains } from '../compile/data-clip';
import type { NormalizedChartSpec } from '../compiler/types';
import { finiteNumber } from '../data/finite-number';
import { isStackedArea, seriesField } from '../legend/suppression';

/** Source rows eligible for endpoint display before geometry exists. */
export function endpointSourceRows(
  spec: NormalizedChartSpec & { endpointRows?: DataRow[] },
): Map<string, DataRow[]> {
  const field = seriesField(spec);
  const x = spec.encoding.x;
  const y = spec.encoding.y;
  const groups = new Map<string, DataRow[]>();
  if (!field || !x || !y) return groups;
  const stacked = isStackedArea(spec);
  // Measure identification against every series so a legend toggle cannot
  // remove the only control for restoring a hidden band.
  const data = spec.endpointRows ?? filterClippedDomains(spec.data, spec.encoding);
  const gaps = new Set<string>();
  if (stacked) {
    for (const row of data) {
      if (finiteNumber(row[y.field]) === undefined) gaps.add(String(row[x.field]));
    }
  }
  const ordered = x.type === 'nominal' || x.type === 'ordinal' ? data : sortByField(data, x.field);
  // Stacks share one x order, and the last row at each x supplies the series observation.
  const rows = stacked
    ? Array.from(groupByField(ordered, x.field).values()).flatMap((atX) =>
        Array.from(new Map(atX.map((row) => [String(row[field]), row])).values()),
      )
    : ordered;
  const positionalType = x.scale?.type;
  const temporal =
    positionalType === 'time' ||
    positionalType === 'utc' ||
    (!positionalType && x.type === 'temporal');
  const numeric = positionalType
    ? !['time', 'utc', 'point', 'band', 'ordinal'].includes(positionalType)
    : x.type === 'quantitative';
  // A point or band scale has no position for categories outside its domain,
  // even when scale.clip is unset.
  const categories =
    stacked && !temporal && !numeric && Array.isArray(x.scale?.domain)
      ? new Set<unknown>(x.scale.domain)
      : undefined;
  for (const row of rows) {
    const xValue = row[x.field];
    if (categories && !categories.has(String(xValue))) continue;
    if (
      temporal &&
      Number.isNaN((xValue instanceof Date ? xValue : new Date(String(xValue))).getTime())
    )
      continue;
    if (numeric && finiteNumber(xValue) === undefined) continue;
    const name = String(row[field]);
    if (
      (stacked || spec.labels?.highlightedOnly) &&
      spec.highlight?.length &&
      !spec.highlight.includes(name)
    )
      continue;
    if (
      row[x.field] == null ||
      finiteNumber(row[y.field]) === undefined ||
      gaps.has(String(row[x.field]))
    )
      continue;
    const group = groups.get(name);
    if (group) group.push(row);
    else groups.set(name, [row]);
  }
  return groups;
}
