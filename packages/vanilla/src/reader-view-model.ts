import type {
  ChartSpec,
  ReaderSelection,
  ReaderSlice,
  ReaderSliceSelection,
} from '@opendata-ai/openchart-core';
import {
  buildD3Formatter,
  formatPercent,
  formatRawNumber,
  mergeThemeConfig,
  resolveTheme,
} from '@opendata-ai/openchart-core';
import { compareReaderValues, normalizeSpec } from '@opendata-ai/openchart-engine';
import { resolveExactFormatter } from '@opendata-ai/openchart-engine/internal';
import type { ReaderPresentationOptions } from './reader-options';
import type { ReaderPanelRecord, ReaderPanelViewModel } from './reader-panel';

const number = (value: unknown) =>
  typeof value === 'number'
    ? value
    : typeof value === 'string' && value.trim()
      ? Number(value)
      : NaN;
const string = (value: unknown, locale?: string) =>
  value === null || value === undefined
    ? 'No observation'
    : typeof value === 'number'
      ? formatRawNumber(value, locale)
      : String(value);
const semanticEncodings = new WeakMap<
  ChartSpec,
  { data: ChartSpec['data']; encoding: ChartSpec['encoding']; normalized: ChartSpec['encoding'] }
>();
function observationEncoding(spec: ChartSpec | null) {
  if (!spec) return undefined;
  let cached = semanticEncodings.get(spec);
  if (!cached || cached.data !== spec.data || cached.encoding !== spec.encoding) {
    cached = {
      data: spec.data,
      encoding: spec.encoding,
      normalized: (normalizeSpec(spec) as { encoding: ChartSpec['encoding'] }).encoding,
    };
    semanticEncodings.set(spec, cached);
  }
  return cached.normalized;
}
function comparisonValue(value: number, locale: string): string | number {
  return locale === 'en-US' ? value : formatRawNumber(value, locale);
}
function relativeValue(value: number, locale: string): string {
  const percent = value * 100;
  const suffix = formatPercent(0, { locale }).slice(1);
  const minus = locale === 'en-US' ? '-' : formatPercent(-1, { locale })[0];
  const sign = percent < 0 || Object.is(percent, -0) ? minus : '';
  if (!Number.isFinite(percent)) return `${sign}${Number.isNaN(percent) ? 'NaN' : '∞'}${suffix}`;

  // Preserve the legacy maximumFractionDigits: 2 decimal rounding and shortest
  // input digits. Converting through toFixed would add binary digits to large values.
  const [coefficient, exponent = '0'] = String(Math.abs(percent)).split('e');
  const digits = coefficient.replace('.', '');
  const fractionDigits = (coefficient.split('.')[1]?.length ?? 0) - Number(exponent);
  const shift = 2 - fractionDigits;
  let cents = BigInt(digits);
  if (shift >= 0) cents *= 10n ** BigInt(shift);
  else {
    const divisor = 10n ** BigInt(-shift);
    cents = (cents + divisor / 2n) / divisor;
  }
  const rounded = cents.toString().padStart(3, '0');
  const whole = rounded.slice(0, -2);
  const fraction = rounded.slice(-2).replace(/0+$/, '');
  const formatter = buildD3Formatter(',d', locale);
  if (!formatter) throw new Error('Unable to build reader percentage number formatter.');
  const group = formatter(1000).slice(1, -3);
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, group);
  const decimal = fraction ? formatRawNumber(`0.${fraction}`, locale).slice(1) : '';
  return `${sign}${grouped}${decimal}${suffix}`;
}
export function observationPanelModel(
  state: ReaderSelection,
  spec: ChartSpec | null,
  options: ReaderPresentationOptions,
  resolvedLocale?: string,
): ReaderPanelViewModel {
  const locale =
    resolvedLocale ??
    resolveTheme(
      spec?.locale === undefined
        ? spec?.theme
        : mergeThemeConfig(spec.theme, { locale: spec.locale }),
    ).locale;
  const encoding = observationEncoding(spec);
  const horizontal = encoding?.x?.type === 'quantitative' && encoding?.y?.type !== 'quantitative';
  const category = horizontal ? encoding?.y : encoding?.x;
  const valueChannel = encoding?.y?.type === 'quantitative' ? encoding.y : encoding?.x;
  const record = (observation: ReaderSelection['pinned'][number]): ReaderPanelRecord => {
    const data = observation.datum;
    const value = valueChannel;
    return {
      id: observation.observation,
      name:
        category && 'field' in category
          ? string(data[category.field], locale)
          : observation.observation,
      valueLabel:
        value && 'field' in value
          ? (() => {
              const raw = data[value.field],
                numeric = number(raw);
              const explicit =
                value.format ||
                (typeof value.axis === 'object' && value.axis !== null
                  ? value.axis.format
                  : undefined);
              const formatter = resolveExactFormatter(
                (spec?.data ?? []).map((row) => row[value.field]),
                explicit,
                locale,
              );
              return Number.isFinite(numeric) ? formatter(numeric) : string(raw);
            })()
          : '',
      unit: value && 'field' in value ? spec?.fields?.[value.field]?.unit : undefined,
      state: observation.state,
      fields: Object.entries(data).map(([label, value]) => ({
        label:
          [encoding?.x, encoding?.y].find((channel) => channel?.field === label)?.title ?? label,
        value: string(value, locale),
      })),
    };
  };
  const comparisons: NonNullable<ReaderPanelViewModel['comparisons']> = [];
  const pair =
    state.pinned.length === 2
      ? state.pinned
      : state.pinned.length === 1 &&
          state.preview &&
          state.preview.observation !== state.pinned[0].observation
        ? [state.pinned[0], state.preview]
        : [];
  if (
    pair.length === 2 &&
    options.comparison &&
    options.comparison !== 'values' &&
    valueChannel &&
    'field' in valueChannel
  ) {
    const field = valueChannel.field,
      metadata = spec?.fields?.[field];
    const operand = (item: (typeof pair)[number]) => ({
      value: number(item.datum[field]),
      metadata,
      binding: {
        dataset: options.binding?.dataset ?? 'chart',
        transform: JSON.stringify(spec?.transform ?? []),
        grouping: [item.series ?? ''],
        panelId:
          spec?.encoding.facet && 'field' in spec.encoding.facet
            ? JSON.stringify(item.datum[spec.encoding.facet.field])
            : 'root',
      },
    });
    const result = compareReaderValues(operand(pair[0]), operand(pair[1]), {
      allowNegativeRelative: options.allowNegativeRelative,
    });
    if (result.status === 'unavailable')
      comparisons.push({ id: field, label: 'B minus A', explanation: result.message });
    else
      comparisons.push({
        id: field,
        label: 'B minus A',
        absolute: comparisonValue(result.absolute, locale),
        unit: result.unit,
        ...(options.comparison === 'relative'
          ? {
              relative:
                result.relative === undefined ? undefined : relativeValue(result.relative, locale),
              explanation: result.relativeUnavailable
                ? `Relative change unavailable: ${result.relativeUnavailable.replaceAll('-', ' ')}.`
                : undefined,
            }
          : {}),
      });
  }
  return {
    preview: state.preview ? record(state.preview) : undefined,
    pinned: state.pinned.map((item, index) => ({
      slot: index === 0 ? 'A' : 'B',
      record: record(item),
    })),
    comparisons,
    announcement: state.announcement,
  };
}
function sliceRecord(slice: ReaderSlice, locale: string): ReaderPanelRecord {
  const panel = slice.panel.facet
    ? slice.panel.facet.values.map((value) => string(value.value, locale)).join(', ')
    : '';
  return {
    id: slice.key,
    name: slice.xLabel,
    domainLabel: panel ? `Panel: ${panel}` : undefined,
    valueLabel: `${slice.members.length} series`,
    state: slice.state,
    fields: slice.members.map((member) => ({
      label: member.series.metadata?.unit
        ? `${member.series.label} (${member.series.metadata.unit})`
        : member.series.label,
      value:
        member.status === 'no-observation'
          ? 'No observation'
          : member.status === 'ambiguous'
            ? 'Ambiguous observations'
            : (member.formattedValue ?? string(member.value, locale)),
      status:
        member.status === 'no-observation'
          ? 'missing'
          : member.status === 'ambiguous'
            ? 'ambiguous'
            : 'value',
    })),
  };
}
export function slicePanelModel(
  state: ReaderSliceSelection,
  options: ReaderPresentationOptions,
  locale = 'en-US',
): ReaderPanelViewModel {
  const pair =
    state.pinned.length === 2
      ? state.pinned
      : state.pinned.length === 1 && state.preview && state.preview.key !== state.pinned[0].key
        ? [state.pinned[0], state.preview]
        : [];
  const comparisons: NonNullable<ReaderPanelViewModel['comparisons']> = [];
  if (pair.length === 2 && options.comparison && options.comparison !== 'values') {
    const [a, b] = pair;
    for (const member of a.members) {
      const after = b.members.find((item) => item.series.key === member.series.key);
      if (!after) continue;
      if (
        member.status !== 'observed' ||
        after.status !== 'observed' ||
        member.valueStatus !== 'finite' ||
        after.valueStatus !== 'finite'
      ) {
        comparisons.push({
          id: member.series.key,
          label: member.series.label,
          explanation: 'Change unavailable: no unique finite observation at both dates.',
        });
        continue;
      }
      const operand = (
        slice: ReaderSlice,
        value: number,
        metadata: typeof member.series.metadata,
      ) => ({
        value,
        metadata,
        binding: {
          dataset: slice.binding.dataset,
          transform: slice.binding.transform,
          grouping: slice.binding.grouping,
          panelId: slice.panel.id,
        },
      });
      const result = compareReaderValues(
        operand(a, member.value!, member.series.metadata),
        operand(b, after.value!, after.series.metadata),
        { allowNegativeRelative: options.allowNegativeRelative },
      );
      if (result.status === 'unavailable')
        comparisons.push({
          id: member.series.key,
          label: member.series.label,
          explanation: result.message,
        });
      else
        comparisons.push({
          id: member.series.key,
          label: `${member.series.label}: B minus A`,
          absolute: comparisonValue(result.absolute, locale),
          unit: result.unit,
          ...(options.comparison === 'relative'
            ? {
                relative:
                  result.relative === undefined
                    ? undefined
                    : relativeValue(result.relative, locale),
                explanation: result.relativeUnavailable
                  ? `Relative change unavailable: ${result.relativeUnavailable.replaceAll('-', ' ')}.`
                  : undefined,
              }
            : {}),
        });
    }
  }
  return {
    preview: state.preview ? sliceRecord(state.preview, locale) : undefined,
    pinned: state.pinned.map((slice, index) => ({
      slot: index === 0 ? 'A' : 'B',
      record: sliceRecord(slice, locale),
    })),
    comparisons,
    announcement: state.announcement,
  };
}
