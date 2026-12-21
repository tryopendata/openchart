/** Rank categories on transformed observations, before inline grouping splits series. */
import type { AggregateOp, DataRow, EncodingChannel } from '@opendata-ai/openchart-core';
import { groupByField } from '../charts/utils';
import type { NormalizedChartSpec } from '../compiler/types';
import { aggregateRows } from '../transforms/aggregate';

type Channel = 'x' | 'y' | 'color';
type Channels = Partial<Record<Channel, EncodingChannel>>;
type Ranks = Partial<Record<Channel, string[]>>;
export type PanelRanks = Map<string, Ranks>;

function ranked(
  data: DataRow[],
  field: string,
  target: string,
  op: AggregateOp,
  direction: number,
): string[] {
  const entries = Array.from(groupByField(data, field), ([key, rows]) => ({
    key,
    value: aggregateRows(op, target, rows),
  }));
  entries.sort((a, b) => {
    if (a.value === null) return b.value === null ? 0 : 1;
    if (b.value === null) return -1;
    return direction * (a.value - b.value);
  });
  return entries.map((entry) => entry.key);
}

/** The channel list retains measure operators and input names, even after alias allocation. */
export function rankObservations(
  chart: NormalizedChartSpec,
  channels: Channels,
  data: DataRow[],
): { chart: NormalizedChartSpec; panelRanks?: PanelRanks } {
  const { encoding } = chart;
  const facet = encoding.facet ?? encoding.row ?? encoding.column;
  let groups: Map<string, DataRow[]> | undefined;
  let panelRanks: PanelRanks | undefined;
  let result = chart;
  for (const name of ['x', 'y', 'color'] as const) {
    const source = channels[name];
    const channel = encoding[name];
    if (!source?.field || !channel || !('field' in channel) || channel.scale?.domain) continue;
    const sort = source.sort;
    if (!sort || Array.isArray(sort) || sort === 'ascending' || sort === 'descending') continue;
    let target: string | undefined, op: AggregateOp, descending: boolean;
    if (typeof sort === 'string') {
      const measure = channels[sort.endsWith('x') ? 'x' : 'y'];
      target = measure?.field;
      op = measure?.aggregate ?? 'sum';
      descending = sort.startsWith('-');
    } else {
      target = sort.field;
      op = sort.op ?? 'sum';
      descending = sort.order === 'descending';
    }
    if (!target && op !== 'count') continue;
    const order = (rows: DataRow[]) =>
      ranked(rows, source.field, target ?? '', op, descending ? -1 : 1);
    const rank = order(data);
    result = { ...result, encoding: { ...result.encoding, [name]: { ...channel, sort: rank } } };
    if (facet) {
      const independent =
        chart.resolve?.scale?.[name] ??
        ((name === 'x' && encoding.column) || (name === 'y' && encoding.row)
          ? 'independent'
          : 'shared');
      if (independent !== 'independent') continue;
      groups ??= groupByField(data, facet.field);
      panelRanks ??= new Map();
      for (const [key, rows] of groups)
        panelRanks.set(key, { ...panelRanks.get(key), [name]: order(rows) });
    }
  }
  return { chart: result, panelRanks };
}
