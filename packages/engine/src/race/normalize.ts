import {
  type Chrome,
  inferFieldType,
  type RaceConfig,
  type RaceMarkDef,
  type RaceSpec,
} from '@opendata-ai/openchart-core';
import type { NormalizedChrome } from '../compiler/types';
import type { NormalizedRaceSpec } from './types';

const CHROME_FIELDS: Exclude<keyof Chrome, 'logo'>[] = [
  'eyebrow',
  'title',
  'subtitle',
  'source',
  'byline',
  'footer',
  'brand',
];

function normalizeChrome(chrome: Chrome | undefined): NormalizedChrome {
  const result: NormalizedChrome = {};
  if (chrome?.logo !== undefined) result.logo = chrome.logo;
  for (const field of CHROME_FIELDS) {
    const value = chrome?.[field];
    if (value !== undefined) result[field] = typeof value === 'string' ? { text: value } : value;
  }
  return result;
}

/**
 * The race block with the top-level `playback` timing fields filled in underneath it.
 * Validation rejects a field set in both, so neither block silently wins.
 */
function mergePlaybackTiming(spec: RaceSpec): RaceConfig | undefined {
  if (!spec.playback) return spec.race;
  const { duration, step, gaps, holdEnd, loop, autoplay, controls, period } = spec.playback;
  const timing: RaceConfig = { duration, step, gaps, holdEnd, loop, autoplay, controls };
  if (period !== undefined) {
    timing.period = period === false ? false : { format: period.format };
  }
  const merged: RaceConfig = { ...spec.race };
  for (const [field, value] of Object.entries(timing)) {
    if (value !== undefined && merged[field as keyof RaceConfig] === undefined) {
      Object.assign(merged, { [field]: value });
    }
  }
  return merged;
}

/** Names the block that supplied `step` when it was the top-level `playback` block. */
function stepBlock(spec: RaceSpec): 'playback' | undefined {
  return spec.race?.step === undefined && spec.playback?.step !== undefined
    ? 'playback'
    : undefined;
}

/**
 * Fill defaults on a validated race spec, reading timing from `playback` where `race` leaves
 * it out. Leave an omitted `duration` undefined for phase 2 to resolve from the period count.
 *
 * Force autoplay off when `animation === false`. Append a warning to `warnings`
 * when `controls: false` would leave an autoplaying race without a pause control, or when
 * `playback` places the period label, which a race draws in one place.
 */
export function normalizeRaceSpec(spec: RaceSpec, warnings: string[]): NormalizedRaceSpec {
  const { encoding } = spec;
  const race = mergePlaybackTiming(spec);
  const mark: RaceMarkDef = typeof spec.mark === 'string' ? { type: spec.mark } : spec.mark;
  const timeType = encoding.time.type ?? inferFieldType(spec.data, encoding.time.field);
  const autoplay = spec.animation === false ? false : (race?.autoplay ?? 'visible');
  const controls = race?.controls ?? true;
  const period = race?.period;
  const periodFormat = (period === false ? undefined : period?.format) ?? encoding.time.format;

  if (!controls && autoplay !== false) {
    const authored = spec.race?.controls ?? spec.race?.autoplay;
    warnings.push(
      `Race autoplay is enabled with controls disabled. In playback, set controls to true or autoplay to false so viewers can pause motion (WCAG 2.2.2).${authored === undefined ? '' : ' Then remove that option from race.'}`,
    );
  }
  if (spec.playback?.period && spec.playback.period.position !== undefined) {
    warnings.push('playback.period.position has no effect on a race. Remove it.');
  }

  return {
    ...spec,
    mark:
      mark.type === 'line'
        ? { ...mark, window: mark.window ?? 'reveal' }
        : mark.type === 'bar'
          ? { ...mark, cornerRadius: mark.cornerRadius ?? 0 }
          : {
              ...mark,
              columns: mark.columns ?? ['rank', 'change', 'name', 'bar', 'value', 'share'],
            },
    encoding: {
      ...encoding,
      time: { ...encoding.time, type: timeType === 'nominal' ? 'ordinal' : timeType },
      key: { ...encoding.key, type: encoding.key.type ?? 'nominal' },
      value: { ...encoding.value, type: 'quantitative' },
    },
    race: {
      top: race?.top ?? 10,
      duration: race?.duration,
      step: race?.step,
      stepBlock: stepBlock(spec),
      swap: race?.swap ?? 400,
      rescale: race?.rescale ?? 'frame',
      gaps: race?.gaps ?? 'interpolate',
      holdEnd: race?.holdEnd ?? 1500,
      loop: race?.loop ?? false,
      autoplay,
      controls,
      period: period === false ? false : periodFormat === undefined ? {} : { format: periodFormat },
      summary: race?.summary ?? false,
    },
    chrome: normalizeChrome(spec.chrome),
    theme: spec.theme ?? {},
    watermark: spec.watermark ?? true,
  };
}
