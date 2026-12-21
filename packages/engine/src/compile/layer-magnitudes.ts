/** Fit quantitative keys and marks to the same visible, prepared observations. */
import type { DataRow, EncodingChannel, ScaleConfig } from '@opendata-ai/openchart-core';
import { extent } from 'd3-array';
import type { NormalizedChartSpec } from '../compiler/types';
import { finiteNumber } from '../data/finite-number';
import { applyDomainEnds } from '../layout/domain-ends';
import { classScaleForChannel, numericDomain, resolveRampColors } from '../legend/continuous';
import type { InternalCompileOptions } from './internal-options';
import { buildRenderSpec } from './render-spec';
import { sizeScaleDefaultsFor } from './size-scale';
import { applyThemeScheme } from './theme-scheme';
import { resolveCompileTheme } from './theme-sources';

interface Participant {
  index: number;
  channel: EncodingChannel;
  defaultRange?: [number, number];
}

function sharedColor(
  specs: NormalizedChartSpec[],
  options: InternalCompileOptions,
  participants: Participant[],
  values: number[],
  scale: ScaleConfig,
): ScaleConfig {
  // Resolve the figure palette once, even when a leaf has its own theme.
  const theme = resolveCompileTheme(specs[0].theme, options, specs[0].locale);
  const source = participants.find(({ channel }) => channel.scale?.range);
  const color = source && applyThemeScheme(specs[source.index], theme).encoding.color;
  const channel = {
    ...participants[0].channel,
    scale: { ...(color && 'field' in color ? color.scale : {}), ...scale },
  };
  if (scale.type === 'quantile' || scale.type === 'quantize' || scale.type === 'threshold') {
    // A quantile needs every observation. Freeze the actual breaks so leaves
    // with unequal sample sizes and the key all use the same classes.
    const { breaks, colors } = classScaleForChannel(values, channel, theme);
    return { type: 'threshold', domain: breaks, range: colors };
  }
  const ramp = resolveRampColors(channel, theme);
  return { domain: scale.domain, range: channel.scale.range ?? [ramp[0], ramp[ramp.length - 1]] };
}

/** Install shared color and size mappings on the prepared copies before measuring guides. */
export function shareMagnitudes(specs: NormalizedChartSpec[], options: InternalCompileOptions) {
  const colors: Participant[] = [];
  const circles: Participant[] = [];
  const text: Participant[] = [];
  for (const [index, spec] of specs.entries()) {
    const { color, size } = spec.encoding;
    if (color && 'field' in color && color.type === 'quantitative')
      colors.push({ index, channel: color });
    if (size && 'field' in size && size.type === 'quantitative') {
      const defaults = sizeScaleDefaultsFor(spec.markType);
      if (!defaults) continue;
      const group = defaults.curve === 'sqrt' ? circles : text;
      group.push({ index, channel: size, defaultRange: defaults.range });
    }
  }

  // A text height is linear, while a circle's area encodes magnitude.
  const visible: DataRow[][] = [];
  for (const [key, participants] of [
    ['color', colors],
    ['size', circles],
    ['size', text],
  ] as const) {
    if (participants.length < 2) continue;
    const scale: ScaleConfig = {};
    const values: number[] = [];
    // Each explicit setting takes precedence over inference, in leaf order.
    for (const { channel } of participants) {
      if (key === 'color') scale.type ??= channel.scale?.type;
      scale.nice ??= channel.scale?.nice;
    }
    for (const { index, channel } of participants) {
      scale.domain ??=
        scale.type === 'threshold' ? channel.scale?.domain : numericDomain(channel.scale?.domain);
      scale.domainMin ??= channel.scale?.domainMin;
      scale.domainMax ??= channel.scale?.domainMax;
      visible[index] ??= buildRenderSpec(specs[index]).data;
      for (const row of visible[index]) {
        const value = finiteNumber(row[channel.field]);
        if (value !== undefined) values.push(value);
      }
    }
    if (!values.length) continue;
    if (scale.type !== 'threshold' && scale.type !== 'quantile')
      scale.domain ??= applyDomainEnds(extent(values) as [number, number], scale);

    const mapping =
      key === 'color'
        ? sharedColor(specs, options, participants, values, scale)
        : {
            domain: scale.domain,
            range:
              participants.find(({ channel }) => channel.scale?.range)?.channel.scale?.range ??
              participants[0].defaultRange,
          };
    for (const { index, channel } of participants) {
      const spec = specs[index];
      specs[index] = {
        ...spec,
        encoding: { ...spec.encoding, [key]: { ...channel, scale: mapping } },
      };
    }
  }
}
