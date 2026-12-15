/** Build and sample an absolute timeline independently of the chart and playback clock. */
import type {
  SequenceInterval,
  SequenceResult,
  SequenceSample,
  SequenceSchedule,
  SequenceSpec,
  SequenceStep,
} from '../types/sequence';
import { sampleMotion } from './sample';

type Invalid = Extract<SequenceResult<never>, { ok: false }>;

function invalid(path: string, message: string, suggestion: string, stepId?: string): Invalid {
  return {
    ok: false,
    diagnostics: [
      {
        code: 'invalid-timing',
        path,
        message,
        suggestion,
        ...(stepId ? { stepId } : {}),
      },
    ],
  };
}

function checkMs(ms: number, path: string, id: string): Invalid | undefined {
  if (!Number.isSafeInteger(ms) || ms < 0)
    return invalid(
      path,
      'Expected nonnegative whole milliseconds.',
      `Use an integer from 0 to ${Number.MAX_SAFE_INTEGER}.`,
      id,
    );
}

function checkOpening(spec: SequenceSpec): Invalid | undefined {
  if (!Array.isArray(spec?.steps))
    return invalid('steps', 'The sequence needs a steps array.', 'Use [] for an intro alone.');
  if (spec.start !== undefined && spec.start !== 'manual' && spec.start !== 'visible')
    return invalid('start', 'Unknown start mode.', 'Choose manual or visible.');
  const { intro } = spec;
  if (intro !== undefined) {
    if (!intro || !['none', 'fade', 'draw'].includes(intro.style))
      return invalid(
        'intro.style',
        'Unknown opening style.',
        'Choose none, fade or draw.',
        'intro',
      );
    const error = checkMs(intro.durationMs, 'intro.durationMs', 'intro');
    if (error) return error;
    if (intro.style === 'none' && intro.durationMs !== 0)
      return invalid(
        'intro.durationMs',
        'An opening without motion takes zero time.',
        'Set durationMs to 0 or choose fade or draw.',
        'intro',
      );
  }
  if (!intro?.durationMs && !spec.steps.length)
    return invalid(
      'steps',
      'The timeline has no effect.',
      'Add a step or give the opening a positive duration.',
    );
}

function checkStep(
  step: SequenceStep,
  index: number,
  previous: SequenceInterval,
  ids: Set<string>,
): Invalid | undefined {
  const path = `steps[${index}]`;
  if (typeof step?.id !== 'string' || !step.id.trim())
    return invalid(`${path}.id`, 'Each destination needs an ID.', 'Use a nonblank string.');
  const { id, atMs, durationMs, ease } = step;
  if (ids.has(id))
    return invalid(
      `${path}.id`,
      'Destination IDs must be unique.',
      'Choose an unused ID other than intro.',
      id,
    );
  if (ease !== undefined && ease !== 'smooth' && ease !== 'gentle')
    return invalid(`${path}.ease`, 'Unknown motion curve.', 'Choose smooth or gentle.', id);
  const error = checkMs(atMs, `${path}.atMs`, id) ?? checkMs(durationMs, `${path}.durationMs`, id);
  if (error) return error;
  // Only the reserved zero-length opening can share a start with a step.
  const earliest = index === 0 ? previous.endMs : Math.max(previous.atMs + 1, previous.endMs);
  if (atMs < earliest)
    return invalid(
      `${path}.atMs`,
      `The start at ${atMs} ms overlaps or precedes ${previous.id}.`,
      Number.isSafeInteger(earliest)
        ? `Set atMs to ${earliest} or later.`
        : 'Move the preceding step earlier.',
      id,
    );
  if (!Number.isSafeInteger(atMs + durationMs))
    return invalid(
      `${path}.durationMs`,
      'The end time exceeds the safe integer limit.',
      `Use at most ${Number.MAX_SAFE_INTEGER - atMs} ms.`,
      id,
    );
}

/** Resolve absolute intervals in authored order, including an implicit intro when omitted. */
export function sequenceSchedule(spec: SequenceSpec): SequenceResult<SequenceSchedule> {
  const error = checkOpening(spec);
  if (error) return error;
  const opening = spec.intro?.durationMs ?? 0;
  const intervals: SequenceInterval[] = [
    { id: 'intro', atMs: 0, durationMs: opening, endMs: opening, ease: 'smooth' },
  ];
  const ids = new Set(['intro']);
  for (const [index, step] of spec.steps.entries()) {
    const issue = checkStep(step, index, intervals[index], ids);
    if (issue) return issue;
    const { id, atMs, durationMs, ease = 'smooth' } = step;
    ids.add(id);
    intervals.push({ id, atMs, durationMs, endMs: atMs + durationMs, ease });
  }
  return {
    ok: true,
    value: {
      start: spec.start ?? 'manual',
      intervals,
      durationMs: intervals[intervals.length - 1].endMs,
    },
    warnings: [],
  };
}

/** Sample the latest started interval. Holds keep local time at its settled endpoint. */
export function sequenceAt(schedule: SequenceSchedule, ms: number): SequenceSample {
  const { intervals, durationMs } = schedule;
  const timeMs = Math.min(durationMs, Math.max(0, ms));
  let index = 0;
  let end = intervals.length;
  while (index + 1 < end) {
    const mid = Math.floor((index + end) / 2);
    if (intervals[mid].atMs <= timeMs) index = mid;
    else end = mid;
  }
  const step = intervals[index];
  const localMs = Math.min(step.durationMs, timeMs - step.atMs);
  return {
    timeMs,
    fromId: intervals[index - 1]?.id ?? null,
    stepId: step.id,
    phase: timeMs >= step.endMs ? 'hold' : index === 0 ? 'intro' : 'transition',
    localMs,
    progress: sampleMotion({ duration: step.durationMs, ease: step.ease }, localMs).position,
  };
}
